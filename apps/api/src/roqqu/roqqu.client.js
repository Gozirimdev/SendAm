const axios = require('axios');
const config = require('../config/env');

const BASE_URL = 'https://service.roqqu.com/v1';

const NETWORKS = {
  bitcoin: { asset: 'BTC', chain: 'bitcoin', label: 'Bitcoin · BTC' },
  erc20: { asset: 'ETH', chain: 'ethereum', label: 'Ethereum · ETH' },
  bep20: { asset: 'USDT', chain: 'bsc', label: 'BNB Smart Chain · USDT' },
  trc20: { asset: 'USDT', chain: 'tron', label: 'Tron · USDT' },
  solana: { asset: 'SOL', chain: 'solana', label: 'Solana · SOL' },
  ripple: { asset: 'XRP', chain: 'xrp', label: 'XRP · XRP' },
  litecoin: { asset: 'LTC', chain: 'litecoin', label: 'Litecoin · LTC' },
  base: { asset: 'USDC', chain: 'base', label: 'Base · USDC' },
  dogecoin: { asset: 'DOGE', chain: 'dogecoin', label: 'Dogecoin · DOGE' },
};

const requireApiKey = () => {
  if (!config.roqqu.apiKey) throw new Error('Roqqu API is not configured. Set ROQQU_API_KEY.');
};

const request = async (path, options = {}) => {
  requireApiKey();
  const authHeader = config.roqqu.mode === 'live' ? 'x-api-key' : 'x-staging-api-key';

  try {
    const { data } = await axios({
      baseURL: BASE_URL,
      url: path,
      timeout: 15000,
      ...options,
      headers: {
        [authHeader]: config.roqqu.apiKey,
        Accept: 'application/json',
        'User-Agent': 'SendAm/1.0',
        ...(options.headers || {}),
      },
    });
    if (data?.status && data.status !== 'success') {
      throw new Error(data.message || 'Roqqu rejected the request.');
    }
    return data;
  } catch (error) {
    const message = error.response?.data?.message || error.message;
    const statusCode = error.response?.status;
    console.error('[Roqqu] Request failed:', {
      path,
      statusCode,
      message,
      responseData: error.response?.data,
    });
    throw new Error(`Roqqu RAS request failed: ${message}`);
  }
};

const getAvailableWalletNetworks = async () => {
  // Roqqu documents this POST without a JSON body and with form-urlencoded
  // content type. Keep the documented wire format explicit for Axios.
  const data = await request('/wallets/get-all-networks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const networks = Array.isArray(data?.data) ? data.data : [];
  return networks
    .filter((network) => Number(network.status) === 1 && Number(network.generate) === 1)
    .map((network) => {
      const code = String(network.network || '').toLowerCase();
      return NETWORKS[code] ? { network: code, ...NETWORKS[code] } : null;
    })
    .filter(Boolean);
};

const getSupportedWalletNetworks = () =>
  Object.entries(NETWORKS).map(([network, details]) => ({ network, ...details }));

// RAS creates an address for each customer/network pair. Customer details are
// supplied by the user during onboarding and are not persisted by SendAm here.
const generateWallet = async ({ network, customer }) => {
  const normalizedNetwork = String(network || '').toLowerCase();
  if (!NETWORKS[normalizedNetwork]) throw new Error('Choose a supported Roqqu network.');
  if (!customer?.email || !customer?.first_name || !customer?.last_name) {
    throw new Error('Roqqu wallet creation needs the customer email, first name, and last name.');
  }

  const data = await request('/wallets/generate-wallet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Match Roqqu's Postman example exactly: network first, then `customer`
    // as a JSON-encoded string with email, first_name, and last_name in order.
    data: {
      network: normalizedNetwork,
      customer: JSON.stringify({
        email: customer.email,
        first_name: customer.first_name,
        last_name: customer.last_name,
      }),
    },
  });
  const address = data?.data?.address;
  if (!address) throw new Error('Roqqu did not return a wallet address.');
  return { address, network: normalizedNetwork, ...NETWORKS[normalizedNetwork] };
};

// RAS market-data endpoint. Return the provider payload so callers can map
// its current response format without relying on the retired legacy endpoint.
const getPrices = async () => {
  const data = await request('/prices', { method: 'GET' });
  return data?.data ?? data;
};

module.exports = { getAvailableWalletNetworks, getSupportedWalletNetworks, generateWallet, getPrices };
