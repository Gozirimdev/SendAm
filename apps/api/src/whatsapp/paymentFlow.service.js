const { sendTextMessage } = require('../services/whatsapp.service');
const prisma = require('../common/prisma');
const logger = require('../utils/logger');
const config = require('../config/env');
const { isValidPin } = require('../utils/validators');
const { resolveDestination, describeFailure } = require('./recipient.service');
const { confirmPendingSend, clearPendingSend, isExpired } = require('./send.service');
const pinFlow = require('./pinFlow.service');
const demoWallet = require('../demo/demo-wallet.client');
const { phoneCandidates, looksLikePhone } = require('../utils/phone');
const { hasCompletedKyc } = require('./kycAccess.service');

const CANCEL_WORDS = ['no', 'cancel', 'stop', 'abort', 'nevermind', 'never mind'];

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
      await sendTextMessage(phoneNumber, 'Both SendAm demo wallets must use the same network. Nothing was sent.');
      return;
    }
    recipient = { ok: true, destination: recipientWallet.address, label: raw, recipientUserId: recipientWallet.userId };
  } else {
    recipient = await resolveDestination({ user, recipient: intent.recipient });
    if (!recipient.ok) {
      await sendTextMessage(phoneNumber, describeFailure(recipient));
      return;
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
    // Which surface actually asked for the PIN. Recorded rather than inferred
    // from config, because the Flow can be configured and still fail to send
    // (an expired token, a Meta outage) — in which case we fall back to chat
    // and must not later tell the user to tap a button that never arrived.
    pinSurface: 'chat',
  };
  await prisma.user.update({ where: { id: user.id }, data: { pendingSend } });

  // Preferred path: PIN entered in an encrypted native form, never in the chat.
  if (await pinFlow.sendPinFlow({ phoneNumber, pending: pendingSend })) {
    await prisma.user.update({
      where: { id: user.id },
      data: { pendingSend: { ...pendingSend, pinSurface: 'flow' } },
    });
    return;
  }

  if (!config.whatsapp.allowInChatPin) {
    await clearPendingSend(user.id);
    await sendTextMessage(
      phoneNumber,
      "I can't take payment PINs securely right now, so I haven't started that payment. Please try again shortly."
    );
    logger.error('Refused a send: no PIN Flow configured and ALLOW_IN_CHAT_PIN=false.');
    return;
  }

  logger.warn(
    'Falling back to an in-chat PIN prompt — the PIN will be stored in the user\'s WhatsApp history. Configure WHATSAPP_PIN_FLOW_ID and WHATSAPP_FLOW_PRIVATE_KEY.'
  );
  await sendTextMessage(
    phoneNumber,
    `Please confirm this payment:\nAmount: ${intent.amount} ${intent.asset}\nTo: ${recipient.label}\n\nReply with your PIN to send, or "no" to cancel.\n⚠️ Delete your PIN message afterwards — it stays in this chat.`
  );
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
      pinSurface: 'chat', demoSwap: true,
    };
    await prisma.user.update({ where: { id: user.id }, data: { pendingSend } });
    if (await pinFlow.sendPinFlow({ phoneNumber, pending: pendingSend })) {
      await prisma.user.update({ where: { id: user.id }, data: { pendingSend: { ...pendingSend, pinSurface: 'flow' } } });
      return;
    }
    if (!config.whatsapp.allowInChatPin) {
      await clearPendingSend(user.id);
      await sendTextMessage(phoneNumber, 'I can’t accept PINs securely right now, so I have not started the swap. Please try again shortly.');
      return;
    }
    await sendTextMessage(phoneNumber, `Please confirm this simulated swap:\n${intent.amount} ${fromAsset} to ${toAsset}\nThe demo applies an illustrative 0.5% fee. Reply with your payment PIN to confirm, or CANCEL to stop.`);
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

  // When this payment was sent as a Flow the PIN arrives over the encrypted
  // endpoint, never as a message. Anything typed here is a mistake — and must
  // not be treated as a PIN attempt, or a user who types their PIN out of
  // habit would have it sitting in the chat *and* burn an attempt.
  if (pending.pinSurface === 'flow') {
    await sendTextMessage(
      phoneNumber,
      'Tap "Confirm payment" on the message above to enter your PIN securely — please don\'t type it here. Reply "no" to cancel.'
    );
    return true;
  }

  // In-chat fallback. Ignore obvious non-PINs rather than spending an attempt.
  if (!isValidPin(trimmed)) {
    await sendTextMessage(
      phoneNumber,
      'Your PIN is 4 to 6 digits. Reply with it to confirm the payment, or "no" to cancel.'
    );
    return true;
  }

  const result = await confirmPendingSend({ user, pin: trimmed });
  await sendTextMessage(phoneNumber, result.message);
  return true;
};

module.exports = { requestConfirmation, requestDemoSwapConfirmation, handlePendingPin };
