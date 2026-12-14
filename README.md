# SendAm

SendAm is a WhatsApp wallet assistant. Users create a wallet, complete verification, set a payment PIN, and send funds to another SendAm user from chat.

## Current demo

The current preview uses simulated funds. Demo addresses cannot receive real cryptocurrency. Transfers work between registered demo wallets on the same network, with supported assets checked before confirmation.

- Wallet creation through Privy, with a separate optional wallet preview.
- Verification and secure web-based payment PIN confirmation.
- One-time simulated funding, balances, internal transfers, swaps, and history.
- WhatsApp transfer confirmations and recipient notifications.
- Optional email notifications for wallet creation and completed transfers.
- Admin dashboard for operational records and account review.

Live wallet providers and older settlement integrations remain in the source tree. Their presence does not mean live transfers, cash-out, or escrow are enabled in this demo.

## Repository

| Directory | Purpose |
| --- | --- |
| `apps/api` | Express API, WhatsApp flows, wallet services, Prisma schema |
| `apps/landing` | Public website, onboarding, and payment confirmation |
| `apps/admin` | Admin dashboard |
| `demo/wallet-preview` | Standalone simulated wallet service |
| `packages/shared` | Shared frontend utilities |

## Local development

Use the Node version in `.nvmrc`. Configure `apps/api/.env` from its `.env.example`, including `DATABASE_URL` and the required application secrets.

Configure `PRIVY_APP_ID` and `PRIVY_APP_SECRET` on the API service to enable Ethereum wallet creation. SendAm currently creates and stores the Privy wallet address and ID; Privy signing, balance reads, deposits, and transfers are not enabled yet.

```sh
npm install
npm run prisma:generate --workspace=apps/api
npm run prisma:deploy --workspace=apps/api
npm run dev:api
npm run dev:landing
npm run dev:admin
```

Run the frontend dev commands in separate terminals. Configure `VITE_API_BASE_URL` for each frontend: the landing app uses the API origin, while the admin app uses the origin followed by `/api`. Configure `VITE_ADMIN_URL` and `VITE_WHATSAPP_NUMBER` for the public site.

## Demo service and storage

Deploy `demo/wallet-preview` as a separate Node service with build command `npm ci` and start command `npm start`. Set:

- `DEMO_HOST=0.0.0.0`
- `DATABASE_URL` to the PostgreSQL connection used for durable demo storage

The simulator keeps its ledger in a separate `sendam_demo_ledger` table. It does not store demo balances in the main wallet records. PostgreSQL preserves balances, funding records, and history across service restarts. Without PostgreSQL, local development uses a JSON file; hosted file storage requires a persistent disk.

On the API service, set `SENDAM_DEMO_WALLET_API_URL` to the simulator's HTTPS origin. See [the demo guide](demo/wallet-preview/README.md).

## Email notifications

Set `RESEND_API_KEY` and `EMAIL_FROM` on the API service. Use a verified Resend sender domain for delivery to customers. The Resend test sender is restricted to the account owner's address.

Wallet creation triggers a welcome email when an email address is available. Successfully completed SendAm transfers trigger separate sender and recipient emails when their addresses are available. Demo notifications explicitly identify simulated funds.

Emails are best-effort: provider errors do not undo wallet creation or transfers, and there is no background retry or historical backfill. Older accounts without stored email addresses do not receive transfer emails. External blockchain deposits are not monitored by this notification flow.

## Deployment

Pushes to `main` run CI. Connected hosting projects can deploy from that branch; the additional deploy-hook workflow requires its configured GitHub secrets.

- **API:** persistent Node host, such as Render. Apply Prisma migrations before deploying code that depends on them. Configure WhatsApp credentials, `LANDING_BASE_URL`, application secrets, and `CORS_ORIGINS` using `apps/api/.env.example`.
- **Landing:** Vite build from `apps/landing`, output `dist`.
- **Admin:** Vite build from `apps/admin`, output `dist`.
- **Demo:** standalone service described above.

The API is a long-running Express server with asynchronous webhook processing; it is not configured as a Vercel serverless API. Use `/health` for database health checks.

## Public pages

| Route | Purpose |
| --- | --- |
| `/` | Public website |
| `/onboard` | Verification and PIN setup |
| `/confirm-payment` | Expiring payment confirmation link |

## Validation

```sh
npm test
npm run build:landing
npm run build:admin
```

The demo PostgreSQL integration test is documented in the demo guide. It uses an isolated schema to verify persistence and atomic updates.

## Security and scope

Payment PINs are entered through the secure confirmation page, not sent through chat or email. WhatsApp webhooks require signature verification in production. Admin endpoints require authentication. The legacy unauthenticated wallet REST API is disabled in production unless explicitly enabled.

The demo is not a production financial service. Live-provider onboarding, compliance, operational monitoring, and security review are still required before enabling real-money functionality.

## License

MIT. See `LICENSE`.
