const prisma = require('../common/prisma');
const { sendTextMessage } = require('../services/whatsapp.service');
const { confirmPendingSend, isExpired } = require('../whatsapp/send.service');
const { isValidPin } = require('../utils/validators');
const { sendSuccess, sendError } = require('../utils/response');

const findUser = (token) => {
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) return null;
  return prisma.user.findFirst({ where: { pendingSend: { path: ['flowToken'], equals: token } } });
};

const postPaymentConfirmation = async (req, res, next) => {
  try {
    const { token, pin } = req.body || {};
    const user = await findUser(token);
    if (!user?.pendingSend?.destination) return sendError(res, 'This payment request is invalid or has already been used.', 410);
    const pending = user.pendingSend;
    if (isExpired(pending)) {
      await prisma.user.update({ where: { id: user.id }, data: { pendingSend: null } });
      return sendError(res, 'This payment request has expired. Start the payment again in WhatsApp.', 410);
    }

    // A token-only request loads a safe transaction summary. The PIN is never
    // included in the URL, persisted, or sent through WhatsApp.
    if (pin === undefined) {
      return sendSuccess(res, {
        amount: String(pending.amount),
        asset: String(pending.asset || 'USDC'),
        toAsset: pending.toAsset || null,
        recipient: String(pending.alias || pending.destination),
        expiresInSeconds: Math.max(0, Math.ceil((new Date(pending.requestedAt).getTime() + 10 * 60 * 1000 - Date.now()) / 1000)),
      }, 'Payment is ready to confirm');
    }
    if (!isValidPin(pin)) return sendError(res, 'Enter the 4 to 6 digit PIN you set during SendAm verification.');
    if (pending.pinSurface !== 'web') return sendError(res, 'This payment must be confirmed from its secure SendAm link.', 410);

    const result = await confirmPendingSend({ user, pin });
    if (result.status === 'wrong_pin' || result.status === 'malformed_pin') {
      return sendError(res, result.message, 401);
    }
    if (result.status === 'sent' || result.status === 'failed' || result.status === 'locked_out' || result.status === 'expired') {
      await sendTextMessage(user.phoneNumber, result.message);
    }
    if (result.status === 'no_pending') return sendError(res, result.message, 410);
    return sendSuccess(res, { status: result.status }, result.message);
  } catch (error) {
    next(error);
  }
};

module.exports = { postPaymentConfirmation };
