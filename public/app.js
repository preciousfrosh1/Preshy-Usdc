const amountInput = document.querySelector("#amount");
const presetButtons = [...document.querySelectorAll("[data-amount]")];
const modal = document.querySelector("#modal");

let activeOrder = null;
let poller = null;
let timerInterval = null;
let activeWallet = "";
let paymentDeadline = null;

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

    const configResponse = await fetch("/api/config");
    if (!configResponse.ok) throw new Error("Could not load wallet details.");

    const cfg = await configResponse.json();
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

    // Generate wallet QR code
    const qrContainer = document.querySelector("#qrcode");
    qrContainer.innerHTML = "";

    if (window.QRCode) {
      new QRCode(qrContainer, {
        text: activeWallet,
        width: 180,
        height: 180,
        correctLevel: QRCode.CorrectLevel.M
      });
    } else {
      qrContainer.textContent =
        "QR code unavailable. Please copy the wallet address.";
    }

    // Start 30-minute countdown
    paymentDeadline = Date.now() + 30 * 60 * 1000;

    updateTimer();

    clearInterval(timerInterval);
    timerInterval = setInterval(updateTimer, 1000);

    modal.classList.remove("hidden");

    clearInterval(poller);
    poller = setInterval(checkOrder, 8000);

    checkOrder();

  } catch (e) {
    alert(e.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Pay Now <span>→</span>';
  }
});

function updateTimer() {
  const timer = document.querySelector("#timer");
  const message = document.querySelector("#timer-message");

  if (!timer || !paymentDeadline) return;

  const remaining = Math.max(0, paymentDeadline - Date.now());

  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);

  timer.textContent =
    `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  if (remaining <= 0) {
    clearInterval(timerInterval);

    timer.textContent = "00:00";

    message.textContent =
      "Time expired. If you already sent payment, wait for confirmation. Do not send another payment.";
  }
}

async function checkOrder() {
  if (!activeOrder) return;

  try {
    const r = await fetch(`/api/orders/${activeOrder.id}`);
    if (!r.ok) return;

    const o = await r.json();

    if (o.status === "confirmed") {
      clearInterval(poller);
      clearInterval(timerInterval);

      const s = document.querySelector("#status");

      s.textContent = "Payment confirmed on Solana. Thank you!";
      s.classList.add("ok");

      document.querySelector("#tx").textContent =
        `Transaction: ${o.signature}`;

      document.querySelector("#timer").textContent = "PAID";

      document.querySelector("#timer-message").textContent =
        "Your payment has been confirmed.";
    }
  } catch {}
}

document.querySelector("#close").onclick = () => {
  modal.classList.add("hidden");
};

document.querySelector("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(activeWallet);

    document.querySelector("#copy").textContent = "Copied!";

    setTimeout(() => {
      document.querySelector("#copy").textContent = "Copy address";
    }, 2000);

  } catch {
    document.querySelector("#copy").textContent = "Copy failed";
  }
};
