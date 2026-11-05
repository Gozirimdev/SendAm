const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'wallets.json');
const HOST = process.env.DEMO_HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 4178;
const MODE = String(process.env.ROQQU_DEMO_MODE || 'demo').toLowerCase() === 'live' ? 'live' : 'demo';
const ROQQU_MODE = String(process.env.ROQQU_MODE || 'test').toLowerCase() === 'live' ? 'live' : 'test';
const ROQQU_BASE_URL = 'https://service.roqqu.com/v1';
const MAX_WALLETS = 20;
const MAX_BODY_BYTES = 8_000;
let walletCreationQueue = Promise.resolve();

const NETWORKS = {
  bitcoin: { label: 'Bitcoin', symbol: 'BTC', usdPrice: 100_000 },
  erc20: { label: 'Ethereum (ERC-20)', symbol: 'ETH', usdPrice: 2_500 },
  bep20: { label: 'BNB Smart Chain (BEP-20)', symbol: 'USDT', usdPrice: 1 },
  trc20: { label: 'TRON (TRC-20)', symbol: 'USDT', usdPrice: 1 },
  litecoin: { label: 'Litecoin', symbol: 'LTC', usdPrice: 100 },
  dogecoin: { label: 'Dogecoin', symbol: 'DOGE', usdPrice: 0.25 },
  ripple: { label: 'XRP', symbol: 'XRP', usdPrice: 2.5 },
  solana: { label: 'Solana', symbol: 'SOL', usdPrice: 150 },
  base: { label: 'Base', symbol: 'USDC', usdPrice: 1 },
};

const sendJson = (res, status, payload) => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(payload));
};

const loadWallets = async () => {
  try {
    const parsed = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
};

const saveWallets = async (wallets) => {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const temporaryFile = `${DATA_FILE}.${process.pid}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(wallets, null, 2), { mode: 0o600 });
  await fs.rename(temporaryFile, DATA_FILE);
};

const readJson = async (req) => {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  }
  try {
    return JSON.parse(body || '{}');
  } catch {
    throw Object.assign(new Error('Please send valid JSON.'), { status: 400 });
  }
};

const cleanCustomer = (input) => {
  const firstName = String(input.firstName || '').trim();
  const lastName = String(input.lastName || '').trim();
  const email = String(input.email || '').trim().toLowerCase();
  if (!firstName || !lastName || firstName.length > 80 || lastName.length > 80) {
    throw Object.assign(new Error('Enter a first and last name.'), { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw Object.assign(new Error('Enter a valid email address.'), { status: 400 });
  }
  return { firstName, lastName, email };
};

const createRoqquAddress = async ({ network, customer }) => {
  const apiKey = String(process.env.ROQQU_API_KEY || '').trim();
  if (!apiKey) throw Object.assign(new Error('Live Roqqu mode needs ROQQU_API_KEY in this demo folder’s .env file.'), { status: 503 });
  const authHeader = ROQQU_MODE === 'live' ? 'x-api-key' : 'x-staging-api-key';
  const response = await fetch(`${ROQQU_BASE_URL}/wallets/generate-wallet`, {
    method: 'POST',
    headers: {
      [authHeader]: apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      network,
      customer: JSON.stringify({
        email: customer.email,
        first_name: customer.firstName,
        last_name: customer.lastName,
      }),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw Object.assign(new Error(`Roqqu returned a non-JSON response (HTTP ${response.status}). Its server may be challenging this request.`), { status: 502 });
  }
  const result = await response.json();
  if (!response.ok || result.status !== 'success' || !result.data?.address) {
    throw Object.assign(new Error(result.message || `Roqqu wallet request failed (HTTP ${response.status}).`), { status: 502 });
  }
  return result.data.address;
};

const createWallet = async (body) => {
  const network = String(body.network || '').toLowerCase();
  const asset = NETWORKS[network];
  if (!asset) throw Object.assign(new Error('Choose a supported network.'), { status: 400 });
  const customer = cleanCustomer(body);
  const wallets = await loadWallets();
  if (wallets.length >= MAX_WALLETS) {
    throw Object.assign(new Error(`The pitch demo is full (${MAX_WALLETS} wallets maximum).`), { status: 409 });
  }

  let address;
  if (MODE === 'live') {
    address = await createRoqquAddress({ network, customer });
  } else {
    // This intentionally is not a blockchain address and cannot receive funds.
    address = `DEMO-${network.toUpperCase()}-${crypto.randomBytes(7).toString('hex').toUpperCase()}`;
  }

  const tokenAmount = 50 / asset.usdPrice;
  const wallet = {
    id: crypto.randomUUID(),
    name: `${customer.firstName} ${customer.lastName}`,
    network,
    networkLabel: asset.label,
    symbol: asset.symbol,
    address,
    demoBalanceUsd: 50,
    demoBalanceAmount: Number(tokenAmount.toPrecision(8)),
    createdAt: new Date().toISOString(),
    addressMode: MODE,
  };
  wallets.unshift(wallet);
  await saveWallets(wallets);
  return wallet;
};

const createWalletInOrder = (body) => {
  const creation = walletCreationQueue.then(() => createWallet(body));
  walletCreationQueue = creation.then(() => undefined, () => undefined);
  return creation;
};

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const serveStatic = async (pathname, res) => {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(ROOT, `.${requested}`);
  if (!resolved.startsWith(`${ROOT}${path.sep}`)) return sendJson(res, 404, { error: 'Not found.' });
  try {
    const data = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': contentTypes[path.extname(resolved)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    sendJson(res, 404, { error: 'Not found.' });
  }
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (req.method === 'GET' && url.pathname === '/api/status') {
      const wallets = await loadWallets();
      return sendJson(res, 200, {
        mode: MODE,
        roqquMode: ROQQU_MODE,
        count: wallets.length,
        limit: MAX_WALLETS,
        networks: Object.entries(NETWORKS).map(([network, details]) => ({ network, ...details })),
      });
    }
    if (req.method === 'GET' && url.pathname === '/api/wallets') {
      return sendJson(res, 200, { wallets: await loadWallets(), limit: MAX_WALLETS });
    }
    if (req.method === 'POST' && url.pathname === '/api/wallets') {
      return sendJson(res, 201, { wallet: await createWalletInOrder(await readJson(req)) });
    }
    if (req.method === 'POST' && url.pathname === '/api/transfers') {
      return sendJson(res, 403, { error: 'Transfers are disabled in the pitch demo. No funds can be sent.' });
    }
    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) return await serveStatic(url.pathname, res);
    return sendJson(res, 404, { error: 'Not found.' });
  } catch (error) {
    const status = Number(error.status) || 500;
    if (status >= 500) console.error(`[pitch-demo] ${error.message}`);
    return sendJson(res, status, { error: error.message || 'Something went wrong.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SendAm Roqqu pitch demo running at http://${HOST}:${PORT}`);
  console.log(`Address mode: ${MODE === 'live' ? `Roqqu ${ROQQU_MODE}` : 'simulated demo addresses'}`);
  console.log(`Wallet creation limit: ${MAX_WALLETS}`);
});
