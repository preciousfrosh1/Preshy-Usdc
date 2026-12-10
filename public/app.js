const amountInput = document.querySelector("#amount");
const presetButtons = [...document.querySelectorAll("[data-amount]")];
const modal = document.querySelector("#modal");

let activeOrder = null;
let poller = null;
let activeWallet = "";

presetButtons.forEach(btn => btn.addEventListener("click", () => {
  presetButtons.forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  amountInput.value = btn.dataset.amount;
}));

amountInput.addEventListener("input", () =>
  presetButtons.forEach(b =>
    b.classList.toggle("active", b.dataset.amount === amountInput.value)
  )
);

document.querySelector("#pay").addEventListener("click", async () => {
  const amount = amountInput.value.trim();

  if (!/^\d+(\.\d{1,6})?$/.test(amount) || Number(amount) < 1) {
    alert("Enter an amount of at least $1, with up to 6 decimal places.");
    return;
  }

  const btn = document.querySelector("#pay");
  btn.disabled = true;
  btn.textContent = "Preparing checkout…";

  try {
    const r = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount })
    });

    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "Could not create order");

    activeOrder = data;

    const cfg = await (await fetch("/api/config")).json();
    activeWallet = cfg.receivingWallet;

    document.querySelector("#total").textContent =
      `$${Number(data.amount).toFixed(2)} USDC`;

    document.querySelector("#order").textContent = data.id;

    document.querySelector("#wallet").textContent =
      activeWallet.slice(0, 8) + "..." + activeWallet.slice(-4);

    document.querySelector("#status").textContent =
      "Waiting for your confirmed on-chain payment…";

    document.querySelector("#status").classList.remove("ok");
    document.querySelector("#tx").textContent = "";

    modal.classList.remove("hidden");

    clearInterval(poller);
    poller = setInterval(checkOrder, 8000);

  } catch (e) {
    alert(e.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Pay Now <span>→</span>';
  }
});

async function checkOrder() {
  if (!activeOrder) return;

  try {
    const r = await fetch(`/api/orders/${activeOrder.id}`);
    const o = await r.json();

    if (o.status === "confirmed") {
      clearInterval(poller);

      const s = document.querySelector("#status");
      s.textContent = "Payment confirmed on Solana. Thank you!";
      s.classList.add("ok");

      document.querySelector("#tx").textContent =
        `Transaction: ${o.signature}`;
    }
  } catch {}
}

document.querySelector("#close").onclick = () => {
  modal.classList.add("hidden");
  clearInterval(poller);
};

document.querySelector("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(activeWallet);
    document.querySelector("#copy").textContent = "Copied!";
  } catch {
    document.querySelector("#copy").textContent = "Copy failed";
  }
};
