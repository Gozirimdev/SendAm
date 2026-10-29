# SendAm Feature Status Classification

**Date:** 2026-10-29

This document classifies each significant SendAm feature by implementation status and provides evidence for the classification.

## Classification Levels

- **WORKING** ✅ - Verified by code inspection, has tests, or documented as functional
- **PARTIALLY IMPLEMENTED** ⚠️ - Core logic exists but missing critical components
- **SCAFFOLDED** 🏗️ - Models/types exist, minimal logic, blockers present
- **PLANNED** 📋 - Documented but not implemented
- **BLOCKED** 🚫 - Implementation exists but requires external resources

---

## 1. WhatsApp Integration

### 1.1 Webhook Processing
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/controllers/webhook.controller.js` - Full implementation
- `X-Hub-Signature-256` verification in production
- Message idempotency via `ProcessedMessage` table
- Per-sender rate limiting (20 messages/60sec)
- Test: `apps/api/test/webhookVerification.test.js`

**Verification Path:**
```
Incoming webhook → Signature verification → Rate limit check → 
Idempotency check → Message processing → 200 response
```

### 1.2 Message Sending
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/services/whatsapp.service.js` - sendTextMessage()
- Health check endpoint at `/health/whatsapp`
- Swallows errors (webhook never failed due to send failure)
- Uses WhatsApp Cloud API with bearer token

**Gaps:**
- No delivery receipt tracking
- No message template support

### 1.3 Encrypted PIN Flow
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/whatsapp/flow.crypto.js` - RSA-2048 decryption
- `apps/api/src/whatsapp/pinFlow.service.js` - Flow orchestration
- `apps/api/src/controllers/flow.controller.js` - Endpoint handler
- Test: `apps/api/test/flowCrypto.test.js`
- Documentation: `apps/api/docs/whatsapp-pin-flow.md`
- Falls back to in-chat PIN if not configured

**Requirements:**
- `WHATSAPP_PIN_FLOW_ID`
- `WHATSAPP_FLOW_PRIVATE_KEY`
- `WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE`

---

## 2. Conversational AI

### 2.1 Intent Classification
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- `apps/api/src/sendamAi/sendamAi.client.js` - HTTP client for intent decoder
- Supports: GREETING, SEND, BALANCE, RECEIVE, ESCROW, CASH_OUT, RECEIPTS
- Test: `apps/api/test/assistantIntentMapping.test.js`
- Handles colloquialisms: "5k", "1.5m", Pidgin/Yoruba/Igbo/Hausa
- Fallback: Local regex for "send X to Y"

**What Works:**
- Intent classification from free-form text
- Tone-matched greeting replies
- Multi-turn flow management (e.g., name collection)

**What's Missing:**
- No conversational depth (cannot answer follow-up questions)
- No explanation capability
- No knowledge retrieval
- No context awareness between messages

### 2.2 Conversational AI Chatbot
**Status:** MISSING ❌

**Evidence:**
- `apps/api/src/whatsapp/assistant.service.js` uses hardcoded conditional logic
- No AI SDK installed (`package.json` has no `@anthropic-ai/sdk` or similar)
- No environment variables for AI provider configuration
- No conversation context storage

**Current Behavior Examples:**
```javascript
// Line 95-96: Hardcoded greeting fallback
const FALLBACK_GREETING_REPLY = 'Hi! I can help you send money, check balance...';

// No ability to answer:
// - "What is a transaction hash?"
// - "Why is my payment pending?"
// - "Tell me more about escrow"
// - "How do I fund my wallet?"
```

**Requirements for Real Chatbot:**
1. AI SDK (Anthropic, OpenAI, or similar)
2. Conversation context management
3. Tool/action registry for backend operations
4. Prompt engineering for SendAm domain
5. Conversation memory per user
6. Timeout and retention policies

### 2.3 Multi-turn Flows
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- `apps/api/src/whatsapp/assistant.service.js` - Name collection flow
- Uses sendamAi's `/flow/start` and follow-up resolution
- Stores `pendingFlow` on User record with expiration
- 15-minute TTL

**What Works:**
- Can collect name over multiple messages
- Token-based state management
- Expiration handling

**What's Missing:**
- Only one flow type implemented (name collection)
- No KYC document collection flow
- No dispute resolution flow
- No multi-step payment confirmation

---

## 3. Wallet & Account Management

### 3.1 Wallet Creation
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/account/account.service.js` - createOrGetWallet()
- Idempotent via custody `ref` (user ID)
- Race-safe (handles Prisma unique constraint violation)
- Audit logged
- Test: `apps/api/test/custodyClient.test.js` (HMAC signing)

**Process:**
1. Check existing wallet
2. Call custody.createWallet({ ref: user.id })
3. Store wallet record
4. Link to user
5. Log audit event

**Custody Service Required:** 🚫
- `CUSTODY_BASE_URL`
- `CUSTODY_SIGNING_SECRET`

### 3.2 Balance Retrieval
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/chain/lisk.reader.js` - getBalance(), getTokenBalances()
- Uses ethers.js JsonRpcProvider
- Queries Lisk RPC directly
- Health check at `/health/lisk`
- Test: `apps/api/test/gasTopup.test.js` (uses balance logic)

**Supported:**
- Native balance (ETH)
- ERC-20 token balances (USDC.e)
- Multi-token enumeration

**Gaps:**
- No caching (every request hits RPC)
- No fallback RPC endpoint
- No balance change webhooks

### 3.3 Transaction History
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- `Transaction` model in Prisma schema
- Indexed by userId + createdAt
- Stored fields: amount, asset, status, txHash, rail, metadata
- Admin endpoint: `GET /api/admin/transactions`

**What Works:**
- Transactions persisted on creation
- Status updates on completion/failure
- Queryable via admin dashboard

**What's Missing:**
- No user-facing REST endpoint (exists but gated by `ENABLE_WALLET_REST_API`)
- No pagination in WhatsApp bot responses
- No real-time status updates
- No automated reconciliation

### 3.4 Address Resolution
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- `apps/api/src/whatsapp/recipient.service.js` - resolveDestination()
- Resolves: phone numbers, aliases, 0x addresses
- Checks: contact list, alias table, address format

**What Works:**
- Phone number → wallet address lookup
- User-defined aliases
- Raw 0x address passthrough

**What's Missing:**
- No ENS/domain name resolution
- No address book sync
- No recipient verification (could send to wrong address)

---

## 4. Payment Execution

### 4.1 Payment Orchestration
**Status:** SUBSTANTIALLY IMPLEMENTED ✅

**Evidence:**
- `apps/api/src/payment/payment.orchestrator.js` - executePayment()
- Compliance checks enforced
- Quote generation
- Rail selection
- Transaction lifecycle management
- Audit logging

**Process:**
```
Sender validation → Rail selection → Compliance check → 
Quote generation → Transaction creation (processing) → 
Gas top-up → Preflight check → custody.transfer() → 
Update status (success/failed) → Audit log
```

**What Works:**
- Idempotency (tx ID as custody key)
- KYC tier enforcement
- Gas management
- Preflight validation (separate gas/token checks)
- Fee calculation (1% hardcoded)

**What's Missing:**
- No retry on transient custody failures
- No reconciliation for stuck transactions
- No cancellation after submission
- No transaction confirmation tracking

### 4.2 PIN Verification
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/compliance/pin.service.js` - verifyPin()
- bcrypt-style hashing with pepper
- Attempt limiting (3 per pending payment)
- Test: `apps/api/test/pinService.test.js`

**Security:**
- ✅ PIN never stored in plaintext
- ✅ pepper adds server-side secret
- ✅ Encrypted Flow keeps PIN out of chat history
- ✅ Attempts tracked on `pendingSend.pinAttempts`

**Gaps:**
- No PIN reset flow (requires re-onboarding)
- No biometric auth (WebAuthn enrolled but not used for payments)

### 4.3 Gas Management
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/payment/gasTopup.js` - ensureGas()
- Auto-refills user wallets before Lisk transfers
- Configurable thresholds
- Idempotent via transaction ID
- Test: `apps/api/test/gasTopup.test.js`

**Configuration:**
- `LISK_GAS_WALLET_ADDRESS` - Platform gas reservoir
- `LISK_GAS_MIN_BALANCE` - Refill trigger (default 0.00005 ETH)
- `LISK_GAS_TOPUP_TO` - Refill target (default 0.0002 ETH)

**Gaps:**
- No monitoring for empty gas wallet
- Silent failure if gas wallet has no funds
- No automated refill of gas wallet itself

### 4.4 Compliance Checks
**Status:** SUBSTANTIALLY IMPLEMENTED ✅

**Evidence:**
- `apps/api/src/compliance/compliance.service.js` - enforceTransactionPolicy()
- KYC tier limits enforced
- Daily spend tracking
- Risk score calculation

**KYC Tiers:**
```
Tier 0: ₦0 daily / ₦0 single        [blocks all]
Tier 1: ₦50k daily / ₦20k single    [onboarding default]
Tier 2: ₦500k daily / ₦200k single
Tier 3: ₦5M daily / ₦1M single
```

**What Works:**
- Amount limits enforced before submission
- Daily spend calculated from recent transactions
- Cross-border vs domestic distinction
- Risk score stored with transaction

**What's Missing:**
- No velocity checks (e.g., 5 sends in 10 minutes)
- No blacklist/sanctions screening
- No AML reporting
- No fraud detection heuristics

---

## 5. Blockchain Integration

### 5.1 Lisk Settlement
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/chain/lisk.reader.js` - ethers.js integration
- `apps/api/src/blockchain/railSelector.js` - Always returns 'lisk' for on-chain
- Recent commit: "refactor(payment): settle every on-chain route on Lisk"
- Testnet: Lisk Sepolia
- Mainnet support: Configuration exists but not tested

**Capabilities:**
- ✅ Read-only RPC access
- ✅ Balance queries (native + ERC-20)
- ✅ Gas estimation
- ✅ Transaction submission via custody
- ✅ Explorer link generation

**Gaps:**
- No webhook listener for confirmations
- No mempool monitoring
- No gas price optimization
- No fallback RPC endpoint

### 5.2 Stellar Settlement
**Status:** REMOVED ❌

**Evidence:**
- No `stellar-sdk` in `package.json`
- No Stellar config in `.env.example`
- Commit 46c5235: "refactor(payment): settle every on-chain route on Lisk"
- Some UI references remain (see branding audit)

**Conclusion:**
Stellar was replaced by Lisk. UI cleanup needed.

### 5.3 Escrow Contracts
**Status:** SCAFFOLDED 🏗️

**Evidence:**
- `Escrow` model in Prisma schema
- `apps/api/src/escrow/escrow.service.js` - Lifecycle functions exist
- `apps/api/src/escrow/escrow.routes.js` - REST endpoints defined
- Contract address placeholder: `LISK_ESCROW_CONTRACT_ADDRESS`

**What Exists:**
- Create, release, refund, dispute endpoints
- Database tracking of escrow state
- Arbiter assignment logic

**What's Missing:**
- ❌ No deployed smart contract
- ❌ No on-chain interaction code
- ❌ No arbiter network
- ❌ No dispute resolution flow

**Blocker:** 🚫 Requires smart contract development and deployment

---

## 6. Onboarding

### 6.1 Browser Onboarding
**Status:** WORKING ✅

**Evidence:**
- `apps/landing/src/pages/Onboard.jsx` - UI implementation
- `apps/api/src/onboarding/onboarding.service.js` - Backend logic
- Single-use token generation
- Terms acceptance + PIN setup + optional passkey
- Test: `apps/api/test/onboardingService.test.js`

**Process:**
1. User says "yes" to getting started in WhatsApp
2. Bot sends single-use link (30min expiry)
3. User opens `/onboard?token=...` in browser
4. User checks "I agree to terms"
5. User sets 4-digit PIN
6. Optional: enroll passkey (WebAuthn)
7. User clicks "Create Wallet"
8. Backend provisions wallet via custody
9. User redirected to success page

**What Works:**
- ✅ Token-based authentication
- ✅ Expiry enforcement
- ✅ PIN hashing
- ✅ Passkey enrollment
- ✅ KYC tier assignment (Tier 1 default)

**Gaps:**
- No email/SMS verification
- No document upload for higher KYC tiers
- No risk assessment beyond default score

### 6.2 In-Chat Onboarding
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- `apps/api/src/whatsapp/assistant.service.js` - Name collection flow
- "Want to get started?" prompt after name collection
- Sends browser onboarding link on "yes"

**What Works:**
- Name collection (personalization only)
- Tone matching for greetings
- Get-started prompt

**What's Missing:**
- No in-chat KYC verification
- No document submission via WhatsApp
- No phone number verification (assumed verified by WhatsApp)

---

## 7. Compliance & KYC

### 7.1 KYC Tiers
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- `KycProfile` model in schema
- `apps/api/src/compliance/compliance.service.js` - Tier enforcement
- Admin endpoint: `GET /api/admin/kyc`
- Configurable limits per tier

**What Works:**
- Tier assignment on onboarding (Tier 1 default)
- Spend limit enforcement
- Risk score tracking
- Manual tier upgrades via admin

**What's Missing:**
- ❌ No KYC provider integration (Smile ID / Dojah scaffolded)
- ❌ No document upload
- ❌ No identity verification
- ❌ No liveness check
- ❌ No callback handling

**Blocker:** 🚫 Requires KYC provider credentials and integration

### 7.2 Transaction Limits
**Status:** WORKING ✅

**Evidence:**
- Enforced in `compliance.service.js::enforceTransactionPolicy()`
- Daily spend calculated from recent transactions
- Single transaction limits per tier
- Throws error if limit exceeded

**Calculation:**
```javascript
// Simplified from code
dailySpend = sum(user.transactions.last24h.amount)
if (dailySpend + amount > tier.dailyLimit) throw DAILY_LIMIT_EXCEEDED
if (amount > tier.singleLimit) throw SINGLE_TRANSACTION_LIMIT_EXCEEDED
```

### 7.3 Risk Scoring
**Status:** SCAFFOLDED 🏗️

**Evidence:**
- `riskScore` field on User and KycProfile
- Calculated in `compliance.service.js`
- Stored with each transaction

**Current Implementation:**
```javascript
// Placeholder algorithm
riskScore = baseRiskScore + (crossBorder ? 10 : 0)
```

**What's Missing:**
- No velocity analysis
- No behavioral heuristics
- No external data sources
- No machine learning model

---

## 8. Fiat On/Off Ramps

### 8.1 Yellow Card Integration
**Status:** SCAFFOLDED 🏗️

**Evidence:**
- Rail selector returns 'yellow-card' for routeType === 'cash_in'
- Environment variables: `YELLOW_CARD_API_URL`, `YELLOW_CARD_API_KEY`
- No client implementation found

**Blocker:** 🚫 Requires Yellow Card API credentials and integration

### 8.2 Paychant Integration
**Status:** SCAFFOLDED 🏗️

**Evidence:**
- Rail selector returns 'paychant' for routeType === 'cash_out'
- Environment variables: `PAYCHANT_API_URL`, `PAYCHANT_API_KEY`
- No client implementation found

**Blocker:** 🚫 Requires Paychant API credentials and integration

---

## 9. Voice Payments

### 9.1 Audio Transcription
**Status:** SCAFFOLDED 🏗️

**Evidence:**
- `VoiceCommand` model in schema
- `apps/api/src/voice/` directory exists
- Environment variables: `DEEPGRAM_API_KEY`, `WHISPER_API_KEY`, `OPENAI_API_KEY`
- Queue processing scaffolded

**What Exists:**
- Database model for tracking voice commands
- Configuration for Deepgram and Whisper

**What's Missing:**
- ❌ No audio download implementation
- ❌ No transcription service client
- ❌ No intent extraction from transcript
- ❌ No end-to-end test

**Blocker:** 🚫 Requires transcription provider credentials

---

## 10. Testnet Tools

### 10.1 Faucet
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/faucet/faucet.service.js` - Full implementation
- Test: `apps/api/test/faucetService.test.js`
- Pattern matching for "fund me" commands
- Hard-gated to testnet chain IDs

**Features:**
- ✅ Cooldown enforcement (24h default)
- ✅ Max drips per user (5 default)
- ✅ Configurable amount (10 USDC.e default)
- ✅ Cannot run on mainnet (chain ID check)

**Test Coverage:**
```javascript
// From faucetService.test.js
test('enforces 24h cooldown')
test('respects max drips per user')
test('tracks faucet history')
```

### 10.2 Funding Scripts
**Status:** WORKING ✅

**Evidence:**
- `apps/api/scripts/fund-user.js` - Manual user funding
- `apps/api/scripts/check-wallet-funding.js` - Wallet inspection
- `apps/api/scripts/bridge-usdc-to-lisk.js` - Testnet bridging
- Documentation: `apps/api/docs/funding-testnet.md`

---

## 11. Admin Dashboard

### 11.1 Authentication
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- `apps/api/src/middlewares/requireAdmin.js` - JWT verification
- Test: `apps/api/test/adminAuth.test.js`
- Single shared password
- HMAC-signed session tokens

**What Works:**
- ✅ Login with password
- ✅ Session token verification
- ✅ Configurable session TTL (12h default)
- ✅ Fail-fast on missing credentials

**What's Missing:**
- ❌ No multi-admin accounts
- ❌ No role-based permissions
- ❌ No admin activity audit trail
- ❌ No 2FA

### 11.2 Monitoring Views
**Status:** WORKING ✅

**Evidence:**
- `apps/api/src/controllers/admin.controller.js` - 8 endpoints
- `apps/admin/src/pages/*.jsx` - UI implementations

**Available Views:**
1. Dashboard stats (total users, wallets, transactions, volume)
2. User list (paginated)
3. Wallet list
4. Transaction history (filterable by status, rail)
5. Escrow list
6. KYC review queue
7. Audit logs
8. System health (DB, Lisk RPC, WhatsApp, features)

**Gaps:**
- No real-time updates
- Limited filtering/search
- No bulk actions
- No export functionality

---

## 12. Background Processing

### 12.1 Queue Infrastructure
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- `apps/api/src/queues/` - BullMQ initialization
- `apps/api/src/jobs/` - Job processors
- Requires Redis (`REDIS_URL` or `UPSTASH_REDIS_URL`)

**What Exists:**
- Queue setup for webhook, voice, notifications
- Job processor scaffolding

**What's Missing:**
- ❌ Job processors not actively called
- ❌ No retry configuration visible
- ❌ No dead-letter queue
- ❌ No queue monitoring dashboard

**Status Unclear:** Code exists but no evidence of active usage

---

## 13. Testing & Quality

### 13.1 Unit Tests
**Status:** PARTIALLY IMPLEMENTED ⚠️

**Evidence:**
- 14 test files in `apps/api/test/`
- Uses Node.js built-in test runner
- npm script: `npm test`

**Coverage:**
- ✅ Admin auth (JWT)
- ✅ Webhook verification
- ✅ PIN hashing
- ✅ Flow crypto
- ✅ HMAC signing (custody, paymaster)
- ✅ Phone parsing
- ✅ Faucet logic
- ✅ Gas topup
- ✅ Validators

**Gaps:**
- ❌ No integration tests
- ❌ No database tests
- ❌ No API endpoint tests
- ❌ No payment orchestrator tests
- ❌ No WhatsApp flow tests
- ❌ No conversation/AI tests

### 13.2 CI/CD
**Status:** MISSING ❌

**Evidence:**
- `.github/` directory exists but empty
- No GitHub Actions workflows
- No automated testing on PR
- No build verification

---

## 14. Documentation

### 14.1 Setup Documentation
**Status:** WORKING ✅

**Evidence:**
- `README.md` - Comprehensive (257 lines)
- Environment variables documented in `.env.example`
- Deployment guide included
- Local dev instructions clear

**Quality:**
- ✅ Prerequisites listed
- ✅ Installation steps
- ✅ Health check endpoints documented
- ✅ Security notes included
- ✅ Production readiness gaps honestly stated

### 14.2 API Documentation
**Status:** MISSING ❌

**Evidence:**
- No OpenAPI/Swagger spec
- Endpoints listed in README but no detailed docs
- No request/response examples
- No error code documentation

---

## 15. Roqqu Integration

### 15.1 Assessment
**Status:** NOT STARTED ❌

**Evidence:**
- No `roqqu` references in codebase
- Not mentioned in README or docs
- No configuration variables

**Action Required:**
Research Roqqu API at https://roqqu-api.redocly.app/ and determine if integration adds value

---

## Summary Statistics

| Category | Working | Partial | Scaffolded | Missing | Blocked |
|----------|---------|---------|------------|---------|---------|
| WhatsApp | 3 | 0 | 0 | 0 | 0 |
| AI/Conversation | 0 | 2 | 0 | 1 | 0 |
| Wallet/Account | 2 | 2 | 0 | 0 | 0 |
| Payments | 4 | 1 | 0 | 0 | 0 |
| Blockchain | 1 | 0 | 1 | 0 | 0 |
| Onboarding | 1 | 1 | 0 | 0 | 0 |
| Compliance | 1 | 2 | 1 | 0 | 0 |
| Ramps | 0 | 0 | 2 | 0 | 2 |
| Voice | 0 | 0 | 1 | 0 | 1 |
| Admin | 1 | 1 | 0 | 0 | 0 |
| Testing | 0 | 1 | 0 | 2 | 0 |
| **Total** | **13** | **10** | **5** | **3** | **3** |

**Key Insight:** Core payment infrastructure is substantially complete. Primary gaps:
1. **Conversational AI** (the product differentiator)
2. **KYC provider integration** (required for higher tiers)
3. **Fiat ramp integration** (required for cash in/out)
4. **Smart contract deployment** (required for escrow)

---

## Priority Order for Implementation

### P0 (Critical - Product Differentiator)
1. Implement real conversational AI chatbot
2. Create AI tool/action registry
3. Build conversation context management

### P1 (High - Core Functionality)
4. Add transaction confirmation tracking
5. Implement reconciliation for stuck transactions
6. Roqqu integration assessment

### P2 (Medium - Feature Completeness)
7. KYC provider integration
8. Fiat ramp provider integration
9. Voice payment transcription
10. CI/CD setup

### P3 (Low - Nice to Have)
11. Escrow smart contracts
12. Admin RBAC
13. API documentation
14. Real-time monitoring

---

**Next:** See `docs/architecture/target-architecture.md` for proposed improvements.
