const fs = require('node:fs/promises');
const path = require('node:path');

// Configure DEMO_DATA_DIR to a mounted persistent disk in hosted deployments.
// Render's service filesystem is otherwise reset on deploy/restart, which
// would orphan saved wallet addresses and lose one-time funding records.
const DATA_DIR = process.env.DEMO_DATA_DIR || path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'wallets.json');
let mutationQueue = Promise.resolve();

const load = async () => {
  try {
    const parsed = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
    // Keep only legacy fake addresses if upgrading from the earlier pitch demo.
    // Real blockchain addresses are deliberately excluded from this local simulator.
    if (Array.isArray(parsed)) {
      const wallets = parsed.filter((wallet) => String(wallet.address || '').startsWith('DEMO-')).map((wallet) => ({
        id: wallet.id,
        name: wallet.name,
        email: '',
        network: wallet.network,
        networkTitle: wallet.networkLabel || wallet.network,
        token: wallet.symbol,
        address: wallet.address,
        balance: Number(wallet.demoBalanceAmount || 0),
        createdAt: wallet.createdAt || new Date().toISOString(),
      }));
      const transactions = wallets.filter((wallet) => wallet.balance > 0).map((wallet) => ({
        id: `legacy-credit-${wallet.id}`,
        type: 'demo_credit',
        status: 'completed',
        amount: wallet.balance,
        token: wallet.token,
        from: 'SendAm Demo Reserve',
        to: wallet.address,
        network: wallet.network,
        createdAt: wallet.createdAt,
        reference: 'DEMO-LEGACY-CREDIT',
        note: '$50 simulated starting credit',
      }));
      return { wallets, transactions };
    }
    return {
      wallets: Array.isArray(parsed.wallets) ? parsed.wallets : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    };
  } catch (error) {
    if (error.code === 'ENOENT') return { wallets: [], transactions: [] };
    throw error;
  }
};

const persist = async (state) => {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const temporaryFile = `${DATA_FILE}.${process.pid}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(state, null, 2), { mode: 0o600 });
  await fs.rename(temporaryFile, DATA_FILE);
};

const read = () => load();

const mutate = (callback) => {
  const operation = mutationQueue.then(async () => {
    const state = await load();
    const result = await callback(state);
    await persist(state);
    return result;
  });
  mutationQueue = operation.then(() => undefined, () => undefined);
  return operation;
};

if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  const { createPostgresStore } = require('./postgres-store');
  module.exports = createPostgresStore(new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 10000,
    statement_timeout: 15000,
  }));
} else {
  if (process.env.RENDER_SERVICE_ID && !process.env.DEMO_DATA_DIR) {
    throw new Error('Set DATABASE_URL for durable demo storage, or DEMO_DATA_DIR to a mounted persistent disk.');
  }
  module.exports = { read, mutate };
}
