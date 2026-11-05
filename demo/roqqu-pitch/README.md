# SendAm wallet pitch demo

This folder is a self-contained demo. It does not import the main SendAm app, use its database, or modify its runtime. It runs as a small Node server with a static browser UI.

## Pitch mode

The default mode is simulated. It lets a presenter create up to 20 wallets, shows a non-blockchain `DEMO-*` address, and adds a simulated $50 credit in the selected coin using approximate display prices. Transfers are disabled by the server. Do not send real funds to demo addresses.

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

## Optional Roqqu address creation

By default, addresses are simulated. To have this demo request actual addresses from Roqqu, set `ROQQU_DEMO_MODE=live` and provide `ROQQU_API_KEY` in this folder's `.env`. Set `ROQQU_MODE=test` with the Test API key or `ROQQU_MODE=live` with the Live API key. The key stays server-side and is never sent to the browser. Roqqu requests may still fail while Cloudflare challenges the Render or local server request.

Even in Roqqu mode, the $50 credit is simulated and transfers remain disabled. The app clearly distinguishes a real Roqqu address from demo balances; do not use this pitch demo to receive deposits.

## Scope

- Customer name, email, and supported network selection
- Wallet address shown in the customer chat preview and wallet list
- Simulated $50 starting credit converted to the selected coin for display
- Copy address action
- Hard server-side limit of 20 wallets
- No sends, withdrawals, trades, or real balance changes
