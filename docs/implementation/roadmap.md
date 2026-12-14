# Implementation roadmap

## Current release

- Create Ethereum-compatible wallets through Privy.
- Store provider wallet IDs and public addresses in PostgreSQL.
- Support WhatsApp onboarding and secure account setup.
- Keep the optional simulated wallet preview isolated from live wallets.
- Fail closed for live deposits, balance reads, and transfers.

## Before live operations

1. Define the supported wallet ownership and authorization model in Privy.
2. Add authenticated balance and transaction history reads.
3. Add deposit detection, confirmations, and user notifications.
4. Add transfer signing with idempotency, limits, and recipient safeguards.
5. Add reconciliation, monitoring, and incident recovery.
6. Complete security, legal, and compliance reviews before accepting funds.

## Product improvements

- Improve onboarding completion and wallet recovery support.
- Add automated coverage for Privy wallet creation and account provisioning.
- Improve admin visibility into wallet provider status and failed setup attempts.
- Review KYC and fiat provider integrations before enabling those flows.
