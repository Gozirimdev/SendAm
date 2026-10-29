const sendamAi = require('../sendamAi/sendamAi.client');
const conversationService = require('../ai/conversation.service');
const logger = require('../utils/logger');

/**
 * Conversation Router
 * Decides whether to use:
 * 1. Intent decoder (sendamAi) for structured commands
 * 2. Conversational AI for natural conversation
 */

/**
 * Route an incoming message to the appropriate handler
 * @param {Object} params
 * @param {string} params.phoneNumber
 * @param {Object} params.user
 * @param {string} params.text
 * @returns {Promise<{type: 'intent'|'conversation', decoded?: Object}>}
 */
async function route({ phoneNumber, user, text }) {
  // If conversational AI is not configured, always use intent decoder
  if (!conversationService.isConfigured()) {
    logger.debug('Conversational AI not configured, using intent decoder');
    return { type: 'intent' };
  }

  // Check if message looks like a structured command
  if (looksLikeCommand(text)) {
    // Try intent decoder for structured commands
    if (sendamAi.configured()) {
      try {
        const decoded = await sendamAi.decode(text, { userId: user.id });

        // If high confidence classification, use intent decoder path
        if (decoded.confidence && decoded.confidence > 0.7) {
          logger.debug(`High confidence intent: ${decoded.intent} (${decoded.confidence})`);
          return { type: 'intent', decoded };
        }
      } catch (error) {
        logger.warn(`Intent decoder failed, falling back to AI: ${error.message}`);
      }
    }
  }

  // Default to conversational AI
  return { type: 'conversation' };
}

/**
 * Check if text looks like a structured command
 * @param {string} text
 * @returns {boolean}
 */
function looksLikeCommand(text) {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return false;

  const commandPatterns = [
    /^send\s+[\d,]+/i,          // "send 100 to..."
    /^balance$/i,                // "balance"
    /^wallet$/i,                 // "wallet"
    /^history$/i,                // "history"
    /^transactions?$/i,          // "transaction" or "transactions"
    /^fund\s+me$/i,              // "fund me"
    /^setup$/i,                  // "setup"
    /^escrow$/i,                 // "escrow"
    /^receipt$/i,                // "receipt"
  ];

  return commandPatterns.some(pattern => pattern.test(normalized));
}

module.exports = {
  route,
  looksLikeCommand,
};
