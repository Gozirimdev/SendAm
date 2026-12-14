const getSupportedAssets = {
  name: 'get_supported_assets',
  description: 'Get the current supported wallet assets and networks from the configured provider.',
  parameters: {},
  required: [],
  validate() { return { valid: true }; },
  async execute() {
    try {
      const config = require('../../config/env');
      const provider = config.demoWallet.baseUrl
        ? require('../../demo/demo-wallet.client')
        : require('../../privy/privy.client');
      const networks = config.demoWallet.baseUrl
        ? await provider.getAvailableWalletNetworks()
        : (provider.configured() ? [{ asset: 'ETH', label: 'Ethereum (ETH)', network: 'ethereum' }] : []);
      return { success: true, assets: networks.map(({ asset, label, network }) => ({ symbol: asset, name: label, network })) };
    } catch (error) {
      return { success: false, error: 'Current wallet options are temporarily unavailable. Ask the user to open wallet options in WhatsApp.' };
    }
  },
};
const getFundingInstructions = {
  name: 'get_funding_instructions',
  description: 'Explain the current in-app funding and receiving options.',
  parameters: {},
  required: [],
  validate() { return { valid: true }; },
  async execute(args, context) {
    const { user } = context;
    if (!user) return { success: false, error: 'User not authenticated' };
    let walletAddress = null;
    try {
      const walletService = require('../../account/account.service');
      const wallet = await walletService.createOrGetWallet({ user });
      walletAddress = wallet.address;
    } catch (error) { /* Wallet may not exist yet. */ }
    return {
      success: true,
      instructions: [
        { method: 'Fund account', steps: ['Use the Fund account button in the WhatsApp wallet menu when available for your account.'] },
        { method: 'Receive', steps: ['Share your SendAm phone number or wallet address.', walletAddress ? `Your address: ${walletAddress}` : 'Create a wallet to receive its address.'] },
      ],
      note: 'Only use the asset and network shown in the wallet options.',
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
