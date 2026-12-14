const axios = require('axios');
const config = require('../config/env');

const BASE_URL = 'https://api.privy.io/v1';

const configured = () => Boolean(config.privy.appId && config.privy.appSecret);

const client = () => {
  if (!configured()) {
    throw new Error('Privy is not configured. Set PRIVY_APP_ID and PRIVY_APP_SECRET.');
  }
  return axios.create({
    baseURL: config.privy.baseUrl || BASE_URL,
    timeout: config.privy.timeoutMs,
    auth: { username: config.privy.appId, password: config.privy.appSecret },
    headers: { 'privy-app-id': config.privy.appId, 'Content-Type': 'application/json' },
  });
};

// Privy external IDs make server-side wallet creation idempotent for a SendAm
// user even if the API process loses its database transaction after creation.
const createWallet = async ({ ref, chain = 'ethereum' }) => {
  if (chain !== 'ethereum') {
    throw new Error('Privy wallet creation currently supports Ethereum-compatible wallets only.');
  }
  const externalId = `sendam-${String(ref)}`;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(externalId)) {
    throw new Error('The SendAm user reference cannot be used as a Privy wallet external ID.');
  }

  try {
    const api = client();
    const listed = await api.get('/wallets', { params: { external_id: externalId } });
    const listedData = listed.data?.data || listed.data;
    const existing = Array.isArray(listedData)
      ? listedData.find((wallet) => wallet.external_id === externalId)
      : null;
    if (existing?.id && existing?.address) {
      return { id: existing.id, address: existing.address, chain: 'ethereum' };
    }

    const response = await api.post('/wallets', {
      chain_type: 'ethereum',
      external_id: externalId,
      display_name: 'SendAm wallet',
    });
    const wallet = response.data?.data || response.data;
    if (!wallet?.address || !wallet?.id) {
      throw new Error('Privy did not return a wallet ID and address.');
    }
    return { id: wallet.id, address: wallet.address, chain: 'ethereum' };
  } catch (error) {
    const status = error.response?.status;
    const message = error.response?.data?.error || error.response?.data?.message || error.message;
    throw new Error(`Privy wallet creation failed${status ? ` (${status})` : ''}: ${message}`);
  }
};

module.exports = { configured, createWallet };
