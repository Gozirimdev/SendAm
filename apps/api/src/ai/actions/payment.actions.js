const prisma = require('../../common/prisma');

const prepareTransfer = {
  name: 'prepare_transfer',
  description: 'Live transfers are currently unavailable. Explain that SendAm can create a Privy wallet and show its address, but cannot send funds yet.',
  parameters: {
    amount: {
      type: 'number',
      description: 'Amount to send (numeric value)',
    },
    asset: {
      type: 'string',
      description: 'Asset symbol (e.g., "USDC"). Defaults to USDC if not specified.',
    },
    recipient: {
      type: 'string',
      description: 'Recipient identifier: phone number, alias, or wallet address',
    },
  },
  required: ['amount', 'recipient'],

  validate(args) {
    if (!args.amount || typeof args.amount !== 'number' || args.amount <= 0) {
      return { valid: false, error: 'Amount must be a positive number' };
    }
    if (!args.recipient || typeof args.recipient !== 'string') {
      return { valid: false, error: 'Recipient is required' };
    }
    return { valid: true };
  },

  async execute(args, context) {
    const { user, phoneNumber } = context;

    if (!user) {
      return {
        success: false,
        error: 'User not authenticated',
      };
    }

    const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
    if (!wallet?.address) {
      return {
        success: false,
        needsSetup: true,
        error: 'You do not have a SendAm wallet yet. Reply "setup" to create one.',
      };
    }
    return {
      success: false,
      error: 'Live transfers are not enabled yet. You can still create your wallet and view its address.',
    };
  },
};

const getTransactionStatus = {
  name: 'get_transaction_status',
  description: 'Check the status of a recent transaction. Use this when the user asks "what happened to my payment" or "is my transaction complete".',
  parameters: {
    transactionId: {
      type: 'string',
      description: 'Transaction ID (optional - if not provided, returns most recent transaction)',
    },
  },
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
      let transaction;

      if (args.transactionId) {
        transaction = await prisma.transaction.findFirst({
          where: {
            id: args.transactionId,
            userId: user.id, // Ensure ownership
          },
        });
      } else {
        // Get most recent transaction
        transaction = await prisma.transaction.findFirst({
          where: { userId: user.id },
          orderBy: { createdAt: 'desc' },
        });
      }

      if (!transaction) {
        return {
          success: false,
          error: 'No transaction found',
        };
      }

      return {
        success: true,
        transaction: {
          id: transaction.id.slice(0, 8),
          type: transaction.type,
          amount: transaction.amount,
          asset: transaction.asset,
          status: transaction.status,
          destination: transaction.destination,
          txHash: transaction.txHash,
          explorerUrl: transaction.explorerUrl,
          createdAt: transaction.createdAt.toISOString(),
        },
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to get transaction status: ${error.message}`,
      };
    }
  },
};

module.exports = {
  prepareTransfer,
  getTransactionStatus,
};
