const { test } = require('node:test');
const assert = require('node:assert/strict');
const stub = (name, exports) => {
  const id = require.resolve(name);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};
let calls = [];
let fail = false;
const config = { email: { apiKey: 'test-key', from: 'SendAm <hello@example.com>' } };
stub('../src/config/env', config);
stub('../src/utils/logger', { warn: () => {} });
stub('axios', { post: async (...args) => {
  calls.push(args);
  if (fail) throw new Error('unavailable');
  return { data: { id: 'email-1' } };
} });
const { sendWalletCreatedEmail, sendTransferEmail } = require('../src/services/email.service');
const wallet = { id: 'wallet-1', provider: 'demo', address: 'DEMO-BTC-1', network: 'demo:bitcoin:btc' };
const customer = { email: 'user@example.com' };

test('wallet email includes demo disclosure and uses a stable idempotency key', async () => {
  calls = [];
  assert.equal((await sendWalletCreatedEmail({ wallet, customer })).status, 'accepted');
  assert.deepEqual(calls[0][1].to, ['user@example.com']);
  assert.match(calls[0][1].text, /simulated funds only/);
  assert.match(calls[0][1].text, /DEMO-BTC-1/);
  assert.equal(calls[0][2].headers['Idempotency-Key'], 'wallet-created/wallet-1');
});
test('missing email or configuration never makes an outbound request', async () => {
  calls = [];
  assert.equal((await sendWalletCreatedEmail({ wallet })).status, 'no_email');
  config.email.apiKey = '';
  assert.equal((await sendWalletCreatedEmail({ wallet, customer })).status, 'not_configured');
  config.email.apiKey = 'test-key';
  assert.equal(calls.length, 0);
});
test('email provider failure does not throw into wallet creation', async () => {
  fail = true;
  assert.equal((await sendWalletCreatedEmail({ wallet, customer })).status, 'failed');
  fail = false;
});

test('sender and recipient emails have separate keys and simulated amounts', async () => {
  calls = [];
  for (const direction of ['sent', 'received']) {
    await sendTransferEmail({ email: customer.email, transactionId: 'tx1', amount: '0.00001', asset: 'BTC', direction, demo: true });
  }
  assert.equal(calls.length, 2);
  assert.match(calls[0][1].text, /You sent 0.00001 BTC/);
  assert.match(calls[1][1].text, /You received 0.00001 BTC/);
  assert.match(calls[1][1].text, /simulated/);
  assert.notEqual(calls[0][2].headers['Idempotency-Key'], calls[1][2].headers['Idempotency-Key']);
});

test('creation sends after commit; existing and raced wallets do not send', async () => {
  let existing = null;
  let raced = null;
  let committed = false;
  const notifications = [];
  const tx = {
    $queryRaw: async () => [],
    wallet: { findUnique: async () => raced, count: async () => 0, create: async () => wallet },
    user: { update: async () => ({}) },
  };
  stub('../src/common/prisma', {
    wallet: { findUnique: async () => existing },
    $transaction: async callback => { const result = await callback(tx); committed = true; return result; },
  });
  stub('../src/common/audit.service', { writeAuditLog: async () => {} });
  stub('../src/custody/custody.client', {});
  stub('../src/chain/lisk.reader', {});
  stub('../src/roqqu/roqqu.client', {});
  stub('../src/demo/demo-wallet.client', { generateWallet: async () => ({ address: wallet.address, network: 'bitcoin', asset: 'BTC', chain: 'bitcoin' }) });
  stub('../src/services/email.service', { sendWalletCreatedEmail: async args => { assert.equal(committed, true); notifications.push(args); } });
  const { createOrGetWallet } = require('../src/account/account.service');
  const args = { user: { id: 'u1' }, provider: 'demo', demoNetwork: 'bitcoin', demoCustomer: customer };
  await createOrGetWallet(args);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].customer.email, customer.email);
  existing = wallet;
  await createOrGetWallet(args);
  existing = null;
  raced = wallet;
  await createOrGetWallet(args);
  assert.equal(notifications.length, 1);
});
