const crypto = require('crypto');
const walletService = require('../account/account.service');
const { sendTextMessage, sendListMessage, sendReplyButtons, sendUrlButton } = require('../services/whatsapp.service');
const prisma = require('../common/prisma');
const logger = require('../utils/logger');
const sendamAi = require('../sendamAi/sendamAi.client');
const config = require('../config/env');
const { isValidName } = require('../utils/validators');
const custody = require('../custody/custody.client');
const roqqu = require('../roqqu/roqqu.client');
const demoWallet = require('../demo/demo-wallet.client');
const { hasCompletedKyc } = require('./kycAccess.service');

const PENDING_FLOW_TTL_MS = 15 * 60 * 1000;
const COLLECT_NAME_FLOW = 'collect_name';
const ROQQU_CUSTOMER_FLOW = 'roqqu_wallet_customer';
const GET_STARTED_TTL_MS = 15 * 60 * 1000;
const REGISTRATION_TOKEN_TTL_MS = 30 * 60 * 1000;
const WALLET_CREATE_BUTTON = 'sendam_create_wallet';
const FUND_ACCOUNT_BUTTON = 'sendam_fund_account';
const NAME_PITCH = "Hey! I'm SendAm - send and receive crypto right here on WhatsApp, no exchange or app needed. What should I call you?";

const resolveUser = async (phoneNumber, whatsappName) => {
  let user = await prisma.user.findUnique({ where: { phoneNumber } });
  if (!user) {
    user = await prisma.user.create({ data: { phoneNumber, whatsappName } });
  } else if (whatsappName && user.whatsappName !== whatsappName) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { whatsappName },
    });
  }
  return user;
};

// Starts the sendam-ai "collect_name" flow, then stores the token the same
// way requestConfirmation() stores pendingSend: on the User row, resumed on
// the next incoming message via handlePendingFlow. This only ever collects a
// name for personalization — it does not register the user or create a
// wallet (see sendRegistrationLink for that, gated behind an explicit yes).
const startNameCollection = async ({ phoneNumber, user }) => {
  const { token } = await sendamAi.flowStart(
    COLLECT_NAME_FLOW,
    {},
    [{ slot: 'name', type: 'FREE_TEXT', description: 'what the user wants to be called, so replies can address them by name' }]
  );
  await prisma.user.update({
    where: { id: user.id },
    data: { pendingFlow: { flow: COLLECT_NAME_FLOW, token, expiresAt: Date.now() + PENDING_FLOW_TTL_MS } },
  });
  await sendTextMessage(phoneNumber, NAME_PITCH);
};

// Mints a single-use, expiring link to collect terms acceptance, a payment
// PIN, and an optional passkey after a wallet address has been selected.
const createRegistrationLink = async ({ user }) => {
  const token = crypto.randomBytes(24).toString('hex');
  await prisma.user.update({
    where: { id: user.id },
    data: { registrationToken: token, registrationTokenExpiresAt: new Date(Date.now() + REGISTRATION_TOKEN_TTL_MS) },
  });
  const url = `${config.landing.baseUrl.replace(/\/$/, '')}/onboard?token=${token}`;
  return url;
};

const sendKycLink = async ({ phoneNumber, user }) => {
  const url = await createRegistrationLink({ user });
  await sendUrlButton(phoneNumber, {
    bodyText: 'Open SendAm secure onboarding to complete your verification and set your payment PIN.',
    buttonText: 'Complete KYC',
    url,
  });
};

const sendRegistrationLink = async ({ phoneNumber, user }) => {
  const url = await createRegistrationLink({ user });
  await sendTextMessage(
    phoneNumber,
    `Great! Finish setting up your wallet here (takes under a minute): ${url}\nThis link expires in 30 minutes.`
  );
  return url;
};

const sendFirstWelcome = async ({ phoneNumber, user }) => {
  const name = user.preferredName || user.whatsappName;
  const bodyText = config.demoWallet.baseUrl
    ? `Hi${name ? ` ${name}` : ''}! 👋 Welcome to SendAm. Tap below to create a simulated wallet and explore the experience. This wallet cannot receive real crypto.`
    : `Hi${name ? ` ${name}` : ''}! 👋 Welcome to SendAm. Send and receive money right here on WhatsApp. Tap below to create your wallet and get started.`;
  await sendReplyButtons(phoneNumber, {
    bodyText,
    buttons: [{ id: WALLET_CREATE_BUTTON, title: 'Create wallet' }],
  });
  // Mark the welcome only after WhatsApp accepted the send. Keep any active
  // flow data intact; this marker has no token and will not consume a reply.
  const pendingFlow = user.pendingFlow && typeof user.pendingFlow === 'object' && !Array.isArray(user.pendingFlow)
    ? user.pendingFlow
    : {};
  await prisma.user.update({
    where: { id: user.id },
    data: { pendingFlow: { ...pendingFlow, welcomeSentAt: Date.now() } },
  });
};

const sendWalletAssetPicker = async (phoneNumber) => {
  const rows = [];
  if (custody.configured()) {
    rows.push({ id: 'sendam_asset_usdc_ethereum', title: 'USDC · Ethereum', description: 'SendAm wallet address on Ethereum' });
  }
  if (config.demoWallet.baseUrl) {
    const demoWalletCount = await prisma.wallet.count({ where: { provider: 'demo' } });
    if (demoWalletCount >= 100) {
      await sendTextMessage(phoneNumber, 'The SendAm wallet preview has reached its 100-wallet limit, so I can’t create another demo wallet right now.');
      return;
    }
    try {
      const networks = await demoWallet.getAvailableWalletNetworks();
      for (const network of networks) {
        rows.push({
          id: `sendam_ras_${network.network}`,
          title: network.label,
          description: 'Simulated SendAm wallet',
        });
      }
    } catch (error) {
      logger.warn(`Could not load demo wallet networks: ${error.message}`);
      const full = /wallet preview has reached its \d+-wallet limit/i.test(error.message);
      await sendTextMessage(
        phoneNumber,
        full
          ? 'The SendAm wallet preview has reached its 100-wallet limit, so I can’t create another demo wallet right now.'
          : 'The SendAm wallet preview is temporarily unavailable, so I can’t offer wallet options right now. Please try again shortly.',
      );
      return;
    }
  } else if (config.roqqu.apiKey) {
    try {
      const networks = await roqqu.getAvailableWalletNetworks();
      for (const network of networks) {
        rows.push({
          id: `sendam_ras_${network.network}`,
          title: network.label,
          description: 'Wallet address provided through Roqqu API Services',
        });
      }
    } catch (error) {
      logger.warn(`Could not load Roqqu wallet networks: ${error.message}`);
      // Keep onboarding interactive during a temporary network-list outage.
      // The selected network is still validated by Roqqu when we generate it.
      for (const network of roqqu.getSupportedWalletNetworks()) {
        rows.push({
          id: `sendam_ras_${network.network}`,
          title: network.label,
          description: 'Check availability when creating this wallet',
        });
      }
    }
  }
  if (rows.length === 0) {
    await sendTextMessage(phoneNumber, 'Wallet creation is being set up. Please try again later.');
    return;
  }
  return sendListMessage(phoneNumber, {
    bodyText: 'Choose the asset and network address you want to create. Only send the selected asset on its matching network.',
    buttonText: 'Choose asset',
    sections: [{ title: 'Wallet options', rows }],
  });
};

const sendWalletCreatedMessage = async ({ phoneNumber, user, selection, wallet }) => {
  if (wallet.provider === 'demo') {
    const onboardingUrl = await createRegistrationLink({ user });
    await sendUrlButton(phoneNumber, {
      bodyText: `Your ${selection.label} SendAm wallet address is ready:\n${wallet.address || wallet.publicKey}\n\nThis is a simulated address and cannot receive real crypto. Continue to SendAm verification and setup when you're ready.`,
      buttonText: 'Complete KYC',
      url: onboardingUrl,
    });
    return;
  }
  const pinSetupUrl = await createRegistrationLink({ user });
  await sendTextMessage(
    phoneNumber,
    `Congratulations${user.preferredName ? `, ${user.preferredName}` : ''}! Your ${selection.label} wallet address is ready:\n${wallet.address || wallet.publicKey}\n\nNext, set your 4–6 digit payment PIN securely here: ${pinSetupUrl}\nDeposits and transfers are not enabled in SendAm for this network yet, so please do not send funds to this address.`
  );
};

const handleFundAccountButton = async ({ phoneNumber, user, interactionId, text }) => {
  const command = String(text || '').trim().toLowerCase();
  const requestedByText = ['fund account', 'fund my account'].includes(command);
  if (interactionId !== FUND_ACCOUNT_BUTTON && !requestedByText) return false;
  const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
  if (!wallet) {
    await sendTextMessage(phoneNumber, 'Create your SendAm wallet first, then you can check funding options.');
    return true;
  }
  if (!await hasCompletedKyc(user)) {
    await sendKycLink({ phoneNumber, user });
    return true;
  }
  if (wallet.provider === 'demo') {
    try {
      await demoWallet.ensureWalletRegistered({ wallet, userId: user.id });
      const balance = await demoWallet.fundWallet({ address: wallet.address });
      if (balance.fundedNow) {
        await sendTextMessage(phoneNumber,
          `Your $100-equivalent simulated test funding is complete. Current balance: ${balance.balance} ${balance.token} (about $${Number(balance.usdValue).toFixed(2)}). Your wallet address is ${wallet.address}. This is simulated value and cannot receive real crypto.`);
      } else {
        await sendTextMessage(phoneNumber,
          `Your one-time simulated test funding was already claimed. Current balance: ${balance.balance} ${balance.token} (about $${Number(balance.usdValue).toFixed(2)}). Your SendAm wallet address is ${wallet.address}. Share it only for transfers from another SendAm preview wallet on the same network; it cannot receive real crypto.`);
      }
    } catch (error) {
      logger.warn(`Could not load demo funding balance for ${phoneNumber}: ${error.message}`);
      await sendTextMessage(phoneNumber, `I could not verify simulated funding right now, so no funds were added. Your SendAm wallet address is ${wallet.address}. This simulated address cannot receive real crypto. Please try Fund account again shortly.`);
    }
    return true;
  }
  await sendTextMessage(
    phoneNumber,
    'Funding is not enabled for this wallet network yet. Please do not send funds to this address.'
  );
  return true;
};

const createRoqquWallet = async ({ phoneNumber, user, network, customer }) => {
  let selection;
  let wallet;
  const provider = config.demoWallet.baseUrl ? 'demo' : 'roqqu';
  try {
    selection = roqqu.getSupportedWalletNetworks().find((item) => item.network === network);
    if (!selection) throw new Error(`That ${provider} network is not currently enabled for wallet generation.`);
    wallet = await walletService.createOrGetWallet({
      user,
      provider,
      roqquNetwork: selection.network,
      roqquCustomer: customer,
      demoNetwork: selection.network,
      demoCustomer: customer,
      asset: selection.asset,
    });
  } catch (error) {
    logger.warn(`${provider} wallet creation failed for ${phoneNumber}: ${error.message}`);
    const message = provider === 'demo' && /100-wallet limit|supports 100 wallets/i.test(error.message)
      ? 'The SendAm wallet preview has reached its 100-wallet limit, so I could not create another demo wallet.'
      : `I could not create that ${provider === 'demo' ? 'demo' : 'Roqqu'} wallet right now. Please try again shortly. Your wallet has not been created.`;
    await sendTextMessage(phoneNumber, message);
    return;
  }
  await sendWalletCreatedMessage({ phoneNumber, user, selection, wallet });
};

const createSelectedWallet = async ({ phoneNumber, user, interactionId }) => {
  if (typeof interactionId === 'string' && interactionId.startsWith('sendam_ras_')) {
    const network = interactionId.slice('sendam_ras_'.length);
    const selection = roqqu.getSupportedWalletNetworks().find((item) => item.network === network);
    if (!selection) {
      await sendTextMessage(phoneNumber, 'That Roqqu network is not currently available. Please open the wallet options again.');
      return true;
    }
    if (user.walletId || await prisma.wallet.findUnique({ where: { userId: user.id } })) {
      await sendTextMessage(phoneNumber, 'You already have a SendAm wallet. Say “receive” to get its address.');
      return true;
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { pendingFlow: { flow: ROQQU_CUSTOMER_FLOW, network, expiresAt: Date.now() + PENDING_FLOW_TTL_MS } },
    });
    await sendTextMessage(
      phoneNumber,
      `To create your ${selection.label} wallet with Roqqu, send your details in this format:\nemail@example.com | First name | Last name\n\nReply CANCEL to stop.`
    );
    return true;
  }

  const selection = interactionId === 'sendam_asset_usdc_ethereum'
    ? { provider: 'custody', chain: 'ethereum', asset: 'USDC', label: 'USDC on Ethereum' }
    : null;
  if (!selection) return false;

  if (user.walletId || await prisma.wallet.findUnique({ where: { userId: user.id } })) {
    await sendTextMessage(phoneNumber, 'You already have a SendAm wallet. Say “receive” to get its address.');
    return true;
  }

  let wallet;
  try {
    wallet = await walletService.createOrGetWallet({ user, ...selection });
  } catch (error) {
    logger.warn(`Wallet creation failed for ${phoneNumber} (${selection.label}): ${error.message}`);
    await sendTextMessage(phoneNumber, 'I could not create that wallet right now. Please try again shortly. Your wallet has not been created.');
    return true;
  }

  await sendWalletCreatedMessage({ phoneNumber, user, selection, wallet });
  return true;
};

const completeNameCollection = async ({ phoneNumber, user, name }) => {
  if (!name) {
    await sendTextMessage(phoneNumber, "No worries — you can tell me your name anytime by saying hi.");
    return;
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { preferredName: name, awaitingGetStartedUntil: new Date(Date.now() + GET_STARTED_TTL_MS) },
  });
  await sendTextMessage(
    phoneNumber,
    `Nice to meet you, ${name}! Want me to set up your SendAm wallet now, so you can send and receive money right here on WhatsApp? (yes/no)`
  );
};

// Mirrors handlePendingPin's shape: resumes a flow started by
// startNameCollection (or any future flow) against the next message that
// comes in, short-circuiting normal /decode routing while one is in flight.
const handlePendingFlow = async ({ phoneNumber, user, text }) => {
  const pending = user.pendingFlow;
  if (!pending?.token) return false;

  if (Date.now() > pending.expiresAt) {
    await prisma.user.update({ where: { id: user.id }, data: { pendingFlow: null } });
    await sendTextMessage(phoneNumber, "That took a bit long and expired — say hi again and we'll pick up where we left off.");
    return true;
  }

  let result;
  try {
    result = await sendamAi.decodeFollowUp(text, pending.token);
  } catch (error) {
    logger.warn(`sendam-ai flow follow-up failed for ${phoneNumber}: ${error.message}`);
    await prisma.user.update({ where: { id: user.id }, data: { pendingFlow: null } });
    await sendTextMessage(phoneNumber, 'Something went wrong there — say hi again and we\'ll restart.');
    return true;
  }

  if (result.status === 'IN_PROGRESS') {
    await prisma.user.update({
      where: { id: user.id },
      data: { pendingFlow: { flow: result.flow, token: result.token, expiresAt: Date.now() + PENDING_FLOW_TTL_MS } },
    });
    await sendTextMessage(phoneNumber, "Sorry, didn't catch that — what should I call you?");
    return true;
  }

  await prisma.user.update({ where: { id: user.id }, data: { pendingFlow: null } });
  if (result.flow === COLLECT_NAME_FLOW) {
    await completeNameCollection({ phoneNumber, user, name: result.slots?.name });
  }
  return true;
};

// RAS requires the customer's first name, last name, and email to generate a
// customer wallet. Keep this short-lived onboarding state in the existing JSON
// field; the details are sent to Roqqu but are not stored on the SendAm user.
const handlePendingRoqquWallet = async ({ phoneNumber, user, text }) => {
  const pending = user.pendingFlow;
  if (pending?.flow !== ROQQU_CUSTOMER_FLOW) return false;

  if (Date.now() > Number(pending.expiresAt || 0)) {
    await prisma.user.update({ where: { id: user.id }, data: { pendingFlow: null } });
    await sendTextMessage(phoneNumber, 'That wallet request expired. Say “create wallet” to start again.');
    return true;
  }

  if (String(text || '').trim().toLowerCase() === 'cancel') {
    await prisma.user.update({ where: { id: user.id }, data: { pendingFlow: null } });
    await sendTextMessage(phoneNumber, 'Wallet creation cancelled.');
    return true;
  }

  const parts = String(text || '').split('|').map((part) => part.trim());
  const isEmail = (value) => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  // Prefer the same field order as Roqqu's request example (email, first name,
  // last name), while continuing to accept the previous first/last/email order.
  const [email, firstName, lastName] = parts.length === 3 && isEmail(parts[0])
    ? parts
    : [parts[2], parts[0], parts[1]];
  if (parts.length !== 3 || !isValidName(firstName) || !isValidName(lastName) || !isEmail(email)) {
    await sendTextMessage(phoneNumber, 'Please send all three details in this format:\nemail@example.com | First name | Last name\n\nReply CANCEL to stop.');
    return true;
  }

  await prisma.user.update({ where: { id: user.id }, data: { pendingFlow: null } });
  await createRoqquWallet({
    phoneNumber,
    user,
    network: pending.network,
    customer: { first_name: firstName, last_name: lastName, email: email.toLowerCase() },
  });
  return true;
};

const GET_STARTED_YES_WORDS = ['yes', 'yeah', 'yep', 'yea', 'sure', 'ok', 'okay', 'go ahead', "let's go", 'lets go'];
const GET_STARTED_NO_WORDS = ['no', 'nope', 'nah', 'not now', 'later', 'maybe later'];

// Resumes the yes/no prompt sent by completeNameCollection. Deliberately a
// plain local word-match rather than another sendam-ai round trip — this is
// a two-way fork, not free-form text needing intent classification.
const handleGetStartedReply = async ({ phoneNumber, user, text }) => {
  if (!user.awaitingGetStartedUntil) return false;

  if (Date.now() > new Date(user.awaitingGetStartedUntil).getTime()) {
    // Stale prompt — clear it and let the message fall through to normal
    // routing instead of forcing a yes/no reading on an unrelated message.
    await prisma.user.update({ where: { id: user.id }, data: { awaitingGetStartedUntil: null } });
    return false;
  }

  const lowered = String(text).trim().toLowerCase().replace(/[.!]+$/, '');

  if (GET_STARTED_YES_WORDS.includes(lowered)) {
    await prisma.user.update({ where: { id: user.id }, data: { awaitingGetStartedUntil: null } });
    await sendRegistrationLink({ phoneNumber, user });
    return true;
  }

  if (GET_STARTED_NO_WORDS.includes(lowered)) {
    await prisma.user.update({ where: { id: user.id }, data: { awaitingGetStartedUntil: null } });
    await sendTextMessage(phoneNumber, "All good — just say the word whenever you're ready to get set up.");
    return true;
  }

  await sendTextMessage(phoneNumber, 'Just a yes or no works — want me to set up your wallet now?');
  return true;
};

module.exports = { resolveUser, WALLET_CREATE_BUTTON, FUND_ACCOUNT_BUTTON, sendFirstWelcome, sendWalletAssetPicker, sendKycLink, startNameCollection, createSelectedWallet, handleFundAccountButton, handlePendingRoqquWallet, handlePendingFlow, handleGetStartedReply };
