const crypto = require('node:crypto');

const NETWORK_CODE = /^[a-z0-9]{2,12}$/i;

// A deterministic synthetic identifier, deliberately prefixed with DEMO so it
// can never be mistaken for a deposit address on a real blockchain.
const forCustomer = ({ userId, network }) => {
  const normalizedNetwork = String(network || '').toLowerCase();
  if (!userId || !NETWORK_CODE.test(normalizedNetwork)) {
    throw new Error('A valid SendAm user and demo network are required.');
  }
  const suffix = crypto
    .createHash('sha256')
    .update(`sendam-pitch-wallet:${userId}:${normalizedNetwork}`)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
  return `DEMO-LOCAL-${normalizedNetwork.toUpperCase()}-${suffix}`;
};

module.exports = { forCustomer };
