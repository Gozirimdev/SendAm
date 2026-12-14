const crypto = require('node:crypto');
const store = require('./store');

const WALLET_LIMIT = Number(process.env.DEMO_WALLET_LIMIT) || 500; // Configurable via env, default 500
const FUNDING_AMOUNT_USD = 100;
const NETWORKS = {
  bitcoin: { title: 'Bitcoin', symbol: 'BTC', usdPrice: 100_000 },
  erc20: { title: 'Ethereum (ERC-20)', symbol: 'ETH', usdPrice: 2_500 },
  bep20: { title: 'BNB Smart Chain (BEP-20)', symbol: 'USDT', usdPrice: 1 },
  trc20: { title: 'TRON (TRC-20)', symbol: 'USDT', usdPrice: 1 },
  litecoin: { title: 'Litecoin', symbol: 'LTC', usdPrice: 100 },
  dogecoin: { title: 'Dogecoin', symbol: 'DOGE', usdPrice: 0.25 },
  ripple: { title: 'XRP', symbol: 'XRP', usdPrice: 2.5 },
  solana: { title: 'Solana', symbol: 'SOL', usdPrice: 150 },
  base: { title: 'Base', symbol: 'USDC', usdPrice: 1 },
};
const NETWORK_ASSETS = {
  bitcoin: ['BTC'], erc20: ['ETH', 'USDC'], bep20: ['USDT', 'BNB'],
  trc20: ['USDT', 'TRX'], litecoin: ['LTC', 'BTC'], dogecoin: ['DOGE', 'LTC'],
  ripple: ['XRP', 'USDC'], solana: ['SOL', 'USDC'], base: ['USDC', 'ETH'],
};
const ASSET_USD_PRICE = {
  BTC: 100_000, ETH: 2_500, BNB: 600, USDC: 1, USDT: 1,
  TRX: 0.25, LTC: 100, DOGE: 0.25, XRP: 2.5, SOL: 150,
};
const balancesOf = (wallet) => ({
  ...(wallet.balances || {}),
  [wallet.token]: Number(wallet.balance || 0),
});

const apiError = (message, status = 400) => Object.assign(new Error(message), { status });
const json = (res, status, payload) => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(payload));
};

const readBody = async (req) => {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > 8_000) throw apiError('Request is too large.', 413);
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw apiError('Please send valid JSON.');
  }
};

const findWallet = (wallets, address) => wallets.find((wallet) => wallet.address.toLowerCase() === String(address || '').trim().toLowerCase());
const presentWallet = (wallet) => {
  const balances = balancesOf(wallet);
  const usdValue = Object.entries(balances).reduce((sum, [token, amount]) =>
    sum + Number(amount || 0) * Number(ASSET_USD_PRICE[token] || 0), 0);
  return ({
  id: wallet.id,
  name: wallet.name,
  network: wallet.network,
  networkTitle: wallet.networkTitle,
  token: wallet.token,
  address: wallet.address,
  balance: wallet.balance,
  balances,
  usdValue: Number(usdValue.toFixed(2)),
  funded: Boolean(wallet.fundedAt),
  demo: true,
  });
};

const importLegacyWallet = async (req, res) => {
  const body = await readBody(req);
  const userId = String(body.userId || '').trim();
  const network = String(body.network || '').trim().toLowerCase();
  const token = String(body.token || '').trim().toUpperCase();
  const address = String(body.address || '').trim();
  if (!userId || !NETWORKS[network] || !NETWORK_ASSETS[network]?.includes(token)) {
    throw apiError('A valid SendAm account and supported demo network are required.');
  }
  const suffix = crypto.createHash('sha256')
    .update(`sendam-pitch-wallet:${userId}:${network}`)
    .digest('hex').slice(0, 32).toUpperCase();
  const expectedAddress = `DEMO-LOCAL-${network.toUpperCase()}-${suffix}`;
  if (address !== expectedAddress) throw apiError('This legacy address could not be verified as a SendAm-issued demo wallet.', 403);

  const wallet = await store.mutate((state) => {
    const existing = findWallet(state.wallets, address);
    if (existing) return existing;
    if (state.wallets.length >= WALLET_LIMIT) throw apiError(`The demo supports ${WALLET_LIMIT} wallets maximum.`, 409);
    const created = {
      id: crypto.randomUUID(), name: 'WhatsApp demo customer', network,
      networkTitle: NETWORKS[network].title, token, address,
      balance: 0, balances: { [token]: 0 }, createdAt: new Date().toISOString(),
    };
    state.wallets.unshift(created);
    return created;
  });
  return json(res, 200, {
    status: 'success', message: 'legacy SendAm demo wallet registered',
    data: { ...presentWallet(wallet), demo: true }, demo: true,
  });
};

const networks = async (_req, res) => {
  const state = await store.read();
  const walletsRemaining = Math.max(0, WALLET_LIMIT - state.wallets.length);
  const data = Object.entries(NETWORKS).map(([network, item]) => ({
    network,
    title: item.title,
    token: item.symbol,
    assets: NETWORK_ASSETS[network] || [item.symbol],
    status: 1,
    send: 1,
    receive: 1,
    generate: walletsRemaining > 0 ? 1 : 0,
    simulated: true,
  }));
  return json(res, 200, {
    status: 'success',
    message: 'demo networks retrieved',
    data,
    walletsRemaining,
    walletLimit: WALLET_LIMIT,
    demo: true,
  });
};

const createWallet = async (req, res) => {
  const body = await readBody(req);
  const network = String(body.network || '').toLowerCase();
  const asset = NETWORKS[network];
  if (!asset) throw apiError('Unsupported demo network.');

  let customer = body.customer;
  if (typeof customer === 'string') {
    try { customer = JSON.parse(customer); } catch { throw apiError('Customer details must be valid JSON.'); }
  }
  const email = String(customer?.email || '').trim().toLowerCase();
  const firstName = String(customer?.first_name || customer?.firstName || '').trim();
  const lastName = String(customer?.last_name || customer?.lastName || '').trim();
  if (body.source !== 'whatsapp' && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !firstName || !lastName)) {
    throw apiError('Customer email, first name, and last name are required.');
  }

  const created = await store.mutate((state) => {
    if (state.wallets.length >= WALLET_LIMIT) throw apiError(`The demo supports ${WALLET_LIMIT} wallets maximum.`, 409);
    const balance = 0;
    const wallet = {
      id: crypto.randomUUID(),
      // WhatsApp users' submitted details are required by the flow, but only
      // an anonymous label is retained in this pitch service.
      name: body.source === 'whatsapp' ? 'WhatsApp demo customer' : `${firstName} ${lastName}`,
      network,
      networkTitle: asset.title,
      token: asset.symbol,
      address: `DEMO-${network.toUpperCase()}-${crypto.randomBytes(7).toString('hex').toUpperCase()}`,
      balance,
      balances: { [asset.symbol]: balance },
      createdAt: new Date().toISOString(),
    };
    state.wallets.unshift(wallet);
    return wallet;
  });

  return json(res, 201, {
    status: 'success',
    message: 'demo wallet generated successfully',
    data: { address: created.address, wallet: presentWallet(created), demo: true },
    demo: true,
  });
};

const fundWallet = async (req, res) => {
  const body = await readBody(req);
  const address = String(body.address || '').trim();
  if (!address) throw apiError('Choose a SendAm wallet to fund.');

  const result = await store.mutate((state) => {
    const wallet = findWallet(state.wallets, address);
    if (!wallet) throw apiError('Only wallets created in this SendAm preview can be funded.', 403);
    const asset = NETWORKS[wallet.network];
    if (!asset) throw apiError('This wallet network is not supported for preview funding.', 400);

    if (wallet.fundedAt) {
      return { wallet: presentWallet(wallet), fundedNow: false };
    }

    const targetBalance = Number((FUNDING_AMOUNT_USD / asset.usdPrice).toPrecision(8));
    const amount = Math.max(0, Number((targetBalance - Number(wallet.balance || 0)).toPrecision(8)));
    if (amount > 0) {
      wallet.balance = Number((Number(wallet.balance || 0) + amount).toPrecision(8));
      wallet.balances = balancesOf(wallet);
      wallet.balances[wallet.token] = wallet.balance;
      state.transactions.unshift({
        id: crypto.randomUUID(),
        type: 'demo_fund',
        status: 'completed',
        amount,
        token: wallet.token,
        from: 'SendAm Simulated Funding',
        to: wallet.address,
        network: wallet.network,
        createdAt: new Date().toISOString(),
        reference: `DEMO-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
        note: '$100 equivalent one-time simulated funding',
      });
    }
    wallet.fundedAt = new Date().toISOString();
    return { wallet: presentWallet(wallet), fundedNow: amount > 0 };
  });

  return json(res, 200, {
    status: 'success',
    message: result.fundedNow ? 'simulated wallet funded' : 'simulated wallet was already funded',
    data: { ...result.wallet, fundedNow: result.fundedNow, demo: true },
    demo: true,
  });
};

const listWallets = async (_req, res) => {
  const state = await store.read();
  return json(res, 200, { status: 'success', data: state.wallets.map(presentWallet), limit: WALLET_LIMIT, demo: true });
};

const getBalance = async (req, res) => {
  const body = await readBody(req);
  const state = await store.read();
  const wallet = findWallet(state.wallets, body.address);
  if (!wallet) throw apiError('That address is not a SendAm demo wallet. External addresses cannot use demo funds.', 404);
  const result = presentWallet(wallet);
  return json(res, 200, {
    status: 'success',
    message: 'demo balance retrieved',
    data: { address: result.address, token: result.token, balance: result.balance, balances: result.balances, usdValue: result.usdValue, demo: true },
    demo: true,
  });
};

const internalSend = async (req, res) => {
  const body = await readBody(req);
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw apiError('Enter an amount greater than zero.');
  const fromAddress = String(body.from || body.from_address || '').trim();
  const toAddress = String(body.to || '').trim();
  const asset = String(body.asset || '').trim().toUpperCase();
  const idempotencyKey = String(body.idempotencyKey || '').trim();
  const idempotencyHash = idempotencyKey ? crypto.createHash('sha256').update(idempotencyKey).digest('hex') : '';
  if (!fromAddress || !toAddress) throw apiError('Select a SendAm wallet and enter the recipient wallet address.');
  if (fromAddress.toLowerCase() === toAddress.toLowerCase()) throw apiError('Choose a different recipient wallet.');

  const transaction = await store.mutate((state) => {
    const replay = idempotencyHash && state.transactions.find((tx) => tx.idempotencyHash === idempotencyHash);
    if (replay) return replay;
    const sender = findWallet(state.wallets, fromAddress);
    const recipient = findWallet(state.wallets, toAddress);
    if (!sender || !recipient) throw apiError('Transfers only work between wallets created in this SendAm demo.', 403);
    if (sender.network !== recipient.network) {
      throw apiError('Transfers only work between SendAm wallets on the same network.');
    }
    const token = asset || sender.token;
    const senderBalances = balancesOf(sender);
    const recipientBalances = balancesOf(recipient);
    if (!NETWORK_ASSETS[sender.network]?.includes(token)) throw apiError('That asset is not supported on this demo network.');
    const precision = ['BTC', 'ETH', 'BNB', 'LTC', 'SOL'].includes(token) ? 8 : 6;
    const roundedAmount = Number(amount.toFixed(precision));
    if (roundedAmount <= 0 || roundedAmount > Number(senderBalances[token] || 0)) throw apiError(`Insufficient ${token} demo balance.`);
    senderBalances[token] = Number((Number(senderBalances[token]) - roundedAmount).toFixed(precision));
    recipientBalances[token] = Number((Number(recipientBalances[token] || 0) + roundedAmount).toFixed(precision));
    sender.balances = senderBalances;
    recipient.balances = recipientBalances;
    if (sender.token === token) sender.balance = senderBalances[token];
    if (recipient.token === token) recipient.balance = recipientBalances[token];
    const record = {
      id: crypto.randomUUID(),
      type: 'send',
      status: 'completed',
      amount: roundedAmount,
      token,
      from: sender.address,
      to: recipient.address,
      fromName: sender.name,
      toName: recipient.name,
      network: sender.network,
      createdAt: new Date().toISOString(),
      reference: `DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      ...(idempotencyHash ? { idempotencyHash } : {}),
      note: 'Internal SendAm demo transfer',
    };
    state.transactions.unshift(record);
    return record;
  });
  return json(res, 200, { status: 'success', message: 'demo transfer completed inside SendAm', data: { transaction, demo: true } });
};

const swap = async (req, res) => {
  const body = await readBody(req);
  const address = String(body.address || '').trim();
  const fromAsset = String(body.fromAsset || '').trim().toUpperCase();
  const toAsset = String(body.toAsset || '').trim().toUpperCase();
  const amount = Number(body.amount);
  const idempotencyKey = String(body.idempotencyKey || '').trim();
  const idempotencyHash = idempotencyKey ? crypto.createHash('sha256').update(idempotencyKey).digest('hex') : '';
  if (!Number.isFinite(amount) || amount <= 0) throw apiError('Enter a swap amount greater than zero.');
  if (!address || !fromAsset || !toAsset || fromAsset === toAsset) throw apiError('Choose the amount and two different assets to swap.');

  const result = await store.mutate((state) => {
    const replay = idempotencyHash && state.transactions.find((tx) => tx.idempotencyHash === idempotencyHash);
    if (replay) {
      const wallet = findWallet(state.wallets, address);
      return { transaction: replay, wallet: wallet ? presentWallet(wallet) : null };
    }
    const wallet = findWallet(state.wallets, address);
    if (!wallet) throw apiError('Only SendAm preview wallets can swap simulated funds.', 403);
    const assets = NETWORK_ASSETS[wallet.network] || [];
    if (!assets.includes(fromAsset) || !assets.includes(toAsset)) {
      throw apiError(`Swaps on this network are limited to ${assets.join(' and ')}.`);
    }
    const balances = balancesOf(wallet);
    const precision = (token) => ['BTC', 'ETH', 'BNB', 'LTC', 'SOL'].includes(token) ? 8 : 6;
    const input = Number(amount.toFixed(precision(fromAsset)));
    if (input <= 0 || input > Number(balances[fromAsset] || 0)) throw apiError(`Insufficient ${fromAsset} demo balance.`);
    const grossUsd = input * ASSET_USD_PRICE[fromAsset];
    const output = Number((grossUsd * 0.995 / ASSET_USD_PRICE[toAsset]).toFixed(precision(toAsset)));
    if (output <= 0) throw apiError('The swap amount is too small.');
    balances[fromAsset] = Number((Number(balances[fromAsset]) - input).toFixed(precision(fromAsset)));
    balances[toAsset] = Number((Number(balances[toAsset] || 0) + output).toFixed(precision(toAsset)));
    wallet.balances = balances;
    if (wallet.token === fromAsset || wallet.token === toAsset) wallet.balance = balances[wallet.token];
    const transaction = {
      id: crypto.randomUUID(), type: 'swap', status: 'completed', amount: input,
      token: fromAsset, outputAmount: output, outputToken: toAsset,
      from: address, to: address, network: wallet.network, createdAt: new Date().toISOString(),
      reference: `DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      ...(idempotencyHash ? { idempotencyHash } : {}),
      note: 'Simulated internal asset swap; includes illustrative 0.5% fee',
    };
    state.transactions.unshift(transaction);
    return { transaction, wallet: presentWallet(wallet) };
  });
  return json(res, 200, { status: 'success', message: 'simulated swap completed', data: { ...result, demo: true }, demo: true });
};

const history = async (_req, res, url) => {
  const address = String(url.searchParams.get('address') || '').trim();
  const state = await store.read();
  if (address && !findWallet(state.wallets, address)) throw apiError('That address is not a SendAm demo wallet.', 404);
  const transactions = state.transactions.filter((tx) => !address || tx.from.toLowerCase() === address.toLowerCase() || tx.to.toLowerCase() === address.toLowerCase());
  return json(res, 200, { status: 'success', data: transactions.slice(0, 100), demo: true });
};

const prices = async (_req, res) => json(res, 200, {
  status: 'success',
  message: 'illustrative demo prices',
  data: Object.fromEntries(Object.values(NETWORKS).map((item) => [item.symbol.toLowerCase(), item.usdPrice])),
  demo: true,
});

const handle = async (req, res, url) => {
  if (req.method === 'GET' && url.pathname === '/api/wallet-preview/networks') return networks(req, res);
  if (req.method === 'POST' && url.pathname === '/api/wallet-preview/wallets/generate-wallet') return createWallet(req, res);
  if (req.method === 'GET' && url.pathname === '/api/wallet-preview/wallets') return listWallets(req, res);
  if (req.method === 'POST' && url.pathname === '/api/wallet-preview/balances') return getBalance(req, res);
  if (req.method === 'POST' && url.pathname === '/api/wallet-preview/wallets/fund') return fundWallet(req, res);
  if (req.method === 'POST' && url.pathname === '/api/wallet-preview/wallets/import-legacy') return importLegacyWallet(req, res);
  if (req.method === 'POST' && url.pathname === '/api/wallet-preview/wallets/send') return internalSend(req, res);
  if (req.method === 'POST' && url.pathname === '/api/wallet-preview/trade/swap') return swap(req, res);
  if (req.method === 'GET' && url.pathname === '/api/wallet-preview/transactions') return history(req, res, url);
  if (req.method === 'GET' && url.pathname === '/api/wallet-preview/prices') return prices(req, res);
  return null;
};

module.exports = { handle };
