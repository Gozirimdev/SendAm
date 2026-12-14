// Live blockchain transfers are disabled while wallet creation is handled by
// Privy. Keep this boundary explicit so no legacy rail can move funds.
const executePayment = async () => {
  throw new Error('Live transfers are not enabled yet. Privy currently handles wallet creation only.');
};

module.exports = { executePayment };
