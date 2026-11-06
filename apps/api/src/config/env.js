require('dotenv').config();

const env = process.env.NODE_ENV || 'development';

module.exports = {
  port: process.env.PORT || 3002,
  email: {
    apiKey: process.env.RESEND_API_KEY || '',
    from: process.env.EMAIL_FROM || '',
  },
  env,
  isProduction: env === 'production',
  databaseUrl: process.env.DATABASE_URL,
  // Comma-separated list of origins allowed to call the REST API. Empty means
  // "no allowlist configured" — see app.js for the dev/prod behaviour.
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  admin: {
    password: process.env.ADMIN_PASSWORD,
    jwtSecret: process.env.JWT_SECRET,
    sessionTtlHours: Number(process.env.ADMIN_SESSION_TTL_HOURS || 12),
  },
  whatsapp: {
    token: process.env.WHATSAPP_TOKEN,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN,
    // Meta App Secret, used to verify the X-Hub-Signature-256 header on
    // inbound webhook POSTs so forged events can't drive money movement.
    appSecret: process.env.WHATSAPP_APP_SECRET,
    // Published WhatsApp Flow that collects the payment PIN in an encrypted
    // native form instead of a chat message. See docs/whatsapp-pin-flow.md.
    pinFlowId: process.env.WHATSAPP_PIN_FLOW_ID,
    // RSA private key whose public half is uploaded to Meta. Accepts either a
    // real multi-line PEM or the \n-escaped single-line form that most hosting
    // dashboards force on you.
    flowPrivateKey: (process.env.WHATSAPP_FLOW_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    flowPrivateKeyPassphrase: process.env.WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE,
    // Fallback that accepts a PIN typed directly into the chat thread, where
    // it is stored permanently in both parties' message history. Automatically
    // bypassed whenever the Flow above is configured; set to 'false' to refuse
    // in-chat PINs outright even when no Flow exists (sends then can't be
    // confirmed at all, which is the safe failure).
    allowInChatPin: process.env.ALLOW_IN_CHAT_PIN !== 'false',
  },
  // Per-user transfer guardrails. Amounts are in USDC. Defaults are sane for a
  // testnet MVP; tighten via env before handling real value.
  limits: {
    maxSendAmount: Number(process.env.MAX_SEND_AMOUNT || 1000),
    dailySendAmount: Number(process.env.DAILY_SEND_LIMIT || 5000),
    dailySendCount: Number(process.env.MAX_SENDS_PER_DAY || 50),
  },
  // Request rate limiting. The store is PostgreSQL-backed so counters are shared
  // across instances. `api*` caps REST traffic per IP; `bot*` caps inbound
  // WhatsApp messages per sender.
  rateLimit: {
    apiWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MIN || 15) * 60 * 1000,
    apiMax: Number(process.env.RATE_LIMIT_MAX || 100),
    botWindowMs: Number(process.env.BOT_RATE_WINDOW_SEC || 60) * 1000,
    botMax: Number(process.env.BOT_RATE_MAX || 20),
  },
  redis: {
    url: process.env.REDIS_URL || process.env.UPSTASH_REDIS_URL,
  },
  storage: {
    r2Endpoint: process.env.CLOUDFLARE_R2_ENDPOINT,
    r2Bucket: process.env.CLOUDFLARE_R2_BUCKET,
    r2AccessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID,
    r2SecretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
  },
  // sendam-ai: already-deployed HTTP service that turns free-form chat text
  // into a structured, closed-world intent (POST /decode). Requests are
  // HMAC-SHA256 signed over the raw JSON body; SENDAM_AI_SIGNING_SECRET must
  // be the exact same value as SERVICE_SIGNING_SECRET on the sendam-ai side.
  landing: {
    // apps/landing's deployed origin — used to build the /onboard link sent
    // over WhatsApp once a user says yes to getting started. Matches the
    // homepage field in the root package.json.
    baseUrl: process.env.LANDING_BASE_URL || 'https://send-am-web.vercel.app',
  },
  // Passkey (WebAuthn) enrollment during onboarding. rpID must be the exact
  // domain (no scheme/port) and origin must be the exact scheme+domain+port
  // apps/landing is actually served from — a mismatch hard-fails every
  // ceremony, browser-side, with no server-side workaround. Defaults assume
  // apps/landing's own deployed origin; override for local dev (rpID=localhost).
  webauthn: {
    rpName: 'SendAm',
    rpId: process.env.WEBAUTHN_RP_ID || 'send-am-web.vercel.app',
    origin: process.env.WEBAUTHN_ORIGIN || process.env.LANDING_BASE_URL || 'https://send-am-web.vercel.app',
  },
  sendamAi: {
    baseUrl: process.env.SENDAM_AI_BASE_URL || 'https://intent-decoder.onrender.com',
    signingSecret: process.env.SENDAM_AI_SIGNING_SECRET,
    // Overridable so tests can use a short fuse instead of waiting out a
    // real cold-start-sized timeout. See sendamAi.client.js for the default.
    timeoutMs: Number(process.env.SENDAM_AI_TIMEOUT_MS) || 30000,
  },
  // Conversational response provider, separate from the intent decoder above.
  ai: {
    provider: process.env.AI_PROVIDER || 'bedrock',
    model: process.env.AI_MODEL || 'claude-sonnet-4-0',
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    bedrockBearerToken: process.env.AWS_BEARER_TOKEN_BEDROCK,
    bedrockRegion: process.env.AWS_REGION || 'us-east-1',
    bedrockModelId: process.env.BEDROCK_MODEL_ID || 'us.amazon.nova-lite-v1:0',
    openAiApiKey: process.env.OPENAI_API_KEY,
    maxTokens: Number(process.env.AI_MAX_TOKENS) || 2048,
    conversationTtlSec: Number(process.env.AI_CONVERSATION_TTL_SEC) || 1800,
    maxContextMessages: Number(process.env.AI_MAX_CONTEXT_MESSAGES) || 20,
  },
  roqqu: {
    apiKey: process.env.ROQQU_API_KEY,
    // Test mode is the safe default. Set ROQQU_MODE=live only with the live key.
    mode: String(process.env.ROQQU_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test',
  },
  demoWallet: {
    // When configured, WhatsApp wallet onboarding uses the isolated fake-wallet
    // service instead of calling Roqqu. Leave unset for the normal provider path.
    baseUrl: String(process.env.SENDAM_DEMO_WALLET_API_URL || '').replace(/\/$/, ''),
  },
  lisk: {
    chainId: process.env.LISK_CHAIN_ID || 'lisk',
    rpcUrl: process.env.LISK_RPC_URL,
    escrowContractAddress: process.env.LISK_ESCROW_CONTRACT_ADDRESS,
    usdcContractAddress: process.env.LISK_USDC_CONTRACT_ADDRESS,
    explorerBaseUrl: process.env.LISK_EXPLORER_BASE_URL,
    // The chain's native (gas) currency. Lisk is an OP Stack L2, so this is
    // ETH — LSK itself lives on the chain as an ordinary ERC-20. Overridable
    // only so a fork with a custom gas token doesn't need a code change.
    nativeSymbol: process.env.LISK_NATIVE_SYMBOL || 'ETH',
    // A funded platform wallet that pays gas top-ups into user wallets.
    // Provision one by asking sendam-custody
    // for the reserved "system:lisk-gas-wallet" ref, then funding the address
    // it returns. Enough on its own — sendam-paymaster is optional (see
    // payment/gasTopup.js).
    gasWalletAddress: process.env.LISK_GAS_WALLET_ADDRESS,
    // Local gas policy, used when sendam-paymaster isn't configured. A USDC
    // transfer here costs roughly 0.0000001 ETH, so the defaults are ~500
    // transfers as the floor and ~2000 as the refill target — small enough
    // that a single faucet claim funds the treasury for a long time.
    gasMinBalance: process.env.LISK_GAS_MIN_BALANCE || '0.00005',
    gasTopUpTo: process.env.LISK_GAS_TOPUP_TO || '0.0002',
    // Treasury the in-chat testnet faucet drips USDC.e from. Defaults to the
    // gas wallet, so one funded system wallet covers both jobs.
    faucetWalletAddress: process.env.LISK_FAUCET_WALLET_ADDRESS,
  },
  // sendam-custody: private HTTP microservice that generates and holds every
  // wallet signing key, and is the only process that signs a transfer. Same
  // x-sendam-signature HMAC contract as sendam-ai.
  //
  // Not optional in any deployment that moves money: without it wallets cannot
  // be created and transfers cannot be signed. There is deliberately no local
  // fallback — a fallback would mean a key in this process, which is the exact
  // thing this boundary exists to prevent.
  custody: {
    baseUrl: process.env.CUSTODY_BASE_URL,
    signingSecret: process.env.CUSTODY_SIGNING_SECRET,
    timeoutMs: Number(process.env.CUSTODY_TIMEOUT_MS) || 20000,
  },
  // sendam-paymaster: private HTTP microservice that plans (never submits)
  // gas/fee sponsorship. Same x-sendam-signature HMAC contract as sendam-ai.
  paymaster: {
    baseUrl: process.env.PAYMASTER_BASE_URL,
    signingSecret: process.env.PAYMASTER_SIGNING_SECRET,
    timeoutMs: Number(process.env.PAYMASTER_TIMEOUT_MS) || 15000,
  },
  // sendam-settlement: private HTTP microservice — internal double-entry
  // ledger, fee quoting, and treasury bookkeeping. Same x-sendam-signature
  // HMAC contract as sendam-ai/sendam-paymaster.
  settlement: {
    baseUrl: process.env.SETTLEMENT_BASE_URL,
    signingSecret: process.env.SETTLEMENT_SIGNING_SECRET,
    timeoutMs: Number(process.env.SETTLEMENT_TIMEOUT_MS) || 15000,
    // The ledger account fee revenue from executed on-chain sends is
    // recorded against, purely for internal reconciliation — not a real user.
    treasuryUserId: process.env.SETTLEMENT_TREASURY_USER_ID || 'treasury',
  },
  // In-chat testnet funding ("fund me"). Users cannot fund their own wallets:
  // the keys live in sendam-custody and are never handed out, so the usual
  // faucet-then-bridge errand isn't open to them. This closes that gap.
  //
  // Hard-gated to testnet chain ids in faucet/faucet.service.js regardless of
  // this flag — on mainnet it would be an open drain on real funds for anyone
  // able to send a WhatsApp message.
  faucet: {
    enabled: process.env.TESTNET_FAUCET_ENABLED !== 'false',
    amount: process.env.TESTNET_FAUCET_AMOUNT || '10',
    cooldownHours: Number(process.env.TESTNET_FAUCET_COOLDOWN_HOURS || 24),
    maxPerUser: Number(process.env.TESTNET_FAUCET_MAX_PER_USER || 5),
  },
  pricing: {
    coinGeckoBaseUrl: process.env.COINGECKO_BASE_URL || 'https://api.coingecko.com/api/v3',
    coinGeckoApiKey: process.env.COINGECKO_API_KEY,
    exchangeRateApiKey: process.env.EXCHANGERATE_API_KEY,
    // Fixed USD->NGN rate used to display naira values until a live FX/price
    // feed is wired up (see pricing.service.js::getUsdToNairaRate). Overridable
    // so the peg can be bumped without a deploy.
    usdNgnFixedRate: Number(process.env.USD_NGN_FIXED_RATE) || 1390,
  },
  ramps: {
    yellowCard: {
      apiUrl: process.env.YELLOW_CARD_API_URL,
      apiKey: process.env.YELLOW_CARD_API_KEY,
    },
    paychant: {
      apiUrl: process.env.PAYCHANT_API_URL,
      apiKey: process.env.PAYCHANT_API_KEY,
    },
  },
  compliance: {
    provider: process.env.KYC_PROVIDER || 'smileid',
    smileId: {
      partnerId: process.env.SMILE_ID_PARTNER_ID,
      apiKey: process.env.SMILE_ID_API_KEY,
    },
    dojah: {
      appId: process.env.DOJAH_APP_ID,
      secretKey: process.env.DOJAH_SECRET_KEY,
    },
    pinPepper: process.env.PIN_PEPPER,
    // Wrong-PIN attempts allowed against a single pending payment before it is
    // cancelled outright.
    maxPinAttempts: Number(process.env.MAX_PIN_ATTEMPTS || 3),
    // KYC tier granted when a user completes browser onboarding (terms + PIN).
    // Tier 0 carries {daily: 0, single: 0} limits, so leaving a user there
    // blocks every payment they ever attempt — which is what the send flow did
    // before. Set to 0 to require a real KYC provider decision before any
    // payment is allowed; the MVP default of 1 treats "accepted terms and set
    // a PIN" as sufficient for tier-1 limits.
    onboardingKycTier: Number(process.env.ONBOARDING_KYC_TIER ?? 1),
  },
  voice: {
    provider: process.env.VOICE_PROVIDER || 'deepgram',
    deepgramApiKey: process.env.DEEPGRAM_API_KEY,
    whisperApiKey: process.env.WHISPER_API_KEY || process.env.OPENAI_API_KEY,
  },
  features: {
    // The unauthenticated REST wallet API (/api/wallet/*) treats the phone
    // number in the request body as identity, so anyone can read another
    // user's balance or move their funds. Same story for the compliance
    // endpoints that set state from a bare phone number with no ownership
    // check (POST /api/compliance/pin, POST /api/compliance/kyc/start) — see
    // middlewares/requireRestApiEnabled. The real product surface is
    // WhatsApp (signature-verified), so all of these are OFF in production
    // unless explicitly enabled, and ON elsewhere for local testing.
    walletRestApi: process.env.ENABLE_WALLET_REST_API
      ? process.env.ENABLE_WALLET_REST_API === 'true'
      : env !== 'production',
  },
};
