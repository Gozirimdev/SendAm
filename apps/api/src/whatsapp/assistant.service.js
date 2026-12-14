const walletService = require('../account/account.service');
const { getUsdToNairaRate } = require('../pricing/pricing.service');
const { sendTextMessage } = require('../services/whatsapp.service');
const prisma = require('../common/prisma');
const logger = require('../utils/logger');
const sendamAi = require('../sendamAi/sendamAi.client');
const config = require('../config/env');
const { writeAuditLog } = require('../common/audit.service');
const demoWallet = require('../demo/demo-wallet.client');
const menuService = require('./menu.service');
const { hasCompletedKyc } = require('./kycAccess.service');
const conversationRouter = require('./conversationRouter');
const conversationService = require('../ai/conversation.service');
const {
  mapDecodedIntent, parseSendCommand, formatWalletBalance,
  resolveGreetingReply, personalizeGreeting,
} = require('./assistant.helpers');
const {
  resolveUser, WALLET_CREATE_BUTTON, sendFirstWelcome, sendWalletAssetPicker, sendKycLink, startNameCollection,
  createSelectedWallet, handleFundAccountButton, handlePendingFlow,
  handleGetStartedReply,
} = require('./walletOnboarding.service');
const { requestConfirmation, requestDemoSwapConfirmation, handlePendingPin } = require('./paymentFlow.service');

const promptForKycOrWallet = async ({ phoneNumber, user }) => {
  const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
  if (!wallet) {
    await sendWalletAssetPicker(phoneNumber);
    return;
  }
  await sendKycLink({ phoneNumber, user });
};

const sendLocalCurrencyEstimate = async ({ phoneNumber, user }) => {
  try {
    const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
    if (!wallet) {
      await sendTextMessage(phoneNumber, 'Create your SendAm wallet first to see its local-currency value.');
      return;
    }

    let nairaValue;
    if (wallet.provider === 'demo') {
      await demoWallet.ensureWalletRegistered({ wallet, userId: user.id });
      const balance = await demoWallet.getWalletBalance({ address: wallet.address });
      nairaValue = Number(balance.usdValue) * await getUsdToNairaRate();
    }

    if (!Number.isFinite(nairaValue)) {
      await sendTextMessage(phoneNumber, 'I can’t estimate a local-currency value for this wallet network yet.');
      return;
    }
    const formatted = new Intl.NumberFormat('en-NG', {
      style: 'currency', currency: 'NGN', maximumFractionDigits: 2,
    }).format(nairaValue);
    await sendTextMessage(phoneNumber, `Estimated wallet value: ${formatted}. This is an indicative conversion only; exchanging or cashing out is not enabled here.`);
  } catch (error) {
    logger.warn(`Could not calculate local currency value for ${user.id}: ${error.message}`);
    await sendTextMessage(phoneNumber, 'I couldn’t calculate the local-currency estimate right now. Please try again shortly.');
  }
};

const processMessage = async (phoneNumber, whatsappName, incomingText, interactionId) => {
  let text = String(incomingText || '').trim();
  const user = await resolveUser(phoneNumber, whatsappName);

  const menuAction = menuService.actionForInteraction(interactionId);
  if (menuAction) {
    if (!await hasCompletedKyc(user)) {
      await promptForKycOrWallet({ phoneNumber, user });
      return;
    }
    if (menuAction === 'fund') {
      await handleFundAccountButton({ phoneNumber, user, interactionId, text });
      return;
    }
    if (menuAction === 'transfer') {
      const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
      await sendTextMessage(phoneNumber, wallet?.provider === 'demo'
        ? 'Send simulated funds with: Send <amount> [asset] to <SendAm phone number or DEMO wallet address>. Both wallets must be SendAm demo wallets on the same network. KYC and your payment PIN are required.'
        : 'To start a transfer, type: Send <amount> <asset> to <phone number or wallet address>. I’ll ask you to confirm before sending.');
      return;
    }
    if (menuAction === 'swap') {
      const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
      if (wallet?.provider !== 'demo') {
        await sendTextMessage(phoneNumber, 'Simulated swaps are available only for SendAm preview wallets. No exchange was started.');
        return;
      }
      try {
        const demoNetwork = String(wallet.network || '').split(':')[1] || wallet.primaryChain;
        const assets = await demoWallet.getNetworkSwapAssets({ network: demoNetwork });
        await sendTextMessage(phoneNumber, assets.length > 1
          ? `You can swap ${assets.join(' and ')} in this SendAm wallet. Type: swap <amount> <asset> to <asset>. Example: swap 1 ${assets[0]} to ${assets[1]}. I’ll ask you to confirm with your payment PIN. A simulated 0.5% fee applies.`
          : `This wallet has no second supported demo asset to swap on its network (${assets.join(', ') || 'none'}). No exchange was started.`);
      } catch (error) {
        logger.warn(`Could not load demo swap options for ${phoneNumber}: ${error.message}`);
        await sendTextMessage(phoneNumber, 'I could not load swap options right now. No exchange was started. Please try again shortly.');
      }
      return;
    }
    if (menuAction === 'localValue') {
      await sendLocalCurrencyEstimate({ phoneNumber, user });
      return;
    }
    text = menuAction === 'balance' ? 'balance'
      : menuAction === 'receive' ? 'receive'
        : menuAction === 'history' ? 'history' : text;
  }

  const normalizedInput = text.toLowerCase();
  const swapMatch = normalizedInput.match(/^swap\s+([\d,]+(?:\.\d+)?)\s+([a-z]{2,6})\s+to\s+([a-z]{2,6})$/i);
  if (swapMatch) {
    await requestDemoSwapConfirmation({
      phoneNumber,
      user,
      intent: { amount: swapMatch[1].replace(/,/g, ''), fromAsset: swapMatch[2], toAsset: swapMatch[3] },
    });
    return;
  }
  if (normalizedInput === '/') {
    if (!await hasCompletedKyc(user)) {
      await promptForKycOrWallet({ phoneNumber, user });
      return;
    }
    await menuService.sendMainMenu(phoneNumber);
    return;
  }

  const asksForButtons = /\b(buttons?|options?|wallet menu|show (me )?(the )?menu|what can i do)\b/.test(normalizedInput);
  if (asksForButtons) {
    if (!await hasCompletedKyc(user)) {
      await promptForKycOrWallet({ phoneNumber, user });
      return;
    }
    await menuService.sendMainMenu(phoneNumber);
    return;
  }

  // Treat wallet-action requests as a request to open the action menu. The
  // menu's interactive rows then perform the selected action after KYC.
  const isWalletAction = /\b(balance|fund|funding|top\s*up|add money|deposit|send|transfer|swap|exchange|convert|naira|local currency|cash ?out|history|transactions|receive|address|payment)\b/.test(normalizedInput);
  if (isWalletAction && !menuAction && !parseSendCommand(text)) {
    if (!await hasCompletedKyc(user)) {
      await promptForKycOrWallet({ phoneNumber, user });
      return;
    }
    await menuService.sendMainMenu(phoneNumber);
    return;
  }

  // A standalone asset name commonly means the user wants to choose a wallet.
  // Open the current interactive picker instead of returning stale AI copy.
  if (/^(btc|bitcoin|eth|ethereum|usdc|usdt|sol|solana|xrp|ripple|ltc|litecoin|doge|dogecoin)$/i.test(normalizedInput)) {
    await sendWalletAssetPicker(phoneNumber);
    return;
  }

  // Handle WhatsApp interactive replies before pending text-entry flows so a
  // button click always performs its own action instead of being parsed as a
  // name, PIN, or wallet-customer response.
  if (interactionId === WALLET_CREATE_BUTTON) {
    await sendWalletAssetPicker(phoneNumber);
    return;
  }
  if (await handleFundAccountButton({ phoneNumber, user, interactionId, text })) return;
  if (await createSelectedWallet({ phoneNumber, user, interactionId })) return;

  if (await handlePendingPin({ phoneNumber, user, text })) return;
  if (await handlePendingFlow({ phoneNumber, user, text })) return;
  if (await handleGetStartedReply({ phoneNumber, user, text })) return;

  const normalized = String(text || '').trim().toLowerCase();

  if (/\bkyc\b|\bverification\b/.test(normalized)) {
    await sendKycLink({ phoneNumber, user });
    return;
  }

  if (['create wallet', 'create my wallet', 'get started', 'generate a wallet for me', 'generate wallet'].includes(normalized)) {
    await sendWalletAssetPicker(phoneNumber);
    return;
  }

  const existingWallet = user.walletId
    ? await prisma.wallet.findUnique({ where: { userId: user.id } })
    : null;

  // A returning user who has not created a wallet yet should still receive
  // the WhatsApp onboarding button when they greet SendAm.
  if (!existingWallet && /^(hi|hello|hey|good morning|good afternoon|good evening)[!. ]*$/i.test(normalized)) {
    await sendFirstWelcome({ phoneNumber, user });
    return;
  }

  if (existingWallet && !user.pinHash && user.registrationToken) {
    const url = `${config.landing.baseUrl.replace(/\/$/, '')}/onboard?token=${user.registrationToken}`;
    await sendTextMessage(phoneNumber, `Your wallet is created. Finish setting your payment PIN securely here: ${url}`);
    return;
  }

  if (!existingWallet && !user.pendingFlow?.welcomeSentAt) {
    await sendFirstWelcome({ phoneNumber, user });
    return;
  }

  // The escape hatches every "you need to finish setup" reply points at.
  // Without these the user is told to reply "setup"/"verify" and gets the
  // generic help line back.
  if (['setup', 'set up', 'verify', 'onboard', 'register'].includes(normalized)) {
    await sendWalletAssetPicker(phoneNumber);
    return;
  }

  // 'hi'/'hello' deliberately fall through to sendam-ai below instead of a
  // static reply here — GREETING now gets a tone-matched response instead of
  // one fixed line every time. 'help'/'menu' stay static: they're an
  // explicit request for the command list, not a greeting.
  if (['help', 'menu'].includes(normalized)) {
    await sendTextMessage(
      phoneNumber,
      'SendAm can help create a wallet and show its address. Balance checks and live transfers are not available yet.'
    );
    return;
  }

  if (normalized.includes('balance')) {
    try {
      const wallet = await walletService.createOrGetWallet({ user });
      if (wallet.provider === 'demo') {
        await demoWallet.ensureWalletRegistered({ wallet, userId: user.id });
        const result = await demoWallet.getWalletBalance({ address: wallet.address });
        const portfolio = Object.entries(result.balances || { [result.token]: result.balance })
          .filter(([, amount]) => Number(amount) > 0)
          .map(([asset, amount]) => `${amount} ${asset}`);
        await sendTextMessage(
          phoneNumber,
          `Available simulated balance: ${portfolio.join(', ') || '0 ' + result.token} (about $${Number(result.usdValue).toFixed(2)}). Transfers and swaps are limited to SendAm demo wallets on the same network.`
        );
        return;
      }
      if (wallet.provider !== 'demo') {
        await sendTextMessage(phoneNumber, 'Balance checks are not enabled for this wallet yet.');
        return;
      }
      await sendTextMessage(phoneNumber, 'Balance checks are not enabled for this wallet yet.');
    } catch (error) {
      logger.error(`Balance lookup failed for ${phoneNumber}: ${error.message}`);
      await sendTextMessage(phoneNumber, "Couldn't fetch your balance right now — please try again shortly.");
    }
    return;
  }

  // Checked before `receive` so "receive address" resolves to the address reply.
  if (normalized.includes('address') || normalized === 'wallet') {
    if (!existingWallet) {
      await sendWalletAssetPicker(phoneNumber);
      return;
    }
    if (!['privy', 'demo'].includes(existingWallet.provider)) {
      await sendTextMessage(phoneNumber, 'This account has an older wallet that is not supported. Please contact SendAm support before using its address.');
      return;
    }
    const wallet = await walletService.createOrGetWallet({ user });
    const addr = wallet.address || wallet.publicKey;
    await sendTextMessage(phoneNumber, `Your SendAm wallet address:\n${addr}`);
    return;
  }

  if (normalized.includes('receive')) {
    if (existingWallet && !['privy', 'demo'].includes(existingWallet.provider)) {
      await sendTextMessage(phoneNumber, 'This account has an older wallet that is not supported. Please contact SendAm support before using its address.');
      return;
    }
    const wallet = await walletService.createOrGetWallet({ user });
    const addr = wallet.address || wallet.publicKey;
    await sendTextMessage(phoneNumber, `Your SendAm wallet address is:\n${addr}\nLive deposits and transfers are not enabled yet, so do not send funds to this address.`);
    return;
  }

  if (normalized.includes('history') || normalized.includes('transactions')) {
    const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
    if (wallet?.provider === 'demo') {
      try {
        await demoWallet.ensureWalletRegistered({ wallet, userId: user.id });
        const { data: transactions } = await demoWallet.getTransactionHistory({ address: wallet.address });
        const lines = transactions.slice(0, 5).map((tx) => `${tx.type}: ${tx.amount} ${tx.token} · ${tx.status}`);
        await sendTextMessage(phoneNumber, lines.length ? lines.join('\n') : 'No wallet activity yet.');
      } catch (error) {
        logger.warn(`Demo transaction history lookup failed for ${phoneNumber}: ${error.message}`);
        await sendTextMessage(phoneNumber, 'I couldn’t load your wallet activity right now. Please try again shortly.');
      }
      return;
    }
    const transactions = await prisma.transaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
    const lines = transactions.map((tx) => `${tx.type}: ${tx.amount} ${tx.asset} - ${tx.status}`);
    await sendTextMessage(phoneNumber, lines.length ? lines.join('\n') : 'No transactions yet.');
    return;
  }

  if (normalized.includes('cash-out') || normalized.includes('cash out') || normalized.includes('nearby')) {
    await sendTextMessage(phoneNumber, 'Nearby cash-out is being routed to verified agents. Please share your area or enable the WhatsApp location flow.');
    return;
  }


  // Explicit "send <amount> to <recipient>" — handled locally so it works even
  // when sendam-ai is unavailable. Free-form phrasing still falls to decode below.
  const localSend = parseSendCommand(text);
  if (localSend) {
    await requestConfirmation({ phoneNumber, user, intent: localSend });
    return;
  }

  // Route to appropriate handler: AI conversation or intent decoder
  const route = await conversationRouter.route({ phoneNumber, user, text });

  if (route.type === 'conversation') {
    // Use conversational AI
    try {
      const response = await conversationService.processMessage({
        phoneNumber,
        user,
        text,
      });
      await sendTextMessage(phoneNumber, response);
      return;
    } catch (error) {
      logger.error(`AI conversation failed for ${phoneNumber}:`, error);
      // Fall through to intent decoder as backup
    }
  }

  // Intent decoder path (either explicitly routed here or fallback from AI failure)
  let decoded = route.decoded || null;

  if (!decoded) {
    try {
      decoded = await sendamAi.decode(text, { userId: user.id });
      await writeAuditLog({
        actorType: 'user',
        actorId: user.id,
        action: 'sendam_ai.decode',
        entityType: 'User',
        entityId: user.id,
        metadata: { request: { text, userId: user.id }, response: decoded },
      });
    } catch (error) {
      // A sendam-ai outage/misconfiguration must not cost the user their
      // message — fall through to the generic help reply below, same as an
      // unrecognized command today.
      logger.warn(`sendam-ai decode failed for ${phoneNumber}: ${error.message}`);
      await writeAuditLog({
        actorType: 'user',
        actorId: user.id,
        action: 'sendam_ai.decode',
        entityType: 'User',
        entityId: user.id,
        metadata: { request: { text, userId: user.id }, error: error.message },
      });
    }
  }

  const greetingReply = resolveGreetingReply(decoded);
  if (greetingReply) {
    // Every user gets asked their name before anything else — used to
    // personalize replies regardless of whether they ever register a
    // wallet. Registration (see sendRegistrationLink) is a separate,
    // explicitly opt-in step offered once, right after the name is given.
    if (!user.preferredName) {
      try {
        await startNameCollection({ phoneNumber, user });
        return;
      } catch (error) {
        // sendam-ai outage/misconfiguration mid-pitch: fall through to the
        // normal greeting rather than leaving the user with no reply at all.
        logger.warn(`sendam-ai flow/start failed for ${phoneNumber}: ${error.message}`);
      }
    }
    await sendTextMessage(phoneNumber, personalizeGreeting(greetingReply, user.preferredName));
    return;
  }

  const paymentIntent = mapDecodedIntent(decoded);
  if (paymentIntent) {
    await requestConfirmation({ phoneNumber, user, intent: paymentIntent });
    return;
  }

  await sendTextMessage(phoneNumber, 'I can help create a wallet and show its address. Balance checks and live transfers are not available yet.');
};

module.exports = {
  processMessage,
  mapDecodedIntent,
  parseSendCommand,
  formatWalletBalance,
  resolveGreetingReply,
  personalizeGreeting,
};
