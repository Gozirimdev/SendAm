# SendAm wallet pitch demo

This folder is a self-contained demo. It does not import the main SendAm app, use its database, or modify its runtime. It runs as a small Node server with a static browser UI.

## Pitch mode

This folder is a standalone simulation. It does not call Roqqu or any blockchain. It lets a presenter create up to 20 wallets, shows a clearly fake `DEMO-*` address, and adds a simulated $50 credit in the selected coin using illustrative prices. Demo funds can be transferred only between wallets registered in this demo, on the same network and token. External addresses are rejected by the server. No real funds move; never deposit to a demo address.

Wallet records are saved in `data/wallets.json`, inside this folder, and are excluded from Git. To reset the demo and its 20-wallet limit, stop the server and remove that file.

## Run locally

Requirements: Node.js 20.6 or newer. From this folder:

Copy `.env.example` to `.env`, then run `npm start`.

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

## Demo API routes

All endpoints below are implemented locally in this folder and return `demo: true`. Their `/api/ras/` prefix and request shapes help demonstrate the intended integration; they are not Roqqu endpoints.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/ras/networks` | List simulated supported networks |
| `POST` | `/api/ras/wallets/generate-wallet` | Create a fake wallet and credit its demo ledger with $50 equivalent |
| `GET` | `/api/ras/wallets` | List demo wallets (maximum 20) |
| `POST` | `/api/ras/balances` | Read a demo wallet's ledger balance; JSON body: `{ "address": "DEMO-…" }` |
| `POST` | `/api/ras/wallets/send` | Transfer between two registered demo wallets only |
| `GET` | `/api/ras/transactions?address=DEMO-…` | Read demo wallet activity |
| `GET` | `/api/ras/prices` | Return illustrative conversion prices |
| `POST` | `/api/ras/trade/swap` | Returns `403`; swaps are outside this demo |

Wallet creation accepts `{ "network": "erc20", "customer": { "email": "ada@example.com", "first_name": "Ada", "last_name": "Okafor" } }`. Internal sends accept `{ "from_address": "DEMO-…", "to": "DEMO-…", "amount": 0.001 }`. A recipient must be another wallet in this same demo and use the same network/token.

## Scope

- Customer name, email, and supported network selection
- Wallet address shown in the customer chat preview and wallet list
- Simulated $50 starting credit converted to the selected coin for display
- Copy address action, balance view, and local transaction history
- Internal SendAm-demo transfers, checked and applied atomically on the server
- Hard server-side limit of 20 wallets
- No real Roqqu calls, deposits, withdrawals, swaps, or blockchain balance changes
