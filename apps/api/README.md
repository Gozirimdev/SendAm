# SendAm API

Express API for WhatsApp onboarding, Privy wallet creation, the simulated wallet preview, account setup, and administration.

## Wallets

Configure `PRIVY_APP_ID` and `PRIVY_APP_SECRET` on the API service. The API creates Ethereum-compatible Privy wallets and stores the Privy wallet ID and public address. Keep the app secret server-side.

Live deposits, balance reads, withdrawals, and transfers are disabled. Do not send funds to a wallet address created by this deployment. The optional service in `demo/wallet-preview` uses simulated balances and supports preview-only transfers between its own wallets.

## Local development

Create `apps/api/.env` from `.env.example`, configure `DATABASE_URL` and the application secrets you need, then run from the repository root:

```sh
npm install
npm run prisma:generate --workspace=apps/api
npm run prisma:deploy --workspace=apps/api
npm run dev:api
```

The API uses PostgreSQL and Prisma. Configure WhatsApp credentials to receive and send WhatsApp messages. Configure the Privy credentials to enable wallet creation.

## Routes

- `GET /health` checks API and database health.
- `GET /health/features` reports which optional services are configured.
- `GET /health/whatsapp` reports WhatsApp connectivity.
- `POST /webhook` receives WhatsApp events.
- `/api/onboarding` handles secure setup links.
- `/api/payment-confirmation` handles PIN-confirmed preview actions.
- `/api/admin` contains authenticated admin endpoints.
- `/api/wallet` is disabled in production unless `ENABLE_WALLET_REST_API=true`.

The wallet REST endpoints do not enable live transfers. Any attempt to execute a live transfer fails closed while that capability is being implemented.

## Demo wallet preview

Deploy `demo/wallet-preview` separately and set `SENDAM_DEMO_WALLET_API_URL` to its HTTPS origin. Its funds and addresses are simulated and are not connected to a blockchain. See the demo service README for storage and deployment details.

## Environment

Use `.env.example` as the reference. Never commit `.env` files or expose Privy secrets in client-side code.
