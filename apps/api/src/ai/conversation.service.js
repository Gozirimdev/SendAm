const aiClient = require('./ai.client');
const actionRegistry = require('./actions/registry');
const contextManager = require('./context/manager');
const systemPrompt = require('./prompts/system');
const logger = require('../utils/logger');
const { writeAuditLog } = require('../common/audit.service');

// Models can occasionally return internal tags, Markdown, or template tokens.
// Keep those out of WhatsApp even when the prompt is ignored.
const cleanWhatsAppReply = (value, user) => {
  let reply = String(value || '')
    .replace(/<(thinking|analysis|reasoning)>[\s\S]*?(?:<\/\1>|$)/gi, '')
    .replace(/\[(?:user'?s?\s+)?display\s+name\]/gi, user?.preferredName || user?.whatsappName || '')
    .replace(/\[(?:name|your name|recipient name)\]/gi, '')
    .replace(/\{\{?[^{}\n]+\}?\}/g, '')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 ($2)')
    .replace(/```[\w-]*\n?|```|`/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/(^|\s)[*_~]([^\n]*?)[*_~](?=\s|$)/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // A stray opener should not leak if a model emits a malformed reasoning tag.
  reply = reply.replace(/<\/?(?:thinking|analysis|reasoning)>/gi, '').trim();
  return reply || "Sorry, I couldn't put together a clear reply. Could you ask me another way?";
};

/**
 * Conversation Service - Main orchestrator for AI conversations
 */
class ConversationService {
  /**
   * Process a user message and return AI response
   * @param {Object} params
   * @param {string} params.phoneNumber - User's phone number
   * @param {Object} params.user - User object from database
   * @param {string} params.text - User's message text
   * @returns {Promise<string>} AI response
   */
  async processMessage({ phoneNumber, user, text }) {
    try {
      // Get conversation history (empty if Redis not configured)
      const history = await contextManager.get(phoneNumber);

      // Add user message to context
      await contextManager.add(phoneNumber, {
        role: 'user',
        content: text,
      });

      // Convert history to provider format
      const messages = contextManager.toProviderFormat(history);

      // Add current message
      messages.push({ role: 'user', content: text });

      // Get available tools
      const tools = actionRegistry.toTools();

      // Call AI provider
      const response = await aiClient.chat({
        systemPrompt,
        messages,
        tools,
        maxTokens: 2048,
      });

      // Log AI usage
      await writeAuditLog({
        actorType: 'system',
        actorId: 'ai',
        action: 'ai.chat',
        entityType: 'User',
        entityId: user.id,
        metadata: {
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
          stopReason: response.stopReason,
          toolCallsCount: response.toolCalls?.length || 0,
          contextAvailable: contextManager.isAvailable(),
        },
      });

      // Handle tool calls if any
      let finalResponse = response.content;

      if (response.toolCalls && response.toolCalls.length > 0) {
        finalResponse = await this.handleToolCalls({
          phoneNumber,
          user,
          toolCalls: response.toolCalls,
          messages,
          initialResponse: response.content,
        });
      }

      finalResponse = cleanWhatsAppReply(finalResponse, user);

      // Add assistant response to context
      await contextManager.add(phoneNumber, {
        role: 'assistant',
        content: finalResponse,
      });

      return finalResponse;

    } catch (error) {
      logger.error(`AI conversation failed for ${phoneNumber}:`, error);

      // Graceful degradation: return helpful error message
      return "I'm having trouble processing that right now. You can still create a wallet or ask for its address. Live balance checks and transfers are not available yet.";
    }
  }

  /**
   * Handle tool calls from AI
   * @private
   */
  async handleToolCalls({ phoneNumber, user, toolCalls, messages, initialResponse }) {
    const context = { user, phoneNumber };
    const results = [];

    // Execute each tool call
    for (const call of toolCalls) {
      try {
        const result = await actionRegistry.execute(call.name, call.arguments, context);
        results.push({
          toolCallId: call.id,
          name: call.name,
          result,
        });

        // Log action execution
        await writeAuditLog({
          actorType: 'ai',
          actorId: 'tool',
          action: `ai.tool.${call.name}`,
          entityType: 'User',
          entityId: user.id,
          metadata: {
            arguments: call.arguments,
            success: result.success,
          },
        });

      } catch (error) {
        logger.error(`Tool execution failed: ${call.name}`, error);
        results.push({
          toolCallId: call.id,
          name: call.name,
          result: {
            success: false,
            error: error.message,
          },
        });
      }
    }

    // If AI made tool calls, send results back and get final response
    if (results.length > 0) {
      try {
        // Format tool results for AI
        const toolResultsMessage = this.formatToolResults(results);

        // Add tool results to conversation
        const messagesWithResults = [
          ...messages,
          {
            role: 'assistant',
            content: initialResponse || 'Let me check that for you...',
          },
          {
            role: 'user',
            content: toolResultsMessage,
          },
        ];

        // Get AI's final response incorporating tool results
        const followUp = await aiClient.chat({
          systemPrompt,
          messages: messagesWithResults,
          tools: actionRegistry.toTools(),
          maxTokens: 2048,
        });

        return cleanWhatsAppReply(followUp.content, user);
      } catch (error) {
        logger.error('Failed to get follow-up response after tool calls:', error);
        // Return the tool results directly formatted as text
        return cleanWhatsAppReply(this.formatToolResultsAsText(results), user);
      }
    }

    return initialResponse;
  }

  /**
   * Format tool results for AI consumption
   * @private
   */
  formatToolResults(results) {
    return results.map(r => {
      return `Tool: ${r.name}\nResult: ${JSON.stringify(r.result, null, 2)}`;
    }).join('\n\n');
  }

  /**
   * Format tool results as human-readable text (fallback)
   * @private
   */
  formatToolResultsAsText(results) {
    const formatted = results.map(r => {
      if (r.result.success) {
        return `✅ ${r.name}: ${JSON.stringify(r.result, null, 2)}`;
      } else {
        return `❌ ${r.name} failed: ${r.result.error}`;
      }
    });
    return formatted.join('\n\n');
  }

  /**
   * Check if conversational AI is configured
   * @returns {boolean}
   */
  isConfigured() {
    return aiClient.isConfigured();
  }
}

module.exports = new ConversationService();
