# AVERY USDC — Render starter

A branded checkout page that creates order IDs, displays the merchant's Solana address, and checks confirmed USDC transfers on Solana Mainnet.

## Important payment-flow limitation
The Cash App button opens Cash App, but Cash App does not provide a public URL scheme that reliably pre-fills an arbitrary external Solana recipient and amount. The customer must use Cash App's supported USDC send/withdraw flow, paste the receiving address, choose Solana, and confirm. Availability depends on the customer's account, region, and Cash App eligibility. This is not Cash App Pay merchant checkout and does not claim to be affiliated with Cash App or Circle.

The website does not custody funds or ask for seed phrases/private keys.

## Deploy to Render
1. Create a GitHub repository and upload the contents of this folder.
2. In Render, choose **New > Blueprint** and connect that repository. Render reads `render.yaml`.
3. In the service environment, set `SOLANA_RPC_URL` to a reliable Solana Mainnet RPC endpoint. A paid provider is recommended for production reliability.
4. Render generates `ADMIN_TOKEN` automatically. Keep it secret.
5. Deploy. The persistent disk stores SQLite order records.

## Admin orders
Use:
`GET https://YOUR-SERVICE.onrender.com/api/admin/orders`
with request header:
`x-admin-token: YOUR_ADMIN_TOKEN`

Do not share the admin token publicly.

## Verification notes
- Uses the official Solana USDC mint on mainnet.
- Orders expire for automatic matching after 24 hours.
- The scanner checks recent signatures to the merchant's USDC associated token account and matches the exact USDC amount.
- If multiple pending orders have the same amount, automatic matching can be ambiguous. For production, use a payment processor or unique deposit addresses/memo-aware flow for stronger order attribution.
- Test with small payments before accepting customer funds. A transaction can take time to appear depending on RPC provider indexing.
- This starter is not audited. Have the payment verification logic reviewed before production use.

## Local run
Requires Node.js 20+.
```bash
npm install express better-sqlite3 @solana/web3.js @solana/spl-token
RECEIVING_WALLET=7iXwytg65cYc7fLuVAHKmpWscJUMFC8dusZrpwud86XS \
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com \
ADMIN_TOKEN=change-this \
npm start
```
