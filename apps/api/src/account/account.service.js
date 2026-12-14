const privy = require('../privy/privy.client');
const demoWallet = require('../demo/demo-wallet.client');
const { writeAuditLog } = require('../common/audit.service');
const prisma = require('../common/prisma');
const { withIdAlias, withIdAliases } = require('../common/records');
const { sendWalletCreatedEmail } = require('../services/email.service');

// Wallet key creation stays with the configured provider. This service stores
// provider IDs and public addresses and never handles private key material.

const createOrGetWallet = async ({ user, phoneNumber, chain = 'ethereum', provider = 'privy', demoNetwork, demoCustomer, asset }) => {
  let owner = user;
  if (!owner) {
    owner = await prisma.user.findUnique({ where: { phoneNumber } });
    if (!owner) owner = await prisma.user.create({ data: { phoneNumber } });
  }

  const existing = await prisma.wallet.findUnique({ where: { userId: owner.id } });
  if (existing) {
    if (!['privy', 'demo'].includes(existing.provider)) {
      throw new Error('This account has an older wallet that is not supported. Contact SendAm support to migrate it.');
    }
    return withIdAlias(existing);
  }

  // Serialize first-time provisioning per user so double taps do not create
  // duplicate provider wallets.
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

    if (provider === 'privy') {
      const generated = await privy.createWallet({ ref: owner.id, chain });
      address = generated.address;
      providerWalletId = generated.id;
      savedChain = generated.chain;
      network = 'privy';
      supportedChains = [savedChain];
    } else if (provider === 'demo') {
      const generated = await demoWallet.generateWallet({ network: demoNetwork, customer: demoCustomer, userId: owner.id });
      address = generated.address;
      providerWalletId = generated.address;
      savedChain = generated.chain;
      network = `demo:${generated.network}:${generated.asset.toLowerCase()}`;
      supportedChains = [savedChain];
    } else {
      throw new Error(`Unsupported wallet provider: ${provider}.`);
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
    const email = demoCustomer?.email;
    await tx.user.update({ where: { id: owner.id }, data: {
      walletId: created.id,
      ...(email ? { email: String(email).trim().toLowerCase() } : {}),
    } });
    createdNow = true;
    return created;
  }, { maxWait: 10000, timeout: 25000 });

  if (createdNow && ['privy', 'demo'].includes(wallet.provider)) {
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
    await sendWalletCreatedEmail({ wallet, customer: demoCustomer });
  }
  return withIdAlias(wallet);
};

const getWalletByPhoneNumber = async (phoneNumber) => {
  const wallet = await prisma.wallet.findFirst({ where: { phoneNumber } });
  return withIdAlias(wallet);
};

const walletOperationsUnavailable = () => {
  throw new Error('Balance reads and live transfers are not enabled for this wallet yet.');
};

const balance = async () => walletOperationsUnavailable();

const tokenBalances = async () => walletOperationsUnavailable();

const preflightSend = async () => walletOperationsUnavailable();

const sendToken = async () => walletOperationsUnavailable();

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
