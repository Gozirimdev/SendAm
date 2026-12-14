# Current architecture

SendAm currently supports WhatsApp onboarding, Privy wallet creation, and an optional simulated wallet preview. It does not support live deposits, balance reads, withdrawals, or transfers.

## Wallet creation

1. WhatsApp onboarding creates or finds the SendAm user record.
2. When the user chooses a wallet, the API calls Privy's server API using `PRIVY_APP_ID` and `PRIVY_APP_SECRET`.
3. A stable external ID makes wallet creation retry-safe.
4. SendAm stores the provider wallet ID and public address in PostgreSQL. The Privy secret and wallet signing material stay outside the browser and SendAm database.
5. The user receives the address with a notice that it is not ready to receive funds.

## Simulated preview

The optional `demo/wallet-preview` service owns its own simulated ledger. Preview balances, transfers, swaps, and funding are separate from Privy wallets and have no blockchain value.

## Main components

- `apps/api/src/privy`: Privy wallet creation client.
- `apps/api/src/account`: account-to-wallet mapping and persisted wallet records.
- `apps/api/src/whatsapp`: WhatsApp webhook, onboarding, and conversational flow.
- `apps/api/src/onboarding`: secure setup links and account setup.
- `apps/api/src/common`: database, audit, and shared API helpers.
- `demo/wallet-preview`: isolated simulated wallet service.
- `apps/landing` and `apps/admin`: public onboarding and authenticated administration.

## Operational requirements

- PostgreSQL is required for the API.
- Privy credentials are required for live wallet address creation.
- WhatsApp credentials are required for WhatsApp messaging.
- Live wallet operations must remain disabled until balance, deposit, and signing flows are implemented and reviewed.
