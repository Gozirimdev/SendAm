const { test } = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/test';
process.env.PIN_PEPPER = 'test-pepper';

const stubModule = (path, stub) => {
  const resolved = require.resolve(path);
  delete require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: stub };
};

const loadSendService = ({ prismaStub, executePaymentStub, sendTransferEmailStub = async () => {} }) => {
  delete require.cache[require.resolve('../src/config/env')];
  stubModule('../src/common/prisma', prismaStub);
  stubModule('../src/payment/payment.orchestrator', { executePayment: executePaymentStub });
  stubModule('../src/services/email.service', { sendTransferEmail: sendTransferEmailStub });
  delete require.cache[require.resolve('../src/whatsapp/send.service')];
  return require('../src/whatsapp/send.service');
};

const { hashPin } = require('../src/compliance/pin.service');
const PIN_HASH = hashPin('1234');

const buildUser = (overrides = {}) => ({
  id: 'u1',
  phoneNumber: '+2348000000000',
  pinHash: PIN_HASH,
  pendingSend: {
    amount: '5',
    asset: 'USDC',
    destination: '0x1111111111111111111111111111111111111111',
    alias: 'Ada',
    routeType: 'domestic',
    requestedAt: new Date(),
    pinAttempts: 0,
  },
  ...overrides,
});

const prismaFor = (user, sink = {}) => ({
  user: {
    findUnique: async () => user,
    update: async (args) => {
      sink.update = args;
      return { ...user, ...args.data };
    },
  },
});

test('completed transfers email both parties; pending and failed transfers do not', async () => {
  for (const status of ['success', 'pending', 'failed']) {
    const user = buildUser({ email: 'sender@example.com' });
    user.pendingSend.recipientUserId = 'recipient';
    const prisma = prismaFor(user);
    prisma.user.findUnique = async ({ where }) => where.id === 'recipient'
      ? { id: 'recipient', email: 'recipient@example.com' } : user;
    const emails = [];
    const service = loadSendService({ prismaStub: prisma,
      executePaymentStub: async () => ({ transaction: { id: 'tx1', status }, receipt: { transactionId: 'tx1' } }),
      sendTransferEmailStub: async args => { emails.push(args); },
    });
    await service.confirmPendingSend({ user, pin: '1234' });
    assert.equal(emails.length, status === 'success' ? 2 : 0);
    if (status === 'success') assert.deepEqual(emails.map(e => e.email).sort(), ['recipient@example.com', 'sender@example.com']);
  }
});

test('email failure cannot report a completed transfer as failed', async () => {
  const user = buildUser();
  const service = loadSendService({ prismaStub: prismaFor(user),
    executePaymentStub: async () => ({ transaction: { id: 'tx1', status: 'success' }, receipt: { transactionId: 'tx1' } }),
    sendTransferEmailStub: async () => { throw new Error('email unavailable'); },
  });
  assert.equal((await service.confirmPendingSend({ user, pin: '1234' })).status, 'sent');
});

test('an unavailable demo service does not claim nothing moved or invite a retry', async () => {
  const user = buildUser();
  const service = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => {
      throw Object.assign(new Error('gateway at https://private-service'), { code: 'DEMO_SERVICE_UNAVAILABLE' });
    },
  });
  const result = await service.confirmPendingSend({ user, pin: '1234' });
  assert.match(result.message, /could not confirm the outcome/);
  assert.match(result.message, /balance and transaction history/);
  assert.doesNotMatch(result.message, /nothing|try again|private-service/i);
});

test('a correct PIN executes the payment and reports the receipt', async () => {
  const user = buildUser();
  const sink = {};
  const sendService = loadSendService({
    prismaStub: prismaFor(user, sink),
    executePaymentStub: async () => ({
      transaction: { id: 'tx1', status: 'success' },
      receipt: { transactionId: 'tx1', receiptUrl: 'https://explorer/tx/0xabc' },
    }),
  });

  const result = await sendService.confirmPendingSend({ user, pin: '1234' });
  assert.equal(result.status, 'sent');
  assert.match(result.message, /Sent 5 USDC to Ada/);
  assert.match(result.message, /tx1/);
  // Cleared before execution so a failure can't strand the user in PIN state.
  assert.equal(sink.update.data.pendingSend, null);
});

// The original bug: executePayment threw (KYC, invalid address, RPC down) and
// the throw escaped all the way out of the job, so the user got nothing at all.
test('an execution failure returns a user-facing message instead of throwing', async () => {
  const user = buildUser();
  const sendService = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => {
      throw new Error('KYC approval is required before sending money.');
    },
  });

  const result = await sendService.confirmPendingSend({ user, pin: '1234' });
  assert.equal(result.status, 'failed');
  assert.match(result.message, /isn't verified/);
  // Never leaks the raw error to the user.
  assert.doesNotMatch(result.message, /KYC approval is required/);
});

test('an unrecognised execution failure still produces a safe reply', async () => {
  const user = buildUser();
  const sendService = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => {
      throw new Error('connect ECONNREFUSED 10.0.0.1:8545 at https://rpc.internal/key-abc');
    },
  });

  const result = await sendService.confirmPendingSend({ user, pin: '1234' });
  assert.equal(result.status, 'failed');
  assert.ok(result.message.length > 0);
  assert.doesNotMatch(result.message, /rpc\.internal|ECONNREFUSED/);
});

// "No USDC to send" and "no ETH to pay gas with" need completely different
// actions from the user. On-chain they are only distinguishable by a revert
// string after the fact, so the orchestrator's preflight labels them and these
// must never collapse into one message.
test('an empty token balance and an empty gas balance produce different messages', async () => {
  const user = buildUser();

  const tokenSvc = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => {
      throw new Error('INSUFFICIENT_TOKEN_BALANCE: wallet holds 0.0 USDC, needs 5 USDC');
    },
  });
  const tokenResult = await tokenSvc.confirmPendingSend({ user, pin: '1234' });

  const gasSvc = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => {
      throw new Error('INSUFFICIENT_GAS_BALANCE: wallet holds 0.0 ETH, needs 0.0000001 ETH');
    },
  });
  const gasResult = await gasSvc.confirmPendingSend({ user, pin: '1234' });

  assert.notEqual(tokenResult.message, gasResult.message);

  // The token message names the asset and quotes the user's own figures.
  assert.match(tokenResult.message, /USDC/);
  assert.match(tokenResult.message, /holds 0\.0/);
  assert.match(tokenResult.message, /5/);

  // The gas message names the gas token and must not tell the user to add USDC.
  assert.match(gasResult.message, /ETH/);
  assert.match(gasResult.message, /network fee/);
  assert.doesNotMatch(gasResult.message, /LSK/);

  // Neither leaks the internal error code.
  assert.doesNotMatch(tokenResult.message, /INSUFFICIENT_/);
  assert.doesNotMatch(gasResult.message, /INSUFFICIENT_/);
});

// Balances can change between the preflight and the send, so the raw revert
// strings still need distinct handling.
test('post-preflight revert strings are still told apart', async () => {
  const user = buildUser();

  const gasSvc = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => {
      throw new Error('insufficient funds for intrinsic transaction cost');
    },
  });
  const gasResult = await gasSvc.confirmPendingSend({ user, pin: '1234' });
  assert.match(gasResult.message, /network fee/);

  const tokenSvc = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => {
      throw new Error('execution reverted: ERC20: transfer amount exceeds balance');
    },
  });
  const tokenResult = await tokenSvc.confirmPendingSend({ user, pin: '1234' });
  assert.doesNotMatch(tokenResult.message, /network fee/);
  assert.match(tokenResult.message, /Nothing was sent/);
});

test('a wrong PIN burns an attempt and reports the tries left', async () => {
  const user = buildUser();
  const sink = {};
  const sendService = loadSendService({
    prismaStub: prismaFor(user, sink),
    executePaymentStub: async () => assert.fail('must not execute on a wrong PIN'),
  });

  const result = await sendService.confirmPendingSend({ user, pin: '9999' });
  assert.equal(result.status, 'wrong_pin');
  assert.match(result.message, /2 tries left/);
  assert.equal(sink.update.data.pendingSend.pinAttempts, 1);
});

test('the final wrong attempt cancels the payment outright', async () => {
  const user = buildUser({
    pendingSend: { ...buildUser().pendingSend, pinAttempts: 2 },
  });
  const sink = {};
  const sendService = loadSendService({
    prismaStub: prismaFor(user, sink),
    executePaymentStub: async () => assert.fail('must not execute on a wrong PIN'),
  });

  const result = await sendService.confirmPendingSend({ user, pin: '9999' });
  assert.equal(result.status, 'locked_out');
  assert.equal(sink.update.data.pendingSend, null);
});

// hashPin throws on anything that isn't 4-6 digits; this used to escape and
// kill the job before the user's PIN was ever checked.
test('a malformed PIN is rejected without throwing and without burning an attempt', async () => {
  const user = buildUser();
  const sink = {};
  const sendService = loadSendService({
    prismaStub: prismaFor(user, sink),
    executePaymentStub: async () => assert.fail('must not execute'),
  });

  for (const bad of ['', '12', 'abcd', '1234567', null]) {
    const result = await sendService.confirmPendingSend({ user, pin: bad });
    assert.equal(result.status, 'malformed_pin', `for ${JSON.stringify(bad)}`);
  }
  assert.equal(sink.update, undefined);
});

test('an expired pending send is cleared and reported, not executed', async () => {
  const user = buildUser({
    pendingSend: {
      ...buildUser().pendingSend,
      requestedAt: new Date(Date.now() - 11 * 60 * 1000),
    },
  });
  const sink = {};
  const sendService = loadSendService({
    prismaStub: prismaFor(user, sink),
    executePaymentStub: async () => assert.fail('must not execute an expired send'),
  });

  const result = await sendService.confirmPendingSend({ user, pin: '1234' });
  assert.equal(result.status, 'expired');
  assert.equal(sink.update.data.pendingSend, null);
});

test('a user with no PIN set is told to finish setup rather than looped', async () => {
  const user = buildUser({ pinHash: null });
  const sendService = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => assert.fail('must not execute'),
  });

  const result = await sendService.confirmPendingSend({ user, pin: '1234' });
  assert.equal(result.status, 'failed');
  assert.match(result.message, /haven't set a payment PIN/);
});

test('confirming with no pending send is a no-op, not a crash', async () => {
  const user = buildUser({ pendingSend: null });
  const sendService = loadSendService({
    prismaStub: prismaFor(user),
    executePaymentStub: async () => assert.fail('must not execute'),
  });

  const result = await sendService.confirmPendingSend({ user, pin: '1234' });
  assert.equal(result.status, 'no_pending');
});
