const axios = require('axios');
const config = require('../config/env');
const logger = require('../utils/logger');

const sendEmail = async ({ email, subject, text, key }) => {
  email = String(email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 'no_email' };
  if (!config.email.apiKey || !config.email.from) {
    logger.warn('Wallet email skipped: configure RESEND_API_KEY and EMAIL_FROM.');
    return { status: 'not_configured' };
  }
  try {
    const { data } = await axios.post('https://api.resend.com/emails', {
      from: config.email.from,
      to: [email],
      subject,
      text,
    }, {
      timeout: 10000,
      headers: {
        Authorization: `Bearer ${config.email.apiKey}`,
        'Idempotency-Key': key,
      },
    });
    if (!data?.id) throw new Error('Missing email ID');
    return { status: 'accepted', id: data.id };
  } catch (error) {
    // Never log the Axios error: it includes credentials and customer details.
    logger.warn(`Email notification failed (HTTP ${error.response?.status || 'unavailable'}).`);
    return { status: 'failed' };
  }
};

const sendWalletCreatedEmail = async ({ wallet, customer }) => {
  const demo = wallet.provider === 'demo';
  const text = [
    'Hello,',
    '',
    `Your SendAm ${demo ? 'demo ' : ''}wallet has been created.`,
    `Network: ${wallet.network}`,
    `Wallet address: ${wallet.address}`,
    '',
    ...(demo ? ['This wallet uses simulated funds only. Do not send real cryptocurrency to this address.', ''] : []),
    'Return to your SendAm WhatsApp conversation to finish any remaining setup and manage your wallet.',
    'Keep your payment PIN private. SendAm will never ask you to email your PIN.',
    '',
    'The SendAm team',
  ].join('\n');
  return sendEmail({ email: customer?.email, subject: `Your SendAm ${demo ? 'demo ' : ''}wallet has been created`, text, key: `wallet-created/${wallet.id}` });
};

const sendTransferEmail = ({ email, transactionId, amount, asset, direction, demo }) => sendEmail({
  email,
  subject: `SendAm: funds ${direction}`,
  text: [
    `You ${direction} ${amount} ${asset}.`,
    `Reference: ${transactionId}`,
    ...(demo ? ['This was a simulated SendAm transfer, not real cryptocurrency.'] : []),
    'Open SendAm in WhatsApp to check your balance and transaction history.',
    'Keep your payment PIN private.',
  ].join('\n\n'),
  key: `transfer/${transactionId}/${direction}`,
});

module.exports = { sendWalletCreatedEmail, sendTransferEmail };
