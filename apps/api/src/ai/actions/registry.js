const walletActions = require('./wallet.actions');
const paymentActions = require('./payment.actions');
const infoActions = require('./info.actions');
const logger = require('../../utils/logger');

/**
 * Action Registry - manages all AI-callable actions
 * Provides validation and execution for tools
 */
class ActionRegistry {
  constructor() {
    this.actions = new Map();
    this.registerActions();
  }

  registerActions() {
    // Wallet actions
    this.register(walletActions.getWallet);
    this.register(walletActions.getBalance);
    this.register(walletActions.getTransactionHistory);

    // Payment actions
    this.register(paymentActions.prepareTransfer);
    this.register(paymentActions.getTransactionStatus);

    // Info actions
    this.register(infoActions.getSupportedAssets);
    this.register(infoActions.getFundingInstructions);
    this.register(infoActions.getAccountInfo);

    logger.info(`Action registry initialized with ${this.actions.size} actions`);
  }

  register(action) {
    if (!action.name || !action.execute) {
      throw new Error('Action must have name and execute function');
    }
    this.actions.set(action.name, action);
  }

  get(name) {
    return this.actions.get(name);
  }

  has(name) {
    return this.actions.has(name);
  }

  /**
   * Convert actions to tool format for AI provider
   * @returns {Array<Object>} Tools in provider format
   */
  toTools() {
    return Array.from(this.actions.values()).map(action => ({
      name: action.name,
      description: action.description,
      parameters: action.parameters || {},
      required: action.required || [],
    }));
  }

  /**
   * Execute an action with validation
   * @param {string} name - Action name
   * @param {Object} args - Action arguments
   * @param {Object} context - Execution context (user, phoneNumber)
   * @returns {Promise<Object>} Action result
   */
  async execute(name, args, context) {
    const action = this.get(name);
    if (!action) {
      throw new Error(`Unknown action: ${name}`);
    }

    // Validate arguments against schema
    const validation = action.validate(args);
    if (!validation.valid) {
      throw new Error(`Invalid arguments for ${name}: ${validation.error}`);
    }

    // Execute with context
    try {
      const result = await action.execute(args, context);
      return result;
    } catch (error) {
      logger.error(`Action execution failed: ${name}`, error);
      throw error;
    }
  }

  /**
   * Get list of all registered action names
   * @returns {Array<string>}
   */
  listActions() {
    return Array.from(this.actions.keys());
  }
}

// Export singleton instance
module.exports = new ActionRegistry();
