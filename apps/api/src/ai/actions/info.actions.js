const config = require('../../config/env');

const getSupportedAssets = {
  name: 'get_supported_assets',
  description: 'Get list of supported cryptocurrencies and networks. Use this when the user asks "what can I send" or "what cryptocurrencies do you support".',
  parameters: {},
  required: [],

  validate(args) {
    return { valid: true };
  },

  async execute(args, context) {
    return {
      success: true,
      assets: [
        {
          symbol: 'USDC',
          name: 'USD Coin (bridged)',
          network: 'Lisk Sepolia',
          contractAddress: config.lisk.usdcContractAddress,
          decimals: 6,
          testnet: true,
        },
      ],
      note: 'Currently running on Lisk Sepolia testnet',
    };
  },
};

const getFundingInstructions = {
  name: 'get_funding_instructions',
  description: 'Get instructions on how to fund the wallet. Use this when the user asks "how do I add money" or "how do I fund my wallet".',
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

    const walletService = require('../../account/account.service');
    let walletAddress = null;

    try {
      const wallet = await walletService.createOrGetWallet({ user });
      walletAddress = wallet.address;
    } catch (error) {
      // Continue without wallet address
    }

    return {
      success: true,
      instructions: [
        {
          method: 'Testnet Faucet (Easiest)',
          steps: [
            'Simply message "fund me" to receive test USDC',
            'You can request funds once every 24 hours',
            'You\'ll receive 10 USDC.e for testing',
          ],
        },
        {
          method: 'Receive from Another User',
          steps: [
            'Share your wallet address with the sender',
            'They can send USDC.e to you on Lisk Sepolia',
            walletAddress ? `Your address: ${walletAddress}` : 'Get your address by asking "what is my wallet address"',
          ],
        },
        {
          method: 'Bridge from Sepolia',
          steps: [
            'Visit https://sepolia-bridge.lisk.com',
            'Connect your external wallet with test ETH and USDC',
            'Bridge USDC from Sepolia to Lisk Sepolia',
            walletAddress ? `Send to: ${walletAddress}` : 'Send to your SendAm wallet address',
          ],
        },
      ],
      testnetNote: '⚠️ This is testnet only - do not send real money',
    };
  },
};

const getAccountInfo = {
  name: 'get_account_info',
  description: 'Get information about the user\'s SendAm account including KYC tier and limits. Use when user asks about their account status or sending limits.',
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
      const prisma = require('../../common/prisma');

      // Get KYC profile if exists
      const kycProfile = await prisma.kycProfile.findUnique({
        where: { userId: user.id },
      });

      const kycTier = user.kycTier || 0;

      // Get tier limits from config
      const tierLimits = {
        0: { daily: '₦0', single: '₦0', description: 'No transactions allowed' },
        1: { daily: '₦50,000', single: '₦20,000', description: 'Basic verified account' },
        2: { daily: '₦500,000', single: '₦200,000', description: 'Enhanced verification' },
        3: { daily: '₦5,000,000', single: '₦1,000,000', description: 'Full verification' },
      };

      return {
        success: true,
        account: {
          phoneNumber: user.phoneNumber,
          preferredName: user.preferredName,
          kycTier,
          kycStatus: kycProfile?.status || 'not_started',
          limits: tierLimits[kycTier] || tierLimits[0],
          walletConfigured: Boolean(user.walletId),
          pinConfigured: Boolean(user.pinHash),
        },
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to retrieve account info: ${error.message}`,
      };
    }
  },
};

module.exports = {
  getSupportedAssets,
  getFundingInstructions,
  getAccountInfo,
};
