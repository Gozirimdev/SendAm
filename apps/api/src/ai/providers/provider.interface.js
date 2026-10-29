/**
 * Base interface for AI providers
 * Implement this interface for each AI provider (Anthropic, OpenAI, etc.)
 */
class AIProvider {
  /**
   * Send a message to the AI and get a response
   * @param {Object} params
   * @param {string} params.systemPrompt - System instructions
   * @param {Array<{role: string, content: string}>} params.messages - Conversation history
   * @param {Array<Object>} params.tools - Available tools/actions
   * @param {number} params.maxTokens - Max tokens in response
   * @returns {Promise<{content: string, toolCalls: Array, usage: Object, stopReason: string}>}
   */
  async chat({ systemPrompt, messages, tools, maxTokens }) {
    throw new Error('chat() must be implemented by provider');
  }

  /**
   * Check if provider is configured
   * @returns {boolean}
   */
  isConfigured() {
    throw new Error('isConfigured() must be implemented by provider');
  }

  /**
   * Get provider name
   * @returns {string}
   */
  getName() {
    throw new Error('getName() must be implemented by provider');
  }
}

module.exports = AIProvider;
