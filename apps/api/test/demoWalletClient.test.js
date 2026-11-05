const { test } = require('node:test');
const assert = require('node:assert/strict');

let response;
let failure;
const stub = (name, exports) => {
  const id = require.resolve(name);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};
stub('axios', async () => {
  if (failure) throw failure;
  return { data: response };
});
stub('../src/config/env', { demoWallet: { baseUrl: 'https://demo.example.test' } });
stub('../src/roqqu/roqqu.client', {});
const client = require('../src/demo/demo-wallet.client');

test('gateway failures and lost responses preserve an uncertain outcome', async () => {
  for (const error of [
    { response: { status: 502 }, message: 'Bad gateway' },
    { response: { status: 503 }, message: 'Unavailable' },
    { code: 'ECONNABORTED', message: 'timeout' },
    { code: 'ECONNRESET', message: 'connection reset' },
  ]) {
    failure = error;
    await assert.rejects(client.transferWallet({}), { code: 'DEMO_SERVICE_UNAVAILABLE' });
  }
});

test('an explicit balance rejection remains a definite service rejection', async () => {
  failure = { response: { status: 400, data: { message: 'Insufficient BTC demo balance.' } } };
  await assert.rejects(client.transferWallet({}), {
    code: 'DEMO_SERVICE_REJECTED',
    message: 'SendAm demo wallet service failed: Insufficient BTC demo balance.',
  });
});

test('an invalid success response cannot be treated as proof that no funds moved', async () => {
  failure = null;
  response = '<html>Gateway error</html>';
  await assert.rejects(client.transferWallet({}), { code: 'DEMO_SERVICE_UNAVAILABLE' });
});

test('a valid demo transaction is returned', async () => {
  failure = null;
  const transaction = { id: 'demo-tx', amount: 0.00001, token: 'BTC' };
  response = { status: 'success', data: { demo: true, transaction } };
  assert.deepEqual(await client.transferWallet({}), transaction);
});
