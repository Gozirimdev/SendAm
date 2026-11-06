const custody = require('../custody/custody.client');
const lisk = require('../chain/lisk.reader');
const roqqu = require('../roqqu/roqqu.client');
const demoWallet = require('../demo/demo-wallet.client');
const { writeAuditLog } = require('../common/audit.service');
const prisma = require('../common/prisma');
const { withIdAlias, withIdAliases } = require('../common/records');
const { sendWalletCreatedEmail } = require('../services/email.service');

// Wallet provisioning and movement, as seen from the public API.
//
// This process does not generate keys, hold keys, or sign anything — every one
// of those steps happens in sendam-custody, behind an HMAC boundary. What lives
// here is the mapping from a SendAm user to an address, the read paths (which
// only ever touch public chain data), and the audit trail.

const createOrGetWallet = async ({ user, phoneNumber, chain, provider = 'custody', roqquNetwork, roqquCustomer, demoNetwork, demoCustomer, asset }) => {
  let owner = user;
  if (!owner) {
    owner = await prisma.user.findUnique({ where: { phoneNumber } });
    if (!owner) owner = await prisma.user.create({ data: { phoneNumber } });
  }

  const existing = await prisma.wallet.findUnique({ where: { userId: owner.id } });
  if (existing) return withIdAlias(existing);
  if (!['roqqu', 'demo'].includes(provider) && !chain) {
    throw new Error('Choose a supported wallet network before creating a new wallet.');
  }

  // Roqqu RAS wallet generation has no documented idempotency key. Serialize
  // first-time provisioning per user so double taps do not create duplicates.
  let createdNow = false;
  const wallet = await prisma.$transaction(async (tx) => {
    // pg_advisory_xact_lock returns PostgreSQL `void`, which Prisma cannot
    // deserialize from $queryRaw. Cast it to a supported scalar while still
    // acquiring the transaction-scoped lock before provisioning the address.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${owner.id}))::text AS lock_result`;
    const raced = await tx.wallet.findUnique({ where: { userId: owner.id } });
    if (raced) return raced;

    if (provider === 'demo') {
      const demoWalletCount = await tx.wallet.count({ where: { provider: 'demo' } });
      if (demoWalletCount >= 100) throw new Error('The SendAm wallet preview is limited to 100 wallets.');
    }

    let address;
    let providerWalletId;
    let savedProvider = provider;
    let savedChain = chain;
    let network = asset ? `${chain}:${String(asset).toLowerCase()}` : chain;
    let supportedChains = [chain];

    if (provider === 'roqqu') {
      const generated = await roqqu.generateWallet({ network: roqquNetwork, customer: roqquCustomer });
      address = generated.address;
      providerWalletId = generated.address;
      savedChain = generated.chain;
      network = `roqqu:${generated.network}:${generated.asset.toLowerCase()}`;
      supportedChains = [savedChain];
    } else if (provider === 'demo') {
      const generated = await demoWallet.generateWallet({ network: demoNetwork, customer: demoCustomer, userId: owner.id });
      address = generated.address;
      providerWalletId = generated.address;
      savedChain = generated.chain;
      network = `demo:${generated.network}:${generated.asset.toLowerCase()}`;
      supportedChains = [savedChain];
    } else {
      const custodied = await custody.createWallet({ ref: owner.id, chain });
      if (String(custodied.chain || '').toLowerCase() !== String(chain).toLowerCase()) {
        throw new Error(`Wallet provider did not confirm the requested ${chain} network.`);
      }
      address = custodied.address;
      providerWalletId = custodied.ref;
      savedProvider = 'custody';
      network = 'custody';
    }

    const created = await tx.wallet.create({
      data: {
        userId: owner.id,
        phoneNumber: owner.phoneNumber,
        provider: savedProvider,
        providerWalletId,
        address,
        publicKey: address,
        primaryChain: savedChain,
        supportedChains,
        network,
      },
    });
    const email = (demoCustomer || roqquCustomer)?.email;
    await tx.user.update({ where: { id: owner.id }, data: {
      walletId: created.id,
      ...(email ? { email: String(email).trim().toLowerCase() } : {}),
    } });
    createdNow = true;
    return created;
  }, { maxWait: 10000, timeout: 25000 });

  if (createdNow && (wallet.provider === 'roqqu' || wallet.provider === 'custody' || wallet.provider === 'demo')) {
    await writeAuditLog({
      actorType: 'system',
      actorId: String(owner.id),
      action: 'wallet.created',
      entityType: 'Wallet',
      entityId: String(wallet.id),
      metadata: { provider: wallet.provider, address: wallet.address, chain: wallet.primaryChain },
    });
  }
  // Send only after the wallet transaction commits. Existing-wallet lookups
  // and concurrent provisioning requests must not resend the welcome email.
  if (createdNow) {
    await sendWalletCreatedEmail({ wallet, customer: demoCustomer || roqquCustomer });
  }
  return withIdAlias(wallet);
};

const getWalletByPhoneNumber = async (phoneNumber) => {
  const wallet = await prisma.wallet.findFirst({ where: { phoneNumber } });
  return withIdAlias(wallet);
};

const addressOf = (wallet) => wallet.address || wallet.publicKey;
const requireLiskWallet = (wallet) => {
  if (wallet?.primaryChain !== 'lisk') {
    throw new Error('Balance reads and transfers are not enabled for this wallet network.');
  }
};

const balance = async ({ wallet }) => {
  requireLiskWallet(wallet);
  return lisk.getBalance({ address: addressOf(wallet) });
};

// All tokens the wallet holds (native + ERC-20), for the multi-token balance view.
const tokenBalances = async ({ wallet, limit }) => {
  requireLiskWallet(wallet);
  return lisk.getTokenBalances({ address: addressOf(wallet), limit });
};

// Confirms a transfer can actually succeed before it is submitted — separately
// checking the token balance and the native balance that pays for gas. Runs
// locally against public chain data; custody is only asked once the answer is
// yes, so a doomed send never consumes an idempotency key.
const preflightSend = async ({ wallet, destination, amount, tokenAddress }) => {
  requireLiskWallet(wallet);
  return lisk.preflightTransfer({
    fromAddress: addressOf(wallet),
    destination,
    amount,
    tokenAddress,
  });
};

// `idempotencyKey` is not optional: custody requires one on every transfer so a
// replayed request cannot become a double spend. Callers pass the Transaction
// row's id — one payment, one key.
const sendToken = async ({ wallet, destination, amount, tokenAddress, idempotencyKey }) => {
  requireLiskWallet(wallet);
  const result = await custody.transfer({
    from: addressOf(wallet),
    to: destination,
    amount,
    tokenAddress,
    idempotencyKey,
  });
  // Callers read `transactionHash`; custody speaks `txHash`. Normalise here so
  // the rest of the codebase keeps the field name it already uses.
  return { transactionHash: result.txHash, explorerUrl: result.explorerUrl };
};

const transactionHistory = async ({ userId }) => {
  const history = await prisma.transaction.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return withIdAliases(history);
};

module.exports = {
  createOrGetWallet,
  getWalletByPhoneNumber,
  balance,
  tokenBalances,
  preflightSend,
  sendToken,
  transactionHistory,
};
