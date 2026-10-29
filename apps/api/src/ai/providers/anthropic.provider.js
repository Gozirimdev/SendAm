const Anthropic = require('@anthropic-ai/sdk');
const AIProvider = require('./provider.interface');
const config = require('../../config/env');
const logger = require('../../utils/logger');

/**
 * Anthropic Claude provider implementation
 */
class AnthropicProvider extends AIProvider {
  constructor() {
    super();
    this.client = null;
    this.model = config.ai?.model || 'claude-sonnet-4-0';

    if (this.isConfigured()) {
      this.client = new Anthropic({
        apiKey: config.ai.anthropicApiKey,
      });
    }
  }

  isConfigured() {
    return Boolean(config.ai?.anthropicApiKey);
  }

  getName() {
    return 'anthropic';
  }

  async chat({ systemPrompt, messages, tools, maxTokens = 2048 }) {
    if (!this.isConfigured()) {
      throw new Error('Anthropic API key not configured. Set ANTHROPIC_API_KEY environment variable.');
    }

    try {
      // Convert our format to Anthropic format
      const anthropicMessages = this.convertMessages(messages);
      const anthropicTools = this.convertTools(tools);

      const requestParams = {
        model: this.model,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: anthropicMessages,
      };

      // Only include tools if any are provided
      if (anthropicTools.length > 0) {
        requestParams.tools = anthropicTools;
      }

      const response = await this.client.messages.create(requestParams);

      return {
        content: this.extractContent(response),
        toolCalls: this.extractToolCalls(response),
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        },
        stopReason: response.stop_reason,
      };
    } catch (error) {
      logger.error('Anthropic API error:', error);
      throw new Error(`Anthropic API failed: ${error.message}`);
    }
  }

  convertMessages(messages) {
    return messages.map(msg => ({
      role: msg.role, // 'user' | 'assistant'
      content: msg.content,
    }));
  }

  convertTools(tools) {
    if (!tools || tools.length === 0) return [];

    return tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      input_schema: {
        type: 'object',
        properties: tool.parameters || {},
        required: tool.required || [],
      },
    }));
  }

  extractContent(response) {
    const textBlocks = response.content.filter(c => c.type === 'text');
    return textBlocks.map(b => b.text).join('\n').trim();
  }

  extractToolCalls(response) {
    const toolBlocks = response.content.filter(c => c.type === 'tool_use');
    return toolBlocks.map(b => ({
      id: b.id,
      name: b.name,
      arguments: b.input,
    }));
  }
}

module.exports = AnthropicProvider;
