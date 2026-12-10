import express from "express";
import Database from "better-sqlite3";
import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import crypto from "node:crypto";
import path from "node:path";

const app = express();
app.use(express.json());
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const RECEIVING_WALLET = process.env.RECEIVING_WALLET;
const RPC_URL = process.env.SOLANA_RPC_URL;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DECIMALS = 6;

if (!RECEIVING_WALLET || !RPC_URL || !ADMIN_TOKEN) {
  console.error("Missing RECEIVING_WALLET, SOLANA_RPC_URL, or ADMIN_TOKEN.");
  process.exit(1);
}

const recipient = new PublicKey(RECEIVING_WALLET);
const mint = new PublicKey(USDC_MINT);
const tokenAccount = getAssociatedTokenAddressSync(mint, recipient);
const connection = new Connection(RPC_URL, "confirmed");
const db = new Database(process.env.DB_PATH || "./avery.sqlite");
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    amount_usdc TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    signature TEXT UNIQUE,
    sender TEXT,
    confirmed_at INTEGER
  );
`);
const insertOrder = db.prepare("INSERT INTO orders (id, amount_usdc, status, created_at) VALUES (?, ?, 'pending', ?)");
const getOrder = db.prepare("SELECT * FROM orders WHERE id = ?");
const listOrders = db.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200");
const confirmOrder = db.prepare("UPDATE orders SET status='confirmed', signature=?, sender=?, confirmed_at=? WHERE id=? AND status='pending'");

function validAmount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 && n <= 100000 && /^\d+(\.\d{1,6})?$/.test(String(value));
}
function admin(req, res, next) {
  const supplied = req.get("x-admin-token") || req.query.token;
  if (!supplied || supplied !== ADMIN_TOKEN) return res.status(401).json({ error: "Unauthorized" });
  next();
}

app.get("/api/config", (_req, res) => res.json({
  receivingWallet: RECEIVING_WALLET,
  network: "Solana Mainnet",
  asset: "USDC",
  usdcMint: USDC_MINT,
  tokenAccount: tokenAccount.toBase58()
}));

app.post("/api/orders", (req, res) => {
  const amount = String(req.body?.amount ?? "");
  if (!validAmount(amount)) return res.status(400).json({ error: "Enter an amount between 1 and 100,000 USDC, up to 6 decimal places." });
  const id = `AV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  insertOrder.run(id, amount, Date.now());
  res.json({ id, amount, status: "pending" });
});

app.get("/api/orders/:id", (req, res) => {
  const order = getOrder.get(req.params.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  res.json({ id: order.id, amount: order.amount_usdc, status: order.status, signature: order.signature });
});

// Checks recent transfers to the merchant's USDC token account.
// A transfer is only credited once, and only after a confirmed on-chain transaction.
async function scanPendingOrders() {
  try {
    const pending = db.prepare("SELECT * FROM orders WHERE status='pending' ORDER BY created_at ASC").all();
    if (!pending.length) return;
    const signatures = await connection.getSignaturesForAddress(tokenAccount, { limit: 40 }, "confirmed");
    for (const item of signatures) {
      if (item.err || !item.signature) continue;
      const tx = await connection.getParsedTransaction(item.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
      if (!tx?.meta || tx.meta.err) continue;
      const pre = tx.meta.preTokenBalances || [];
      const post = tx.meta.postTokenBalances || [];
      const owners = new Set([...pre, ...post]
        .filter(b => b.mint === USDC_MINT && b.owner === RECEIVING_WALLET)
        .map(b => b.accountIndex));
      let received = 0;
      for (const idx of owners) {
        const before = Number(pre.find(b => b.accountIndex === idx && b.mint === USDC_MINT)?.uiTokenAmount?.amount || 0);
        const after = Number(post.find(b => b.accountIndex === idx && b.mint === USDC_MINT)?.uiTokenAmount?.amount || 0);
        received += Math.max(0, after - before);
      }
      if (received <= 0) continue;
      const signature = item.signature;
      const alreadyUsed = db.prepare("SELECT id FROM orders WHERE signature=?").get(signature);
      if (alreadyUsed) continue;
      const receivedUsdc = received / (10 ** DECIMALS);
      const match = pending.find(o => o.status === "pending" &&
        Date.now() - o.created_at < 24 * 60 * 60 * 1000 &&
        Math.abs(Number(o.amount_usdc) - receivedUsdc) < 0.000001);
      if (!match) continue;
      const senderKey = tx.transaction.message.accountKeys.find(k => k.signer && k.pubkey.toBase58() !== RECEIVING_WALLET);
      const sender = senderKey?.pubkey?.toBase58() || "Not identified";
      confirmOrder.run(signature, sender, Date.now(), match.id);
    }
  } catch (err) {
    console.error("Payment scan error:", err.message);
  }
}
setInterval(scanPendingOrders, 12000);
scanPendingOrders();

app.get("/api/admin/orders", admin, (_req, res) => res.json(listOrders.all()));
app.get("/health", (_req, res) => res.json({ ok: true }));
app.listen(PORT, () => console.log(`AVERY USDC listening on ${PORT}`));
