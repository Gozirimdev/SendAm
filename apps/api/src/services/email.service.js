const axios = require('axios');
const config = require('../config/env');
const logger = require('../utils/logger');

const sendWalletCreatedEmail = async ({ wallet, customer }) => {
  const email = String(customer?.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 'no_email' };
  if (!config.email.apiKey || !config.email.from) {
    logger.warn('Wallet email skipped: configure RESEND_API_KEY and EMAIL_FROM.');
    return { status: 'not_configured' };
  }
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
  try {
    const { data } = await axios.post('https://api.resend.com/emails', {
      from: config.email.from,
      to: [email],
      subject: `Your SendAm ${demo ? 'demo ' : ''}wallet has been created`,
      text,
    }, {
      timeout: 10000,
      headers: {
        Authorization: `Bearer ${config.email.apiKey}`,
        'Idempotency-Key': `wallet-created/${wallet.id}`,
      },
    });
    if (!data?.id) throw new Error('Missing email ID');
    return { status: 'accepted', id: data.id };
  } catch (error) {
    // Never log the Axios error: it includes credentials and customer details.
    logger.warn(`Wallet-created email failed for wallet ${wallet.id} (HTTP ${error.response?.status || 'unavailable'}).`);
    return { status: 'failed' };
  }
};

module.exports = { sendWalletCreatedEmail };
