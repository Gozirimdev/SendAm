# Wallet operations roadmap

The current service creates Ethereum-compatible wallets through Privy and stores their provider IDs and public addresses. Live deposits, balances, signing, and transfers are disabled.

## Before enabling live value

1. Choose and document the live wallet operating model in Privy.
2. Add authenticated balance and transaction history reads.
3. Add deposit detection and confirmation handling.
4. Add transfer signing with server-side authorization, spending limits, recipient checks, and idempotency.
5. Add reconciliation, alerting, and recovery for provider timeouts and partial failures.
6. Review the full flow with security, compliance, and operational owners before accepting funds.

## Boundaries

- Privy app secrets remain on the API service.
- The database stores wallet IDs and public addresses, never private keys.
- Simulated preview accounts remain isolated from live wallet accounts.
- Live wallet endpoints fail closed until their implementation is complete.
- User-facing messages must clearly distinguish created addresses from wallets that can safely receive funds.
