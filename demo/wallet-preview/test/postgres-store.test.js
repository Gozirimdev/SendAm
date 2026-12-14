const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Pool } = require('pg');
const { createPostgresStore } = require('../api/postgres-store');

test('ledger persists across connections, serializes writes, and rolls back failures', {
  skip: !process.env.DEMO_TEST_DATABASE_URL,
}, async () => {
  const connectionString = process.env.DEMO_TEST_DATABASE_URL;
  const schema = `demo_test_${randomBytes(8).toString('hex')}`;
  const admin = new Pool({ connectionString });
  const pools = [];
  const connect = () => {
    const pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
    pools.push(pool);
    return createPostgresStore(pool);
  };
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    const first = connect();
    await first.mutate(state => {
      state.wallets.push({ address: 'DEMO-TEST', balance: 100 });
    });
    const second = connect();
    assert.equal((await second.read()).wallets[0].balance, 100);
    await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? first : second).mutate(state => {
      state.wallets[0].balance -= 1;
      state.transactions.push({ id: i });
    })));
    assert.equal((await second.read()).wallets[0].balance, 90);
    await assert.rejects(first.mutate(state => {
      state.wallets[0].balance = 0;
      throw new Error('abort payment');
    }), /abort payment/);
    const applyOnce = state => {
      if (state.transactions.some(tx => tx.id === 'once')) return;
      state.wallets[0].balance -= 5;
      state.transactions.push({ id: 'once' });
    };
    await Promise.all([first.mutate(applyOnce), second.mutate(applyOnce)]);
    await Promise.all(pools.splice(0).map(pool => pool.end()));
    const restarted = connect();
    const saved = await restarted.read();
    assert.equal(saved.wallets[0].balance, 85);
    assert.equal(saved.transactions.length, 11);
  } finally {
    await Promise.all(pools.map(pool => pool.end()));
    // Only the randomly generated test schema is removed, never app tables.
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});
