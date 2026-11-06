# SendAm API

Express backend for the new SendAm architecture: WhatsApp conversational payments, managed wallets, payment orchestration, compliance, voice transcription, escrow, pricing, queues, and admin monitoring.

## Architecture

The backend routes work through these modules:

```text
src/
  whatsapp/      Conversational assistant
  account/       User-to-address mapping and movement
  custody/       HMAC client for the private custody service
  chain/         Read-only Lisk access (balances, preflight, health)
  faucet/        In-chat testnet funding
  payment/       Payment Orchestrator
  escrow/        Lisk escrow lifecycle
  compliance/    KYC tiers, PIN, risk, limits
  voice/         Voice note download + transcription
  pricing/       FX and fee quotes
  blockchain/    Rail selection
  queues/        BullMQ queue helpers
  jobs/          Background processors
  common/        Shared audit helpers
```

## Payment Rails

- Lisk is the settlement layer for every on-chain route, domestic and cross-border alike.
- Yellow Card and Paychant are intended for NGN/USDC cash-in and cash-out.
- Users never choose or see the rail; the Payment Orchestrator records it internally.

## Wallets

This service holds **no wallet signing keys**. They are generated, stored, and used only inside the private custody service, which this API reaches over HMAC-authenticated HTTP (`src/custody/custody.client.js`). The API learns an address and a transaction hash; it has no key material and no way to decrypt any.

`src/account/account.service.js` maps a SendAm user to an address. Wallet creation can use the private custody service or Roqqu API Services (RAS). RAS customer-wallet creation requires the customer's first name, last name, and email. Current balance reads, payment preflight, deposit crediting, and settlement are not wired for RAS wallets; newly created RAS addresses must not receive funds until those paths are implemented.

Wallet provisioning is lazy and idempotent on the user id, so it is safe to call on any message: concurrent requests for one user converge on a single wallet.

### WhatsApp wallet onboarding

First-time users receive a deterministic welcome reply and a **Create wallet** button without calling an AI provider. The button opens available custody and RAS network options. RAS networks are filtered to those marked active and wallet-generation-enabled by Roqqu. The user supplies first name, last name, and email before a RAS address is created. `ROQQU_MODE` defaults to `test`; use the matching Test API key in `ROQQU_API_KEY`. Set `ROQQU_MODE=live` only with a Live key after testing. RAS documents USDC on Base (not USDC on Ethereum). After address creation, the user receives a secure PIN/terms setup link. Deposits and transfers stay disabled in SendAm until its receive, balance, and settlement paths are implemented.

To run the wallet preview without Roqqu credentials, deploy `demo/roqqu-pitch` as a separate web service and set `SENDAM_DEMO_WALLET_API_URL` on this API to that service's HTTPS base URL. WhatsApp then uses the isolated simulator for wallet creation, balance checks, and one-time $100-equivalent funding. Transfers are only accepted between preview wallets on the same network. These balances and addresses are simulated and are not connected to Roqqu or a blockchain. Leave `SENDAM_DEMO_WALLET_API_URL` empty to use the normal custody/Roqqu configuration. See the demo folder README for deployment details.

## Queues

WhatsApp webhooks return `200` immediately, then enqueue work through BullMQ when Redis is configured. In local development without Redis, jobs run through an inline fallback.

## Environment

Use `.env.example`. The main provider keys are:

```text
CUSTODY_BASE_URL=
CUSTODY_SIGNING_SECRET=
LISK_RPC_URL=
LISK_USDC_CONTRACT_ADDRESS=
LISK_ESCROW_CONTRACT_ADDRESS=
REDIS_URL=
DEEPGRAM_API_KEY=
SMILE_ID_PARTNER_ID=
SMILE_ID_API_KEY=
YELLOW_CARD_API_KEY=
PAYCHANT_API_KEY=
EXCHANGERATE_API_KEY=
```

### WhatsApp conversational AI

The conversational AI provider generates replies to ordinary WhatsApp messages
and can call account tools when it needs live user data. Structured payment
confirmation and PIN handling remain in the backend's guarded payment flow.
Payment intent classification remains a separate service. The default response
provider is Amazon Bedrock with Nova Lite. Configure these in the API host
environment, not in the landing or admin frontend:

```text
AI_PROVIDER=bedrock
AWS_REGION=us-east-1
BEDROCK_MODEL_ID=us.amazon.nova-lite-v1:0
AWS_BEARER_TOKEN_BEDROCK=<secret>
```

Keep the bearer token in Render's secret environment variables. `GET
/health/features` reports whether the selected conversational AI provider has
credentials configured, without returning the credential itself. Conversation
history requires Redis; without Redis, replies still work but context is not
retained between messages.

## Tech Stack

- Node.js
- Express
- PostgreSQL (Neon) with Prisma
- `ethers` for read-only chain access
- WhatsApp Business Cloud API
- BullMQ / Redis
- Axios
- Helmet, CORS, Morgan
- PostgreSQL-backed rate limiting (`express-rate-limit` + a custom shared store)
- `node:test` for the test suite

## Folder Structure

```text
apps/api/
  src/
    config/        Environment and database configuration
    controllers/   Webhook, wallet, and admin request handlers
    whatsapp/      Conversational assistant
    account/       User-to-address mapping and movement
    custody/       HMAC client for the private custody service
    chain/         Read-only Lisk access (balances, preflight, health)
    faucet/        In-chat testnet funding
    payment/       Payment Orchestrator
    escrow/        Lisk escrow lifecycle
    compliance/    KYC tiers, PIN, risk, limits
    voice/         Voice note download + transcription
    pricing/       FX and fee quotes
    blockchain/    Rail selection
    queues/        BullMQ queue helpers
    jobs/          Background processors
    middlewares/   Error handling, not-found, admin auth, webhook verify,
                   WhatsApp signature verify, Postgres rate-limit store
    routes/        Express route definitions
    services/      WhatsApp, crypto, adminAuth, rateLimit services
    common/        Prisma client, audit helpers, shared record utils
    utils/         Response helpers, logger, validators
    app.js         Express app setup (middleware, routes)
    server.js      Database connection and server start
  prisma/          Prisma schema and migrations
  test/            node:test suites (crypto, admin auth, validators)
```

## Run

## API Routes

All JSON responses use a consistent envelope:

```jsonc
// success
{ "success": true, "message": "…", "data": { /* … */ } }
// error
{ "success": false, "message": "…" }
```

### Health

```text
GET /health      Liveness/readiness probe (503 if the database link is down)
```

### WhatsApp Webhook

```text
GET  /webhook    Verification handshake (echoes hub.challenge)
POST /webhook    Receives messages — X-Hub-Signature-256 verified first
```

### Admin Routes

```text
POST /api/admin/login          Exchange ADMIN_PASSWORD for a session token
GET  /api/admin/stats          (requires Bearer token)
GET  /api/admin/users          (requires Bearer token)
GET  /api/admin/wallets        (requires Bearer token)
GET  /api/admin/transactions   (requires Bearer token)
GET  /api/admin/escrows        (requires Bearer token)
GET  /api/admin/kyc            (requires Bearer token)
GET  /api/admin/audit-logs     (requires Bearer token)
GET  /api/admin/system-health  (requires Bearer token)
```

`POST /api/admin/login` takes `{ "password": "…" }` and returns `{ data: { token } }`. Send that token as `Authorization: Bearer <token>` on the other admin routes. The login endpoint is rate-limited (10 attempts / 15 min) on top of the global limiter.

The list endpoints (`/users`, `/wallets`, `/transactions`) are paginated via `?page` (default 1) and `?limit` (default 50, max 100). `data` is the array of items; a `pagination` block (`{ page, limit, total, totalPages }`) is returned alongside.

### Wallet Routes (optional, for testing without WhatsApp)

```text
POST /api/wallet/create        { phoneNumber }
GET  /api/wallet/:phone/balance
POST /api/wallet/send          { phoneNumber, amount, destination }
```

> ⚠️ These routes are **unauthenticated** — the phone number in the request body is the only identity. They are intended for local testing of the same wallet actions used by WhatsApp. They are **disabled in production by default**; set `ENABLE_WALLET_REST_API=true` to expose them (not recommended without adding per-user auth first). WhatsApp is the real, signature-verified product surface.

### Compliance Self-Service Routes (optional, for testing without WhatsApp)

```text
POST /api/compliance/kyc/start   { phoneNumber, providerReference }
POST /api/compliance/pin         { phoneNumber, pin }
```

> ⚠️ Same story as the wallet routes above — no per-user identity check, gated behind the same `ENABLE_WALLET_REST_API` flag (`middlewares/requireRestApiEnabled`), and disabled in production by default. `GET /api/compliance/kyc/:phone` and `POST /api/compliance/kyc/:id/review` are different: those require an admin Bearer token and are always on.

## Environment Variables

Create an `.env` file in `apps/api` using `.env.example` as a guide. The app **fails fast at startup** if the required secrets are missing or weak.

```env
PORT=3002
NODE_ENV=development
MONGODB_URI=mongodb://localhost:27017/sendam

# REST API CORS allowlist (comma-separated). Required in production.
CORS_ORIGINS=http://localhost:3000,http://localhost:3001

# Required. Admin dashboard auth. ADMIN_PASSWORD is the login password;
# JWT_SECRET (>= 32 chars) signs HMAC session tokens.
ADMIN_PASSWORD=
JWT_SECRET=
ADMIN_SESSION_TTL_HOURS=12

# WhatsApp Business Cloud API
WHATSAPP_TOKEN=your_whatsapp_token_here
WHATSAPP_PHONE_NUMBER_ID=your_phone_id_here
WHATSAPP_VERIFY_TOKEN=your_verify_token
# Required in production. Verifies the X-Hub-Signature-256 header.
WHATSAPP_APP_SECRET=

# Per-user transfer guardrails (USDC)
MAX_SEND_AMOUNT=1000
DAILY_SEND_LIMIT=5000
MAX_SENDS_PER_DAY=50

# Rate limiting (Mongo-backed, shared across instances)
RATE_LIMIT_WINDOW_MIN=15
RATE_LIMIT_MAX=100
BOT_RATE_WINDOW_SEC=60
BOT_RATE_MAX=20

# Required for wallets. Private custody service that holds every signing key.
# CUSTODY_SIGNING_SECRET must match SERVICE_SIGNING_SECRET on that deployment.
CUSTODY_BASE_URL=
CUSTODY_SIGNING_SECRET=

# Optional: expose the unauthenticated REST wallet API (off in prod by default)
ENABLE_WALLET_REST_API=false
```

`CUSTODY_SIGNING_SECRET` authenticates this API to the custody service and must match the secret configured there. Generate one with:

```bash
openssl rand -hex 32
```

## Running Locally

From the repository root:

```bash
npm install
npm run prisma:generate --workspace=apps/api
npm run prisma:deploy --workspace=apps/api
npm run dev --workspace=apps/api
```

For local schema changes during development:

```bash
npm run prisma:migrate --workspace=apps/api
```

## Important Gaps

This refactor adds production module boundaries, Prisma/PostgreSQL persistence, and provider adapters, but real-money launch still needs final provider onboarding, contract deployment, worker deployment, automated tests, monitoring, admin RBAC, and compliance approval — including real per-user authentication for the compliance PIN and KYC-start endpoints, which are gated off in production for now (see below).

The backend runs on `http://localhost:3002`.

## Testing

Unit tests (crypto, admin auth, validators) run on the built-in Node test runner — no extra dependencies:

```bash
npm test                         # from apps/api
npm run test --workspace=apps/api  # from the repo root
```

Quick syntax check on a file you changed:

```bash
node --check src/app.js
```

## Testing The REST API

> Requires `ENABLE_WALLET_REST_API=true` (default outside production).

Create a wallet:

```bash
curl -X POST http://localhost:3002/api/wallet/create \
  -H "Content-Type: application/json" \
  -d '{"phoneNumber":"+2348000000000"}'
```

Check balance:

```bash
curl http://localhost:3002/api/wallet/+2348000000000/balance
```

Send a payment:

```bash
curl -X POST http://localhost:3002/api/wallet/send \
  -H "Content-Type: application/json" \
  -d '{"phoneNumber":"+2348000000000","amount":"5","destination":"0xDESTINATIONADDRESS"}'
```

## Testing WhatsApp Webhooks Locally

1. Start the backend on port `3002`.
2. Expose the backend with `ngrok` or `localtunnel`.
3. Configure the WhatsApp Business webhook URL as `https://your-public-url/webhook`.
4. Set the same verify token in WhatsApp and `WHATSAPP_VERIFY_TOKEN`.
5. Set `WHATSAPP_APP_SECRET` to your Meta app secret so POST signatures verify (in development, an unset secret is allowed with a warning; in production unsigned POSTs are rejected).
6. Send a WhatsApp message to the configured business number.

## Security Posture

Already in place:

- Real admin authentication with HMAC-signed, expiring session tokens; the API refuses to start without `ADMIN_PASSWORD` and `JWT_SECRET`.
- Admin API routes protected by the `requireAdmin` middleware; login endpoint rate-limited.
- WhatsApp webhook POSTs verified against `X-Hub-Signature-256` (fail-closed in production).
- Inbound message idempotency to prevent duplicate transfers from webhook retries.
- KYC tiers with daily/single-transaction limits and risk scoring, enforced on every payment via the Payment Orchestrator.
- CORS allowlist enforced in production; PostgreSQL-backed shared rate limiting.
- The unauthenticated REST wallet API, and the equally unauthenticated `POST /api/compliance/pin` / `POST /api/compliance/kyc/start`, are all disabled in production by default (`ENABLE_WALLET_REST_API`).

## Security and Production Requirements

Before a real-money launch, this backend still needs:

- Real per-user authentication for `POST /api/compliance/pin` and `POST /api/compliance/kyc/start` — they currently accept any phone number with no identity check, so they're kept behind the production flag rather than actually fixed; no user can self-serve a PIN or start KYC in production until this is built.
- Managed secret/key management (KMS/HSM) for provider credentials, with key rotation.
- Audit-log coverage for all sensitive admin and compliance actions, plus monitoring and alerting.
- Replacement of the single shared admin password with real admin accounts and roles.
- Broader automated test coverage (payment orchestrator, wallet, webhook, voice, compliance, and escrow flows).
- Legal, compliance, KYC, AML, and custody review where required.

## Current Limitations

- Simple WhatsApp command/intent parsing (regex-based).
- Single shared admin password (no per-admin accounts or roles yet).
- REST wallet API, compliance PIN, and KYC-start endpoints are unauthenticated by design and disabled in production by default (see above) — no working production path until real per-user auth exists.
- No customer web login/signup — WhatsApp phone number is the identity.
- Fiat ramp execution is stubbed pending provider onboarding.

## Wallet-created emails

Wallet creation through the demo/Roqqu onboarding flow sends a transactional email to the customer email collected during setup. Configure `RESEND_API_KEY` and `EMAIL_FROM` on the API service (not the demo service). Use a sender on a domain verified in Resend, for example `SendAm <notifications@your-domain.com>`. See https://resend.com/docs/api-reference/emails/send-email.

Emails contain the wallet address and network, with a simulated-funds notice for demo wallets. No PINs or setup tokens are included. Existing-wallet lookups do not send emails. Custody flows without a collected email skip this notification. Email errors are logged without customer addresses or credentials and do not fail wallet creation. This is a best-effort notification: there is no background retry or historical backfill. A successful API response means the provider accepted the email, not that inbox delivery was verified.

Completed SendAm transfers also send separate sent/received emails using the nullable User.email field. New wallet setup persists that address; older accounts need their notification email populated before they can receive emails. Failed/pending transfers and external deposits do not trigger these notifications. Apply Prisma migrations before deploying this version.
