const { sendTextMessage, sendUrlButton } = require('../services/whatsapp.service');
const prisma = require('../common/prisma');
const logger = require('../utils/logger');
const config = require('../config/env');
const { resolveDestination, describeFailure } = require('./recipient.service');
const { clearPendingSend, isExpired } = require('./send.service');
const pinFlow = require('./pinFlow.service');
const demoWallet = require('../demo/demo-wallet.client');
const networkCatalog = require('../wallet/networkCatalog');
const { phoneCandidates, looksLikePhone } = require('../utils/phone');
const { hasCompletedKyc } = require('./kycAccess.service');

const CANCEL_WORDS = ['no', 'cancel', 'stop', 'abort', 'nevermind', 'never mind'];

const sendSecurePinLink = async ({ phoneNumber, pending }) => {
  const url = `${config.landing.baseUrl.replace(/\/$/, '')}/confirm-payment#token=${encodeURIComponent(pending.flowToken)}`;
  return Boolean(await sendUrlButton(phoneNumber, {
    bodyText: `Confirm ${pending.amount} ${pending.asset}${pending.toAsset ? ` to ${pending.toAsset}` : ''} securely. Enter the same PIN you set during SendAm verification.`,
    buttonText: 'Enter PIN',
    url,
  }));
};

const sendPinLinkOrCancel = async ({ phoneNumber, user, pendingSend, description }) => {
  await prisma.user.update({ where: { id: user.id }, data: { pendingSend: { ...pendingSend, pinSurface: 'web' } } });
  if (await sendSecurePinLink({ phoneNumber, pending: pendingSend })) return true;
  await clearPendingSend(user.id);
  await sendTextMessage(phoneNumber, `I couldn't open secure PIN confirmation, so the ${description} was not started. Please try again shortly.`);
  return false;
};

const networkName = (code) => (networkCatalog.getSupportedWalletNetworks().find((item) => item.network === code)?.label || code).split(' (')[0];

// Everything that must be true before a user can be asked to authorise a
// payment. Each failure used to surface either as silence (an unhandled throw
// after the PIN was accepted) or as an unexplained "PIN verification failed"
// loop; now each one is answered before any PIN is requested.
const requestConfirmation = async ({ phoneNumber, user, intent }) => {
  const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
  let recipient;
  if (wallet?.provider === 'demo') {
    if (!await hasCompletedKyc(user)) {
      await sendTextMessage(phoneNumber, 'Complete SendAm verification before transferring demo funds. Reply “kyc” to continue.');
      return;
    }
    const raw = String(intent.recipient || '').trim();
    let recipientWallet;
    if (looksLikePhone(raw)) {
      const candidates = phoneCandidates(raw);
      const recipientUser = await prisma.user.findFirst({ where: { phoneNumber: { in: candidates } }, include: { wallet: true } });
      recipientWallet = recipientUser?.wallet;
      if (recipientUser?.id === user.id) recipientWallet = null;
    } else {
      recipientWallet = await prisma.wallet.findFirst({
        where: { provider: 'demo', address: { equals: raw, mode: 'insensitive' } },
        include: { user: true },
      });
      if (recipientWallet?.userId === user.id) recipientWallet = null;
    }
    if (!recipientWallet || recipientWallet.provider !== 'demo') {
      await sendTextMessage(phoneNumber, 'I can only send simulated funds to another SendAm-created demo wallet. Use the recipient’s SendAm phone number or DEMO wallet address. Nothing was sent.');
      return;
    }
    if (recipientWallet.primaryChain !== wallet.primaryChain || recipientWallet.network !== wallet.network) {
      const from = String(wallet.network || '').split(':');
      const to = String(recipientWallet.network || '').split(':');
      await sendTextMessage(phoneNumber, `These wallets do not match. Your wallet is ${networkName(from[1])} · ${(from[2] || '').toUpperCase()}; the recipient wallet is ${networkName(to[1])} · ${(to[2] || '').toUpperCase()}. Choose a SendAm wallet on the same network and asset. Nothing was sent.`);
      return;
    }
    recipient = { ok: true, destination: recipientWallet.address, label: raw, recipientUserId: recipientWallet.userId };
  } else {
    recipient = await resolveDestination({ user, recipient: intent.recipient });
    if (!recipient.ok) {
      await sendTextMessage(phoneNumber, describeFailure(recipient));
      return;
    }
    if (!recipient.recipientUserId) {
      const matchedWallet = await prisma.wallet.findFirst({ where: { address: recipient.destination }, select: { userId: true } });
      if (matchedWallet?.userId !== user.id) recipient.recipientUserId = matchedWallet?.userId;
    }
  }

  // A user with no PIN can never pass verification, so asking for one just
  // loops them. Point them at onboarding instead.
  if (!user.pinHash) {
    await sendTextMessage(
      phoneNumber,
      "Before you can send money you'll need to finish setting up your wallet and payment PIN. Reply \"setup\" and I'll send you the link."
    );
    return;
  }

  if (!wallet?.address) {
    await sendTextMessage(
      phoneNumber,
      "You don't have a SendAm wallet yet. Reply \"setup\" and I'll send you the link to create one."
    );
    return;
  }
  if (wallet.provider !== 'demo' && wallet.primaryChain !== 'lisk') {
    await sendTextMessage(phoneNumber, 'Payments are not enabled for this wallet network yet. No payment was started.');
    return;
  }

  const pendingSend = {
    amount: intent.amount,
    asset: wallet?.provider === 'demo'
      ? (intent.assetExplicit === false
        ? String(wallet.network || '').split(':').pop() || 'USDC'
        : intent.asset || String(wallet.network || '').split(':').pop() || 'USDC').toUpperCase()
      : (intent.asset || 'USDC'),
    destination: recipient.destination,
    alias: recipient.label,
    ...(recipient.recipientUserId ? { recipientUserId: recipient.recipientUserId } : {}),
    routeType: 'domestic',
    requestedAt: new Date(),
    // Server-minted, unguessable, and scoped to this one payment: the only
    // credential the Flow endpoint trusts to identify the payer.
    flowToken: pinFlow.newFlowToken(),
    pinAttempts: 0,
    demoTransfer: wallet.provider === 'demo',
    // New PIN requests use the expiring secure web form. Chat messages are
    // never interpreted as PINs for these requests.
    pinSurface: 'web',
  };
  if (pendingSend.demoTransfer) {
    try {
      const network = String(wallet.network || '').split(':')[1] || wallet.primaryChain;
      const supportedAssets = await demoWallet.getNetworkSwapAssets({ network });
      if (!supportedAssets.includes(pendingSend.asset)) {
        await sendTextMessage(phoneNumber, `${networkName(network)} wallets support ${supportedAssets.join(', ') || 'no transferable assets'} in this SendAm wallet. You selected ${pendingSend.asset}. Choose a matching asset and try again. Nothing was sent.`);
        return;
      }
    } catch (error) {
      logger.warn(`Could not validate demo transfer asset: ${error.message}`);
      await sendTextMessage(phoneNumber, 'I could not confirm that asset for this wallet right now. Nothing was sent; please try again shortly.');
      return;
    }
  }
  await sendPinLinkOrCancel({ phoneNumber, user, pendingSend, description: 'payment' });
};

const requestDemoSwapConfirmation = async ({ phoneNumber, user, intent }) => {
  const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
  if (wallet?.provider !== 'demo' || !wallet.address) {
    await sendTextMessage(phoneNumber, 'Simulated swaps are available only for SendAm preview wallets.');
    return;
  }
  if (!await hasCompletedKyc(user)) {
    await sendTextMessage(phoneNumber, 'Complete SendAm verification before swapping assets. Reply “kyc” to continue.');
    return;
  }
  if (!user.pinHash) {
    await sendTextMessage(phoneNumber, 'Set your SendAm payment PIN before confirming a swap. Reply “setup” to continue.');
    return;
  }
  try {
    const demoNetwork = String(wallet.network || '').split(':')[1] || wallet.primaryChain;
    const assets = await demoWallet.getNetworkSwapAssets({ network: demoNetwork });
    const fromAsset = String(intent.fromAsset || '').toUpperCase();
    const toAsset = String(intent.toAsset || '').toUpperCase();
    const amount = Number(intent.amount);
    if (!assets.includes(fromAsset) || !assets.includes(toAsset) || fromAsset === toAsset || !Number.isFinite(amount) || amount <= 0) {
      await sendTextMessage(phoneNumber, `That swap is not available. This wallet supports ${assets.join(' and ')}. Use: swap <amount> <asset> to <asset>.`);
      return;
    }
    const pendingSend = {
      amount: String(intent.amount), asset: fromAsset, toAsset,
      destination: wallet.address, alias: `${fromAsset} to ${toAsset}`,
      requestedAt: new Date(), flowToken: pinFlow.newFlowToken(), pinAttempts: 0,
      pinSurface: 'web', demoSwap: true,
    };
    await sendPinLinkOrCancel({ phoneNumber, user, pendingSend, description: 'swap' });
  } catch (error) {
    logger.warn(`Could not prepare demo swap for ${phoneNumber}: ${error.message}`);
    await sendTextMessage(phoneNumber, 'I could not prepare that simulated swap right now. No funds were changed. Please try again shortly.');
  }
};

const handlePendingPin = async ({ phoneNumber, user, text }) => {
  const pending = user.pendingSend;
  if (!pending?.destination) return false;

  const trimmed = String(text ?? '').trim();

  if (CANCEL_WORDS.includes(trimmed.toLowerCase())) {
    await clearPendingSend(user.id);
    await sendTextMessage(phoneNumber, 'Payment cancelled.');
    return true;
  }

  if (isExpired(pending)) {
    await clearPendingSend(user.id);
    await sendTextMessage(phoneNumber, 'That payment request expired, so nothing was sent. Please start again.');
    return true;
  }

  // New web and legacy Flow requests accept PINs only through their secure
  // form endpoints. Anything typed here must never be mistaken for a PIN.
  if (pending.pinSurface !== 'web') {
    const securePending = {
      ...pending,
      flowToken: pending.flowToken || pinFlow.newFlowToken(),
      pinSurface: 'web',
    };
    await prisma.user.update({ where: { id: user.id }, data: { pendingSend: securePending } });
    if (!await sendSecurePinLink({ phoneNumber, pending: securePending })) {
      await clearPendingSend(user.id);
      await sendTextMessage(phoneNumber, 'I could not open secure PIN confirmation, so this payment was cancelled. Nothing was sent. Please start again shortly.');
      return true;
    }
    await sendTextMessage(phoneNumber, 'For your security, approve this payment using the Enter PIN button. Use the same PIN you set during verification; do not send it in this chat.');
    return true;
  }

  await sendTextMessage(
    phoneNumber,
    'Tap "Enter PIN" on the secure SendAm link above. Use the same PIN you set during verification; please do not send it in this chat. Reply "cancel" to stop.'
  );
  return true;
};

module.exports = { requestConfirmation, requestDemoSwapConfirmation, handlePendingPin };
