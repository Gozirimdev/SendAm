const axios = require('axios');
const AIProvider = require('./provider.interface');
const config = require('../../config/env');
const logger = require('../../utils/logger');

/** Amazon Bedrock Converse API provider using Bedrock API bearer tokens. */
class BedrockProvider extends AIProvider {
  constructor() {
    super();
    this.region = config.ai?.bedrockRegion || 'us-east-1';
    this.model = config.ai?.bedrockModelId || 'us.amazon.nova-lite-v1:0';
  }

  isConfigured() {
    return Boolean(config.ai?.bedrockBearerToken);
  }

  getName() {
    return 'amazon-bedrock';
  }

  async chat({ systemPrompt, messages, tools, maxTokens = 2048 }) {
    if (!this.isConfigured()) {
      throw new Error('Bedrock API key not configured. Set AWS_BEARER_TOKEN_BEDROCK.');
    }

    const endpoint = `https://bedrock-runtime.${this.region}.amazonaws.com/model/${encodeURIComponent(this.model)}/converse`;
    const payload = {
      system: [{ text: systemPrompt }],
      messages: messages.map((message) => ({
        role: message.role,
        content: [{ text: message.content }],
      })),
      inferenceConfig: { maxTokens },
    };

    if (tools?.length) {
      payload.toolConfig = {
        tools: tools.map((tool) => ({
          toolSpec: {
            name: tool.name,
            description: tool.description,
            inputSchema: {
              json: {
                type: 'object',
                properties: tool.parameters || {},
                required: tool.required || [],
              },
            },
          },
        })),
      };
    }

    try {
      const response = await axios.post(endpoint, payload, {
        timeout: 30000,
        headers: {
          Authorization: `Bearer ${config.ai.bedrockBearerToken}`,
          'Content-Type': 'application/json',
        },
      });

      const blocks = response.data?.output?.message?.content || [];
      return {
        content: blocks.filter((block) => typeof block.text === 'string').map((block) => block.text).join('\n').trim(),
        toolCalls: blocks
          .filter((block) => block.toolUse)
          .map(({ toolUse }) => ({
            id: toolUse.toolUseId,
            name: toolUse.name,
            arguments: toolUse.input || {},
          })),
        usage: {
          inputTokens: response.data?.usage?.inputTokens || 0,
          outputTokens: response.data?.usage?.outputTokens || 0,
        },
        stopReason: response.data?.stopReason,
      };
    } catch (error) {
      const status = error.response?.status;
      const message = error.response?.data?.message || error.message;
      // Do not log the Axios error object: it includes request headers, including
      // the bearer token used to authenticate with Bedrock.
      logger.error(`Amazon Bedrock API error${status ? ` (${status})` : ''}: ${message}`);
      throw new Error(`Amazon Bedrock API failed${status ? ` (${status})` : ''}: ${message}`);
    }
  }
}

module.exports = BedrockProvider;
