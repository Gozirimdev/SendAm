# Feature status

## Available

- WhatsApp user onboarding and account setup.
- Ethereum-compatible wallet creation through Privy.
- Storage of provider wallet IDs and public addresses.
- Optional wallet preview with simulated funding, balance reads, swaps, and transfers.
- Admin views for account and transaction records.

## Not available for live wallets

- On-chain balance reads.
- Deposits or withdrawal monitoring.
- Wallet signing and live transfers.
- Live fiat cash-in or cash-out.

Privy currently creates wallets only. Do not send funds to addresses created by SendAm until the missing wallet operations are implemented and reviewed. Preview wallet balances are simulated and cannot be redeemed.

## Configuration

- `PRIVY_APP_ID` and `PRIVY_APP_SECRET` enable wallet creation.
- `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` enable outbound WhatsApp messages.
- `SENDAM_DEMO_WALLET_API_URL` enables the separate simulated preview service.
- `DATABASE_URL` connects the API to PostgreSQL.
