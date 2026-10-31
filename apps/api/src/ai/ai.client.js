const config = require('../config/env');
const logger = require('../utils/logger');

/**
 * AI client factory - returns the configured provider
 */
class AIClient {
  constructor() {
    this.provider = null;
    this.initialize();
  }

  initialize() {
    const providerName = config.ai?.provider || 'anthropic';

    try {
      if (providerName === 'anthropic') {
        const AnthropicProvider = require('./providers/anthropic.provider');
        this.provider = new AnthropicProvider();
      } else if (providerName === 'bedrock') {
        const BedrockProvider = require('./providers/bedrock.provider');
        this.provider = new BedrockProvider();
      } else {
        throw new Error(`Unknown AI provider: ${providerName}`);
      }

      if (this.provider.isConfigured()) {
        logger.info(`AI provider initialized: ${this.provider.getName()}`);
      } else {
        logger.warn(`AI provider ${providerName} not configured - conversational AI disabled`);
      }
    } catch (error) {
      logger.error('Failed to initialize AI provider:', error);
      this.provider = null;
    }
  }

  isConfigured() {
    return this.provider && this.provider.isConfigured();
  }

  async chat(params) {
    if (!this.isConfigured()) {
      throw new Error('AI provider not configured');
    }

    return this.provider.chat(params);
  }
}

// Export singleton instance
module.exports = new AIClient();
