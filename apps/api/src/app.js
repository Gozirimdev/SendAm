const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const webhookRoutes = require('./routes/webhook.routes');
const walletRoutes = require('./routes/wallet.routes');
const onboardingRoutes = require('./routes/onboarding.routes');
const paymentConfirmationRoutes = require('./routes/paymentConfirmation.routes');
const adminRoutes = require('./routes/admin.routes');
const escrowRoutes = require('./escrow/escrow.routes');
const complianceRoutes = require('./compliance/compliance.routes');
const pricingRoutes = require('./pricing/pricing.routes');

const errorHandler = require('./middlewares/errorHandler');
const notFound = require('./middlewares/notFound');
const PostgresRateStore = require('./middlewares/postgresRateStore');
const config = require('./config/env');
const logger = require('./utils/logger');
const prisma = require('./common/prisma');
const liskAdapter = require('./chain/lisk.reader');
const whatsappService = require('./services/whatsapp.service');
const flowCrypto = require('./whatsapp/flow.crypto');
const featureReadiness = require('./common/featureReadiness');

const app = express();

// Middlewares
app.use(helmet());

// CORS: in production only the configured origins may call the API. Outside
// production we fall back to open CORS for convenience, but warn if no
// allowlist is set so it isn't forgotten before launch.
if (config.corsOrigins.length > 0) {
  app.use(cors({ origin: config.corsOrigins }));
} else {
  if (config.isProduction) {
    logger.error('CORS_ORIGINS is not set in production — refusing all cross-origin requests.');
  } else {
    logger.warn('CORS_ORIGINS is not set; allowing all origins (development only).');
  }
  app.use(cors({ origin: config.isProduction ? false : true }));
}

// Access logs: the verbose, colorized 'dev' format is great locally but unfit
// for production log aggregation. Use the standard Apache 'combined' format in
// production so hosted log drains get parseable, complete request lines.
app.use(morgan(config.isProduction ? 'combined' : 'dev'));

// Capture the raw request body so the WhatsApp webhook can verify the
// X-Hub-Signature-256 HMAC against exactly what Meta signed.
app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting (REST). PostgreSQL-backed store so the per-IP window is shared
// across instances. The WhatsApp webhook is throttled separately, per sender,
// in its controller — Meta proxies all events through a few IPs, so an IP
// limiter there would throttle every user together.
const limiter = rateLimit({
  windowMs: config.rateLimit.apiWindowMs,
  max: config.rateLimit.apiMax,
  standardHeaders: true,
  legacyHeaders: false,
  store: new PostgresRateStore(),
});
app.use('/api/', limiter);

// Health check for uptime monitors and platform probes. Not rate-limited and
// requires no auth; reports 503 if the database link is down.
app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ status: 'ok', db: 'connected', uptime: process.uptime() });
  } catch (error) {
    res.status(503).json({ status: 'degraded', db: 'disconnected', uptime: process.uptime() });
  }
});

// Lisk RPC health, for diagnosing balance-lookup failures without shell access
// to the deploy host. Reports which step of the balance path fails — missing
// envs vs. an unreachable/timing-out RPC vs. a bad contract address — so an
// operator locked out of the backend can tell them apart over HTTP. No secrets
// are returned. 200 when the full path works, 503 otherwise.
app.get('/health/lisk', async (req, res) => {
  const result = await liskAdapter.checkHealth();
  res.status(result.ok ? 200 : 503).json(result);
});

// Which user-facing features are actually configured, and the exact env var to
// set for each one that isn't. These all degrade quietly by design, so without
// this the first signal that something is switched off is a user being told a
// feature is unavailable. No secrets are returned — only whether values are
// present, and public addresses. 200 always: an unconfigured optional feature
// is not an unhealthy service.
app.get('/health/features', (req, res) => {
  res.status(200).json(featureReadiness.readiness());
});

// WhatsApp credential health. An unset or expired WHATSAPP_TOKEN makes every
// outbound reply vanish silently — the send path swallows API errors so a
// webhook is never failed — which is indistinguishable from the bot ignoring
// the user. This tells the two apart without shell access. Also reports whether
// the encrypted PIN Flow is configured, since without it PINs fall back to
// being typed into the chat thread. No secrets are returned.
app.get('/health/whatsapp', async (req, res) => {
  const result = await whatsappService.checkHealth();
  res.status(result.ok ? 200 : 503).json({
    ...result,
    pinFlow: flowCrypto.configured() ? 'configured' : 'not configured (PINs fall back to chat messages)',
  });
});

// Routes
app.use('/webhook', webhookRoutes);

// The REST wallet API is unauthenticated (phone number in the body is the only
// "identity"), so it's gated off in production by default. WhatsApp is the real
// surface; see config.features.walletRestApi.
if (config.features.walletRestApi) {
  if (config.isProduction) {
    logger.warn('ENABLE_WALLET_REST_API=true in production — the unauthenticated /api/wallet routes are exposed.');
  }
  app.use('/api/wallet', walletRoutes);
} else {
  logger.info('REST wallet API (/api/wallet) is disabled. Set ENABLE_WALLET_REST_API=true to enable.');
}

// Unlike /api/wallet, this is safe to expose unconditionally: identity here
// is an unguessable, single-use, expiring token minted server-side (see
// assistant.service.js::sendRegistrationLink), not a bare phone number.
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/payment-confirmation', paymentConfirmationRoutes);

app.use('/api/admin', adminRoutes);
app.use('/api/escrow', escrowRoutes);
app.use('/api/compliance', complianceRoutes);
app.use('/api/pricing', pricingRoutes);

// Error Handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;
