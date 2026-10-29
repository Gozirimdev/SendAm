const walletService = require('../../account/account.service');
const { tokenToNaira } = require('../../pricing/pricing.service');
const prisma = require('../../common/prisma');

const getBalance = {
  name: 'get_balance',
  description: 'Retrieve the current balance of the user\'s wallet across all supported assets. Use this when the user asks about their balance or how much money they have.',
  parameters: {},
  required: [],

  validate(args) {
    return { valid: true };
  },

  async execute(args, context) {
    const { user } = context;

    if (!user) {
      return {
        success: false,
        error: 'User not authenticated',
      };
    }

    try {
      const wallet = await walletService.createOrGetWallet({ user });
      const balances = await walletService.tokenBalances({ wallet, limit: 10 });

      // Enrich with naira conversions
      const enriched = await Promise.all(
        balances.map(async (bal) => {
          const naira = await tokenToNaira(bal.symbol, bal.amount);
          return {
            asset: bal.symbol,
            amount: bal.amount,
            naira,
          };
        })
      );

      // Filter out zero balances for cleaner display
      const nonZero = enriched.filter(b => Number(b.amount) > 0);

      return {
        success: true,
        balances: nonZero.length > 0 ? nonZero : enriched.slice(0, 1), // Show at least one asset
        wallet: {
          address: wallet.address,
          network: wallet.primaryChain,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to retrieve balance: ${error.message}`,
      };
    }
  },
};

const getWallet = {
  name: 'get_wallet',
  description: 'Retrieve the user\'s wallet address and network information. Use this when the user asks "what is my wallet address", "show me my address", or wants to know how to receive funds.',
  parameters: {},
  required: [],

  validate(args) {
    return { valid: true };
  },

  async execute(args, context) {
    const { user } = context;

    if (!user) {
      return {
        success: false,
        error: 'User not authenticated',
      };
    }

    try {
      const wallet = await walletService.createOrGetWallet({ user });

      return {
        success: true,
        address: wallet.address,
        network: wallet.primaryChain,
        supportedChains: wallet.supportedChains,
        note: 'Share this address to receive funds',
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to retrieve wallet: ${error.message}`,
      };
    }
  },
};

const getTransactionHistory = {
  name: 'get_transaction_history',
  description: 'Retrieve the user\'s recent transaction history. Use this when the user asks about their transactions, transaction history, or "what have I sent/received".',
  parameters: {
    limit: {
      type: 'number',
      description: 'Maximum number of transactions to return (default 10, max 50)',
    },
  },
  required: [],

  validate(args) {
    if (args.limit !== undefined) {
      const limit = Number(args.limit);
      if (!Number.isFinite(limit) || limit < 1 || limit > 50) {
        return { valid: false, error: 'Limit must be a number between 1 and 50' };
      }
    }
    return { valid: true };
  },

  async execute(args, context) {
    const { user } = context;
    const limit = Number(args.limit) || 10;

    if (!user) {
      return {
        success: false,
        error: 'User not authenticated',
      };
    }

    try {
      const transactions = await prisma.transaction.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });

      return {
        success: true,
        count: transactions.length,
        transactions: transactions.map(tx => ({
          id: tx.id.slice(0, 8), // Shortened ID for display
          type: tx.type,
          amount: tx.amount,
          asset: tx.asset,
          status: tx.status,
          destination: tx.destination,
          recipientPhone: tx.recipientPhoneNumber,
          txHash: tx.txHash ? tx.txHash.slice(0, 10) + '...' : null,
          explorerUrl: tx.explorerUrl,
          createdAt: tx.createdAt.toISOString(),
        })),
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to retrieve transaction history: ${error.message}`,
      };
    }
  },
};

module.exports = {
  getBalance,
  getWallet,
  getTransactionHistory,
};
