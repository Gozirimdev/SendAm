const axios = require('axios');
const config = require('../config/env');
const roqqu = require('../roqqu/roqqu.client');
const fakeWalletAddress = require('./fake-wallet-address');

const baseUrl = () => {
  if (!config.demoWallet.baseUrl) throw new Error('The SendAm demo wallet service is not configured.');
  return config.demoWallet.baseUrl;
};

const request = async (path, options = {}) => {
  try {
    const { data } = await axios({
      baseURL: baseUrl(),
      url: `/api/ras${path}`,
      timeout: 12000,
      ...options,
      headers: { Accept: 'application/json', ...(options.headers || {}) },
    });
    if (data?.status !== 'success' || data?.demo !== true) {
      throw new Error(data?.message || 'The demo service returned an invalid response.');
    }
    return data;
  } catch (error) {
    const message = error.response?.data?.message || error.message;
    throw new Error(`SendAm demo wallet service failed: ${message}`);
  }
};

const getAvailableWalletNetworks = async () => {
  const result = await request('/networks');
  const supported = new Map(roqqu.getSupportedWalletNetworks().map((item) => [item.network, item]));
  return result.data
    .filter((item) => Number(item.status) === 1 && Number(item.generate) === 1)
    .map((item) => supported.get(String(item.network).toLowerCase()))
    .filter(Boolean);
};

const generateWallet = async ({ network, customer, userId }) => {
  const selected = roqqu.getSupportedWalletNetworks().find((item) => item.network === network);
  if (!selected) throw new Error('Choose a supported demo network.');

  try {
    const result = await request('/wallets/generate-wallet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: {
        network,
        customer: {
          email: customer.email,
          first_name: customer.first_name,
          last_name: customer.last_name,
        },
        source: 'whatsapp',
      },
    });
    const address = result.data?.address;
    if (!address) throw new Error('The demo service did not return a wallet address.');
    return { address, network, ...selected, source: 'simulator' };
  } catch (error) {
    console.warn(`[SendAm demo] Simulator wallet create failed; assigning local fake address: ${error.message}`);
    return {
      address: fakeWalletAddress.forCustomer({ userId, network }),
      network,
      ...selected,
      source: 'local-fallback',
    };
  }
};

const getWalletBalance = async ({ address }) => {
  const result = await request('/balances', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { address },
  });
  return result.data;
};

module.exports = { getAvailableWalletNetworks, generateWallet, getWalletBalance };
