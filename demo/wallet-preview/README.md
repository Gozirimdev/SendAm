# SendAm wallet preview

This folder is a self-contained demo. It does not import the main SendAm app or modify its runtime. It can share its PostgreSQL connection while storing demo data in a separate `sendam_demo_ledger` table. It runs as a small Node server with a static browser UI.

## Simulation

This folder is a standalone simulation. It does not call a wallet provider or any blockchain. It supports up to 500 simulated wallets by default (configurable via `DEMO_WALLET_LIMIT` environment variable). After wallet creation, **Fund account** can be used once to set the balance to a $100 USD equivalent in the selected asset, using illustrative prices. Simulated balances can be transferred only between wallets registered in this preview, on the same network. Swaps are limited to the two configured demo assets for that network and use illustrative prices with a 0.5% demo fee. External addresses are rejected by the server. These addresses cannot receive real crypto.

When `DATABASE_URL` is set, wallets, balances, one-time funding, and transaction history are stored in PostgreSQL. The service creates its own `sendam_demo_ledger` table automatically; the database role needs CREATE TABLE permission. Mutations use transactions and a row lock across server instances. Database failures never fall back to file storage. Existing JSON files are not automatically imported, so back up and migrate any existing file ledger before switching.

Without `DATABASE_URL`, wallet records are saved in `data/wallets.json` locally, and are excluded from Git. Set `DEMO_DATA_DIR` to a persistent directory in hosted deployments; without persistent storage, redeploys or restarts can lose wallet records and one-time funding history. To reset the demo and its wallet limit, stop the server and remove `wallets.json` from the configured data directory, or clear the `sendam_demo_ledger` table if using PostgreSQL.

## Run locally

Requirements: Node.js 20.6 or newer. From this folder:

Copy `.env.example` to `.env`, then run `npm install` and `npm start`.

PowerShell:

```powershell
Copy-Item .env.example .env
npm start
```

macOS/Linux:

```sh
cp .env.example .env
npm start
```

Open `http://127.0.0.1:4178`.

## Connect WhatsApp

Deploy this folder as a separate Render web service (root directory `demo/wallet-preview`, start command `npm start`) and set `DEMO_HOST=0.0.0.0` on that service. Set the build command to `npm ci`. Add `DATABASE_URL` with the same PostgreSQL connection string used by the SendAm API service, and remove `DEMO_DATA_DIR`. PostgreSQL storage works without a Render disk. Alternatively, for file storage, attach a persistent disk and set `DEMO_DATA_DIR` to its mount path. Then set `SENDAM_DEMO_WALLET_API_URL` on the SendAm API service to the demo service's HTTPS base URL and redeploy the API. WhatsApp wallet creation, the **Fund account** button, and balance checks will use the simulator. Funding is one-time and targets a $100 USD equivalent balance. Remove that API variable to return WhatsApp onboarding to the configured live wallet providers.

## Demo API routes

All endpoints below are implemented locally in this folder and return `demo: true`. Their `/api/wallet-preview/` prefix is used only by this simulator.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/wallet-preview/networks` | List simulated supported networks |
| `POST` | `/api/wallet-preview/wallets/generate-wallet` | Create a simulated wallet with a zero balance |
| `POST` | `/api/wallet-preview/wallets/import-legacy` | Verify and register a deterministic `DEMO-LOCAL` wallet issued by an earlier SendAm build |
| `POST` | `/api/wallet-preview/wallets/fund` | Set a wallet's balance to a $100 USD equivalent once |
| `GET` | `/api/wallet-preview/wallets` | List demo wallets (maximum 100) |
| `POST` | `/api/wallet-preview/balances` | Read a demo wallet's ledger balance; JSON body: `{ "address": "DEMO-…" }` |
| `POST` | `/api/wallet-preview/wallets/send` | Transfer between two registered demo wallets only |
| `GET` | `/api/wallet-preview/transactions?address=DEMO-…` | Read demo wallet activity |
| `GET` | `/api/wallet-preview/prices` | Return illustrative conversion prices |
| `POST` | `/api/wallet-preview/trade/swap` | Simulate an asset swap; JSON body: `{ "address": "DEMO-…", "fromAsset": "ETH", "toAsset": "USDC", "amount": 0.01 }` |

Wallet creation accepts `{ "network": "erc20", "customer": { "email": "ada@example.com", "first_name": "Ada", "last_name": "Okafor" } }`. Internal sends accept `{ "from_address": "DEMO-…", "to": "DEMO-…", "amount": 0.001 }`. A recipient must be another wallet in this same demo and use the same network/token.

## Scope

- Customer name, email, and supported network selection
- Wallet address shown in the customer chat preview and wallet list
- One-time $100 USD-equivalent funding converted to the selected coin
- Copy address action, balance view, and local transaction history
- Internal SendAm-demo transfers and same-network asset swaps, checked and applied atomically on the server
- Hard server-side limit of 100 wallets
- No real deposits, withdrawals, swaps, or blockchain balance changes

## Storage verification

Run `npm test` with `DEMO_TEST_DATABASE_URL` set to a PostgreSQL database where the test role may create schemas. The integration test creates and removes an isolated random schema and checks restart persistence, concurrent writes, rollback, and idempotent mutations. Without that variable the database test is skipped.
