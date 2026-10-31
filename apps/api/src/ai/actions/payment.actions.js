const { resolveDestination, describeFailure } = require('../../whatsapp/recipient.service');
const pinFlow = require('../../whatsapp/pinFlow.service');
const prisma = require('../../common/prisma');

const prepareTransfer = {
  name: 'prepare_transfer',
  description: 'Prepare a payment for PIN confirmation. IMPORTANT: This does NOT execute the payment - it only prepares it and prompts the user for their PIN. The user must then enter their PIN to authorize. Use this when the user clearly wants to send money to someone.',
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

    try {
      // Check user has PIN set
      if (!user.pinHash) {
        return {
          success: false,
          needsSetup: true,
          error: 'You need to set up a PIN before sending money. Reply "setup" to get started.',
        };
      }

      // Check user has wallet
      const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
      if (!wallet?.address) {
        return {
          success: false,
          needsSetup: true,
          error: 'You don\'t have a SendAm wallet yet. Reply "setup" to create one.',
        };
      }
      if (wallet.primaryChain !== 'lisk') {
        return {
          success: false,
          error: 'Payments are not enabled for this wallet network yet.',
        };
      }

      // Resolve recipient
      const recipient = await resolveDestination({ user, recipient: args.recipient });
      if (!recipient.ok) {
        return {
          success: false,
          error: `Could not resolve recipient: ${describeFailure(recipient)}`,
        };
      }

      // Prepare pending send
      const asset = args.asset ? String(args.asset).toUpperCase() : 'USDC';
      const pendingSend = {
        amount: String(args.amount),
        asset,
        destination: recipient.destination,
        alias: recipient.label,
        routeType: 'domestic',
        requestedAt: new Date(),
        flowToken: pinFlow.newFlowToken(),
        pinAttempts: 0,
        via: 'ai_action',
      };

      // Store pending send on user
      await prisma.user.update({
        where: { id: user.id },
        data: { pendingSend },
      });

      return {
        success: true,
        prepared: true,
        details: {
          amount: args.amount,
          asset,
          recipient: recipient.label || recipient.destination,
          destinationAddress: recipient.destination,
        },
        message: 'Payment prepared. The user will now be prompted to enter their PIN to confirm.',
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to prepare transfer: ${error.message}`,
      };
    }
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
