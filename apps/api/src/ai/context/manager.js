const config = require('../../config/env');
const logger = require('../../utils/logger');

// Lazy load redis to avoid startup failures if not configured
let redis = null;

const getRedis = () => {
  if (!redis) {
    try {
      // Check if Redis is configured
      const redisUrl = config.redis?.url || config.redis?.upstashUrl;
      if (!redisUrl) {
        logger.warn('Redis not configured - conversation context disabled');
        return null;
      }

      const Redis = require('ioredis');
      redis = new Redis(redisUrl);

      redis.on('error', (err) => {
        logger.error('Redis connection error:', err);
      });

      logger.info('Redis connected for conversation context');
    } catch (error) {
      logger.error('Failed to initialize Redis:', error);
      return null;
    }
  }
  return redis;
};

const CONTEXT_TTL = config.ai?.conversationTtlSec || 1800; // 30 minutes default
const MAX_MESSAGES = config.ai?.maxContextMessages || 20;

/**
 * Conversation Context Manager
 * Manages per-user conversation history in Redis
 */
class ConversationContextManager {
  /**
   * Get conversation history for a user
   * @param {string} phoneNumber - User's phone number
   * @returns {Promise<Array>} Message history
   */
  async get(phoneNumber) {
    const client = getRedis();
    if (!client) return [];

    const key = `conversation:${phoneNumber}`;
    try {
      const data = await client.get(key);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      logger.error(`Failed to get conversation context for ${phoneNumber}:`, error);
      return [];
    }
  }

  /**
   * Add a message to conversation history
   * @param {string} phoneNumber
   * @param {Object} message - {role: 'user'|'assistant', content: string}
   */
  async add(phoneNumber, message) {
    const client = getRedis();
    if (!client) return;

    const key = `conversation:${phoneNumber}`;
    try {
      let messages = await this.get(phoneNumber);

      // Add new message with timestamp
      messages.push({
        ...message,
        timestamp: Date.now(),
      });

      // Keep only last MAX_MESSAGES
      if (messages.length > MAX_MESSAGES) {
        messages = messages.slice(-MAX_MESSAGES);
      }

      await client.setex(key, CONTEXT_TTL, JSON.stringify(messages));
    } catch (error) {
      logger.error(`Failed to add message to context for ${phoneNumber}:`, error);
    }
  }

  /**
   * Clear conversation history for a user
   * @param {string} phoneNumber
   */
  async clear(phoneNumber) {
    const client = getRedis();
    if (!client) return;

    const key = `conversation:${phoneNumber}`;
    try {
      await client.del(key);
    } catch (error) {
      logger.error(`Failed to clear context for ${phoneNumber}:`, error);
    }
  }

  /**
   * Convert stored messages to AI provider format
   * @param {Array} messages - Stored messages with timestamps
   * @returns {Array} Messages without internal metadata
   */
  toProviderFormat(messages) {
    return messages.map(msg => ({
      role: msg.role,
      content: msg.content,
    }));
  }

  /**
   * Check if context is available (Redis configured)
   * @returns {boolean}
   */
  isAvailable() {
    return getRedis() !== null;
  }
}

module.exports = new ConversationContextManager();
