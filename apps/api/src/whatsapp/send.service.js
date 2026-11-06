const prisma = require('../common/prisma');
const logger = require('../utils/logger');
const config = require('../config/env');
const { executePayment } = require('../payment/payment.orchestrator');
const { verifyPin } = require('../compliance/pin.service');
const { isValidPin } = require('../utils/validators');
const faucet = require('../faucet/faucet.service');
const demoWallet = require('../demo/demo-wallet.client');
const { sendTextMessage } = require('../services/whatsapp.service');
const { sendTransferEmail } = require('../services/email.service');

const notifyTransferEmails = async ({ sender, recipientUserId, transactionId, amount, asset, demo = false }) => {
  // Notifications must never turn a completed payment into a reported failure.
  if (!transactionId) return;
  await Promise.allSettled([
    Promise.resolve().then(() => sendTransferEmail({ email: sender.email, transactionId, amount, asset, direction: 'sent', demo })),
    Promise.resolve().then(async () => {
      if (!recipientUserId) return;
      const recipient = await prisma.user.findUnique({ where: { id: recipientUserId } });
      return sendTransferEmail({ email: recipient?.email, transactionId, amount, asset, direction: 'received', demo });
    }),
  ]);
};

// The single place a confirmed payment is actually carried out.
//
// Two surfaces collect the PIN — the encrypted WhatsApp Flow (pinFlow.service)
// and, when no Flow is configured, a PIN typed into the chat thread
// (assistant.service). Both funnel through here so they can never drift on
// what "confirmed" means, and so neither can reintroduce the original bug:
// nothing below is allowed to throw. Every failure resolves to a message the
// user actually receives.

const PENDING_SEND_TTL_MS = 10 * 60 * 1000;

const notifyRecipient = async ({ recipientUserId, sender, amount, asset }) => {
  if (!recipientUserId) return;
  try {
    const recipient = await prisma.user.findUnique({ where: { id: recipientUserId } });
    if (!recipient?.phoneNumber) return;
    await sendTextMessage(
      recipient.phoneNumber,
      `You received ${amount} ${asset} from ${sender.preferredName || 'a SendAm user'}. Your SendAm wallet has been updated.`
    );
  } catch (error) {
    logger.warn(`Transfer completed, but recipient notification failed for user ${recipientUserId}: ${error.message}`);
  }
};

const clearPendingSend = (userId) =>
  prisma.user.update({ where: { id: userId }, data: { pendingSend: null } });

const recordAttempt = (userId, pending, attempts) =>
  prisma.user.update({
    where: { id: userId },
    data: { pendingSend: { ...pending, pinAttempts: attempts } },
  });

const isExpired = (pending) =>
  Date.now() - new Date(pending.requestedAt).getTime() > PENDING_SEND_TTL_MS;

// Maps an execution failure onto something a non-technical user can act on.
// The raw message is logged, never sent: it can carry an RPC URL, a contract
// address, or a stack-shaped string.
const describeExecutionError = (error) => {
  const message = String(error?.message || '');

  // A gateway error or lost response can happen after the simulator commits.
  // Do not promise that balances are unchanged or invite a fresh payment.
  if (error?.code === 'DEMO_SERVICE_UNAVAILABLE') {
    return 'The demo wallet service is temporarily unavailable, so I could not confirm the outcome of this payment. Check your balance and transaction history when the service is back before starting another transfer.';
  }

  if (/KYC approval is required/i.test(message)) {
    return "Your account isn't verified for payments yet. Reply \"verify\" and I'll send you the link to finish setup.";
  }
  if (/single transaction limit/i.test(message)) {
    return "That's above your per-payment limit. Try a smaller amount, or reply \"verify\" to raise your limits.";
  }
  if (/daily limit/i.test(message)) {
    return "That would put you over your daily limit. Try again tomorrow, or reply \"verify\" to raise your limits.";
  }
  if (/manual compliance review/i.test(message)) {
    return 'That payment needs a manual review before it can go through. Our team will be in touch.';
  }
  // The two "not enough money" cases are completely different problems and
  // need different actions from the user, so they must never share a message.
  // Both are raised by the orchestrator's preflight with the real figures
  // attached; the balances are the user's own, so quoting them back is fine.
  const shortfall = message.match(/INSUFFICIENT_(?:TOKEN|GAS)_BALANCE: wallet holds (\S+) (\S+), needs (\S+)/);
  if (message.startsWith('INSUFFICIENT_TOKEN_BALANCE')) {
    const [, have, symbol, need] = shortfall || [];
    // On testnet, point at the thing that actually fixes it rather than
    // leaving "add funds" as an exercise the user can't complete — their key
    // is held by this backend, so they can't fund the wallet themselves.
    const remedy = faucet.configured()
      ? ' Say "fund me" and I\'ll top you up with test USDC.'
      : ' Add funds and try again.';
    return `You don't have enough ${symbol || 'USDC'} for that payment — your wallet holds ${have || '0'}, and you tried to send ${need || 'more'}. Nothing was sent.${remedy}`;
  }
  if (message.startsWith('INSUFFICIENT_GAS_BALANCE')) {
    const [, have] = shortfall || [];
    return `Your wallet has the funds to send, but not enough ${config.lisk.nativeSymbol} to pay the network fee (it holds ${have || '0'} ${config.lisk.nativeSymbol}). Nothing was sent — a tiny amount, around 0.0001 ${config.lisk.nativeSymbol}, covers over a thousand transfers.`;
  }

  // Post-hoc revert strings, for anything that slipped past the preflight
  // (a balance that changed between the check and the send).
  if (/intrinsic transaction cost|insufficient funds for gas/i.test(message)) {
    return `Your wallet doesn't have enough ${config.lisk.nativeSymbol} to pay the network fee. Nothing was sent.`;
  }
  if (/insufficient|exceeds balance|transfer amount exceeds/i.test(message)) {
    return "You don't have enough in your wallet for that payment. Nothing was sent — check \"balance\" and try again.";
  }
  if (/gas|LISK_GAS_WALLET_ADDRESS|paymaster/i.test(message)) {
    return "I couldn't cover the network fee for that transfer right now. Nothing was sent — please try again shortly.";
  }
  if (/Lisk RPC is not configured|RPC|network|timeout|ETIMEDOUT|ECONNRESET/i.test(message)) {
    return "The network is not responding right now, so I didn't send anything. Please try again in a few minutes.";
  }
  if (/invalid address|unconfigured name|ENS/i.test(message)) {
    return "That recipient address isn't valid, so nothing was sent. Send me their phone number or a wallet address starting 0x.";
  }
  return "Something went wrong while sending — nothing has left your wallet. Please try again in a moment.";
};

/**
 * Verifies a PIN against a user's pending send and, on success, executes it.
 * Never throws.
 *
 * @returns {Promise<{status: string, message: string}>} status is one of:
 *   sent, wrong_pin, locked_out, expired, no_pending, malformed_pin, failed.
 */
const confirmPendingSend = async ({ user, pin }) => {
  const pending = user.pendingSend;
  if (!pending?.destination || (!pending.demoTransfer && !pending.demoSwap && pending.destination.startsWith('DEMO-'))) {
    return { status: 'no_pending', message: "There's no payment waiting for confirmation right now." };
  }

  if (isExpired(pending)) {
    await clearPendingSend(user.id);
    return { status: 'expired', message: 'That payment request expired, so nothing was sent. Please start again.' };
  }

  if (!isValidPin(pin)) {
    return { status: 'malformed_pin', message: 'Your PIN is 4 to 6 digits. Please try again.' };
  }

  // Re-read so the PIN is checked against the current hash, not a copy that
  // may have been loaded before the user changed it.
  const current = await prisma.user.findUnique({ where: { id: user.id } });
  if (!current?.pinHash) {
    await clearPendingSend(user.id);
    return {
      status: 'failed',
      message: "You haven't set a payment PIN yet, so I can't authorise that. Reply \"setup\" and I'll send you the link.",
    };
  }

  if (!verifyPin(pin, current.pinHash)) {
    const attempts = Number(pending.pinAttempts || 0) + 1;
    const remaining = config.compliance.maxPinAttempts - attempts;
    if (remaining <= 0) {
      await clearPendingSend(user.id);
      return {
        status: 'locked_out',
        message: 'Too many incorrect PIN attempts — that payment has been cancelled for your safety. Start again when you\'re ready.',
      };
    }
    await recordAttempt(user.id, pending, attempts);
    return {
      status: 'wrong_pin',
      message: `That PIN wasn't right. ${remaining} ${remaining === 1 ? 'try' : 'tries'} left.`,
    };
  }

  // Clear the pending send *before* executing. A payment that fails halfway
  // must not leave a re-confirmable request behind, and it must not leave the
  // user trapped in PIN-entry state — that trap is what made the original bug
  // eat every message the user sent afterwards.
  await clearPendingSend(user.id);

  try {
    if (pending.demoTransfer || pending.demoSwap) {
      const wallet = await prisma.wallet.findUnique({ where: { userId: current.id } });
      if (wallet?.provider !== 'demo' || !wallet.address) {
        return { status: 'failed', message: 'This SendAm demo wallet is unavailable. No simulated funds were moved.' };
      }
      if (pending.demoSwap) {
        const result = await demoWallet.swapWallet({
          address: wallet.address,
          fromAsset: pending.asset,
          toAsset: pending.toAsset,
          amount: pending.amount,
          idempotencyKey: pending.flowToken,
          wallet,
          userId: current.id,
        });
        const tx = result.transaction;
        return {
          status: 'sent',
          message: `Swap complete: ${tx.amount} ${tx.token} to ${tx.outputAmount} ${tx.outputToken}. The illustrative 0.5% fee is included. Your simulated balance has been updated.`,
          transaction: tx,
        };
      }
      const transaction = await demoWallet.transferWallet({
        fromAddress: wallet.address,
        toAddress: pending.destination,
        amount: pending.amount,
        asset: pending.asset,
        idempotencyKey: pending.flowToken,
        senderWallet: wallet,
        senderUserId: current.id,
        recipientWallet: pending.recipientUserId
          ? await prisma.wallet.findUnique({ where: { userId: pending.recipientUserId } })
          : null,
        recipientUserId: pending.recipientUserId,
      });
      if (!transaction) throw new Error('The demo transfer returned no transaction.');
      if (transaction.status !== 'completed') throw new Error('The demo transfer was not confirmed complete.');
      await notifyTransferEmails({ sender: current, recipientUserId: pending.recipientUserId, transactionId: transaction.id, amount: transaction.amount, asset: transaction.token, demo: true });
      await notifyRecipient({ recipientUserId: pending.recipientUserId, sender: current, amount: transaction.amount, asset: transaction.token });
      return {
        status: 'sent',
        message: `Transfer complete: ${transaction.amount} ${transaction.token} sent to ${transaction.to}. This was a simulated SendAm transfer.`,
        transaction,
      };
    }
    const result = await executePayment({
      sender: current,
      destination: pending.destination,
      amount: pending.amount,
      asset: pending.asset || 'USDC',
      routeType: pending.routeType,
    });

    const status = result.transaction.status;
    if (status === 'success') {
      await notifyTransferEmails({ sender: current, recipientUserId: pending.recipientUserId, transactionId: result.transaction.id, amount: pending.amount, asset: pending.asset || 'USDC' });
      await notifyRecipient({ recipientUserId: pending.recipientUserId, sender: current, amount: pending.amount, asset: pending.asset || 'USDC' });
    }
    const explorer = result.receipt.receiptUrl ? `\n${result.receipt.receiptUrl}` : '';
    const message =
      status === 'success'
        ? `Sent ${pending.amount} ${pending.asset || 'USDC'} to ${pending.alias || pending.destination}.\nReceipt: ${result.receipt.transactionId}${explorer}`
        : `Your payment of ${pending.amount} ${pending.asset || 'USDC'} to ${pending.alias || pending.destination} is ${status}.\nReceipt: ${result.receipt.transactionId}`;

    return { status: 'sent', message, transaction: result.transaction };
  } catch (error) {
    logger.error(`Payment execution failed for user ${user.id}: ${error.message}`);
    return { status: 'failed', message: describeExecutionError(error) };
  }
};

module.exports = {
  confirmPendingSend,
  describeExecutionError,
  clearPendingSend,
  isExpired,
  PENDING_SEND_TTL_MS,
};
