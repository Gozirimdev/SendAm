const config = require('../config/env');
const flowCrypto = require('../whatsapp/flow.crypto');
const whatsappService = require('../services/whatsapp.service');

const aiReadiness = () => {
  const provider = config.ai.provider;
  const configured = provider === 'bedrock'
    ? Boolean(config.ai.bedrockBearerToken)
    : provider === 'anthropic'
      ? Boolean(config.ai.anthropicApiKey)
      : false;

  return configured
    ? { ready: true, provider }
    : {
        ready: false,
        provider,
        reason: provider === 'bedrock'
          ? 'AWS_BEARER_TOKEN_BEDROCK is not set.'
          : provider === 'anthropic'
            ? 'ANTHROPIC_API_KEY is not set.'
            : `Unsupported AI_PROVIDER: ${provider}.`,
      };
};

// One place that answers "is this feature actually going to work, and if not
// why", for every feature whose absence is otherwise silent.
//
// Each of these degrades quietly by design — a missing env var doesn't crash
// the API, it just makes one thing stop happening. That is the right runtime
// behaviour and the wrong operational one: the first signal was a user being
// told the feature wasn't available, with the reason visible only to whoever
// was reading logs at that moment. This surfaces the reason at boot and over
// HTTP instead.
//
// Reasons are written for an operator and name the exact env var to set.

const readiness = () => ({
  whatsapp: whatsappService.configured()
    ? { ready: true }
    : {
        ready: false,
        reason: 'WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID are not set — every outbound reply is dropped silently.',
      },

  conversationalAi: aiReadiness(),

  privyWallets: config.privy.appId && config.privy.appSecret
    ? { ready: true }
    : { ready: false, reason: 'PRIVY_APP_ID and PRIVY_APP_SECRET are not set.' },

  demoWallet: config.demoWallet.baseUrl
    ? { ready: true, mode: 'simulated', service: config.demoWallet.baseUrl }
    : { ready: false, reason: 'SENDAM_DEMO_WALLET_API_URL is not set — the WhatsApp pitch wallet simulator is disabled.' },

  securePinEntry: flowCrypto.configured()
    ? { ready: true }
    : {
        ready: false,
        reason:
          'WHATSAPP_PIN_FLOW_ID / WHATSAPP_FLOW_PRIVATE_KEY are not set — PINs fall back to being typed into the chat thread, where they persist in message history. See docs/whatsapp-pin-flow.md',
      },
});

// Logged once at boot. Anything not ready is a warning, not an error: these are
// all legitimately optional, and a deployment that has deliberately turned one
// off shouldn't look broken.
const logReadiness = (logger) => {
  const state = readiness();
  const notReady = Object.entries(state).filter(([, v]) => !v.ready);

  if (notReady.length === 0) {
    logger.info('Feature readiness: all features configured.');
    return;
  }

  logger.warn(`Feature readiness: ${notReady.length} of ${Object.keys(state).length} not configured —`);
  for (const [name, { reason }] of notReady) {
    logger.warn(`  [${name}] ${reason}`);
  }
  logger.warn('  Full status at GET /health/features');
};

module.exports = { readiness, logReadiness };
