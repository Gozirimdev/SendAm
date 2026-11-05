const axios = require('axios');
const config = require('../config/env');
const roqqu = require('../roqqu/roqqu.client');

// Keep this validation catalogue local: transfer/swap support is part of the
// pitch simulator contract and shouldn't depend on a network request merely
// to tell a user that, for example, Bitcoin accepts BTC rather than USDC.
const NETWORK_ASSETS = {
  bitcoin: ['BTC'], erc20: ['ETH', 'USDC'], bep20: ['USDT', 'BNB'],
  trc20: ['USDT', 'TRX'], litecoin: ['LTC', 'BTC'], dogecoin: ['DOGE', 'LTC'],
  ripple: ['XRP', 'USDC'], solana: ['SOL', 'USDC'], base: ['USDC', 'ETH'],
};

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
    const isDemoResponse = data?.demo === true
      || data?.data?.demo === true
      || data?.data?.wallet?.demo === true;
    if (data?.status !== 'success' || !isDemoResponse) {
      throw Object.assign(new Error(data?.message || 'The demo service returned an invalid response.'), {
        code: 'DEMO_INVALID_RESPONSE',
      });
    }
    return data;
  } catch (error) {
    const message = error.response?.data?.message || error.message;
    const status = error.response?.status;
    const uncertain = status >= 500 || error.code === 'DEMO_INVALID_RESPONSE'
      || ['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ERR_NETWORK'].includes(error.code);
    throw Object.assign(new Error(`SendAm demo wallet service failed: ${message}`), {
      code: uncertain ? 'DEMO_SERVICE_UNAVAILABLE' : 'DEMO_SERVICE_REJECTED',
      status,
    });
  }
};

const getAvailableWalletNetworks = async () => {
  const result = await request('/networks');
  const remaining = Number(result.walletsRemaining);
  if (!Number.isFinite(remaining)) {
    throw new Error('The SendAm wallet preview capacity could not be confirmed.');
  }
  if (remaining <= 0) {
    throw new Error(`The SendAm wallet preview has reached its ${Number(result.walletLimit) || 20}-wallet limit.`);
  }
  const supported = new Map(roqqu.getSupportedWalletNetworks().map((item) => [item.network, item]));
  return result.data
    .filter((item) => Number(item.status) === 1 && Number(item.generate) === 1)
    .map((item) => supported.get(String(item.network).toLowerCase()))
    .filter(Boolean);
};

const generateWallet = async ({ network, customer, userId }) => {
  const selected = roqqu.getSupportedWalletNetworks().find((item) => item.network === network);
  if (!selected) throw new Error('Choose a supported demo network.');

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
};

const getWalletBalance = async ({ address }) => {
  const result = await request('/balances', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { address },
  });
  return result.data;
};

const fundWallet = async ({ address }) => {
  const result = await request('/wallets/fund', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { address },
  });
  return result.data;
};

const ensureWalletRegistered = async ({ wallet, userId }) => {
  const address = String(wallet?.address || wallet?.publicKey || '');
  if (!address.startsWith('DEMO-LOCAL-')) return;
  const parts = String(wallet.network || '').split(':');
  const network = parts[1];
  const token = parts[2] || String(wallet.primaryChain || '').toUpperCase();
  await request('/wallets/import-legacy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { address, network, token, userId },
  });
};

const transferWallet = async ({ fromAddress, toAddress, amount, asset, idempotencyKey, senderWallet, senderUserId, recipientWallet, recipientUserId }) => {
  await ensureWalletRegistered({ wallet: senderWallet, userId: senderUserId });
  await ensureWalletRegistered({ wallet: recipientWallet, userId: recipientUserId });
  const result = await request('/wallets/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { from: fromAddress, to: toAddress, amount, asset, idempotencyKey },
  });
  return result.data?.transaction;
};

const swapWallet = async ({ address, fromAsset, toAsset, amount, idempotencyKey, wallet, userId }) => {
  await ensureWalletRegistered({ wallet, userId });
  const result = await request('/trade/swap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { address, fromAsset, toAsset, amount, idempotencyKey },
  });
  return result.data;
};

const getNetworkSwapAssets = async ({ network }) => NETWORK_ASSETS[String(network || '').toLowerCase()] || [];

const getTransactionHistory = async ({ address }) => request('/transactions', {
  method: 'GET',
  params: { address },
});

module.exports = { getAvailableWalletNetworks, generateWallet, getWalletBalance, fundWallet, ensureWalletRegistered, transferWallet, swapWallet, getNetworkSwapAssets, getTransactionHistory };
