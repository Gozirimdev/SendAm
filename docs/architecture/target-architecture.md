# SendAm Target Architecture

**Date:** 2026-10-29  
**Purpose:** Define the improved architecture for SendAm with genuine conversational AI capabilities

## Executive Summary

This document describes the target architecture for SendAm after implementing:
1. **Real conversational AI chatbot** (not just intent classification)
2. **Secure AI-to-backend action registry**
3. **Conversation context management**
4. **Improved payment reliability**
5. **Roqqu integration (if viable)**
6. **Security hardening**

The core principle: **Preserve what works, upgrade what doesn't, complete what's scaffolded.**

---

## Architectural Principles

### 1. Separation of Concerns
- **Intent Decoder** (existing sendamAi): Classify structured commands
- **Conversational AI** (new): Handle general conversation, Q&A, explanations
- **Backend Services**: Execute authorized financial operations
- **Custody Service**: Sign transactions (unchanged)

### 2. Security by Design
- AI never directly accesses database, custody, or blockchain
- All operations go through validated action registry
- User authorization enforced at service boundaries
- PINs, keys, and secrets never sent to AI provider

### 3. Graceful Degradation
- If AI provider unavailable: Intent decoder + hardcoded responses still work
- If custody unavailable: Read operations (balance, history) continue
- If Lisk RPC unavailable: Operations fail explicitly, not silently

### 4. Observability First
- All AI→backend actions logged to audit trail
- Conversation metrics tracked (tokens, latency, errors)
- Transaction reconciliation automated
- Health checks for all external dependencies

---

## Component Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                       WhatsApp User                          │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                 WhatsApp Cloud API                           │
│              (Webhook + Message Send)                        │
└────────────────────────┬────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                  SendAm API (Express)                        │
│  ┌──────────────────────────────────────────────────────┐   │
│  │          Webhook Controller                          │   │
│  │  • Signature verification                            │   │
│  │  • Idempotency check                                 │   │
│  │  • Rate limiting                                     │   │
│  └───────────────────┬──────────────────────────────────┘   │
│                      │                                       │
│                      ▼                                       │
│  ┌──────────────────────────────────────────────────────┐   │
│  │       Conversation Router (NEW)                      │   │
│  │  Decision: Simple command or conversational?         │   │
│  └───────┬────────────────────────────────────┬─────────┘   │
│          │                                     │             │
│  ┌───────▼───────┐                   ┌────────▼──────────┐  │
│  │ Intent Decoder│                   │  AI Chatbot (NEW) │  │
│  │  (sendamAi)   │                   │                   │  │
│  │ • "send 5 USD"│                   │ • General chat    │  │
│  │ • "balance"   │                   │ • Q&A             │  │
│  │ • "fund me"   │                   │ • Explanations    │  │
│  └───────┬───────┘                   │ • Context-aware   │  │
│          │                           └─────────┬─────────┘  │
│          │                                     │             │
│          └──────────────┬──────────────────────┘             │
│                         │                                    │
│                         ▼                                    │
│  ┌──────────────────────────────────────────────────────┐   │
│  │            Action Registry (NEW)                     │   │
│  │  • get_wallet      • get_balance                     │   │
│  │  • get_transaction_history                           │   │
│  │  • prepare_transfer (requires PIN confirmation)      │   │
│  │  • get_supported_assets                              │   │
│  │  • get_funding_instructions                          │   │
│  │  • check_transaction_status                          │   │
│  └───────────────────┬──────────────────────────────────┘   │
│                      │                                       │
│                      ▼                                       │
│  ┌──────────────────────────────────────────────────────┐   │
│  │          Service Layer                               │   │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐     │   │
│  │  │  Account   │  │  Payment   │  │ Compliance │     │   │
│  │  │  Service   │  │Orchestrator│  │  Service   │     │   │
│  │  └────────────┘  └────────────┘  └────────────┘     │   │
│  └───────────────────┬──────────────────────────────────┘   │
│                      │                                       │
└──────────────────────┼───────────────────────────────────────┘
                       │
        ┌──────────────┼──────────────┐
        │              │              │
        ▼              ▼              ▼
  ┌──────────┐  ┌──────────┐  ┌──────────┐
  │ Custody  │  │   Lisk   │  │ Roqqu    │
  │ Service  │  │   RPC    │  │ (NEW?)   │
  └──────────┘  └──────────┘  └──────────┘
```

---

## New Component: Conversational AI Module

### Location
`apps/api/src/ai/` (new directory)

### Structure
```
src/ai/
├── ai.client.js           # Provider-agnostic client
├── providers/
│   ├── anthropic.js       # Anthropic Claude implementation
│   ├── openai.js          # OpenAI fallback (future)
│   └── provider.interface.js
├── actions/
│   ├── registry.js        # Action definitions
│   ├── wallet.actions.js  # Wallet-related actions
│   ├── payment.actions.js # Payment actions
│   └── info.actions.js    # Information retrieval
├── context/
│   ├── manager.js         # Conversation context per user
│   └── store.js           # Redis-backed context storage
├── prompts/
│   ├── system.js          # SendAm system prompt
│   └── safety.js          # Safety rules
└── conversation.service.js # Main orchestrator
```

### Provider Interface

```javascript
// providers/provider.interface.js
class AIProvider {
  /**
   * Send a message to the AI and get a response
   * @param {Object} params
   * @param {string} params.systemPrompt - System instructions
   * @param {Array} params.messages - Conversation history
   * @param {Array} params.tools - Available tools/actions
   * @param {number} params.maxTokens
   * @returns {Promise<AIResponse>}
   */
  async chat({ systemPrompt, messages, tools, maxTokens }) {
    throw new Error('Must be implemented by provider');
  }

  /**
   * Check if provider is configured
   * @returns {boolean}
   */
  isConfigured() {
    throw new Error('Must be implemented by provider');
  }
}

class AIResponse {
  constructor({ content, toolCalls, usage, stopReason }) {
    this.content = content;        // Text response
    this.toolCalls = toolCalls;    // Array of {name, arguments}
    this.usage = usage;            // Token counts
    this.stopReason = stopReason;  // end_turn | tool_use | max_tokens
  }
}
```

### Anthropic Implementation

```javascript
// providers/anthropic.js
const Anthropic = require('@anthropic-ai/sdk');
const config = require('../../config/env');

class AnthropicProvider {
  constructor() {
    this.client = new Anthropic({
      apiKey: config.ai.anthropicApiKey,
    });
    this.model = config.ai.model || 'claude-sonnet-4-0';
  }

  isConfigured() {
    return Boolean(config.ai.anthropicApiKey);
  }

  async chat({ systemPrompt, messages, tools, maxTokens = 2048 }) {
    // Convert our format to Anthropic format
    const anthropicMessages = this.convertMessages(messages);
    const anthropicTools = this.convertTools(tools);

    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: anthropicMessages,
      tools: anthropicTools.length > 0 ? anthropicTools : undefined,
    });

    return {
      content: this.extractContent(response),
      toolCalls: this.extractToolCalls(response),
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
      stopReason: response.stop_reason,
    };
  }

  convertMessages(messages) {
    return messages.map(msg => ({
      role: msg.role, // 'user' | 'assistant'
      content: msg.content,
    }));
  }

  convertTools(tools) {
    return tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      input_schema: {
        type: 'object',
        properties: tool.parameters,
        required: tool.required || [],
      },
    }));
  }

  extractContent(response) {
    const textBlocks = response.content.filter(c => c.type === 'text');
    return textBlocks.map(b => b.text).join('\n');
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
```

### Action Registry

```javascript
// actions/registry.js
const walletActions = require('./wallet.actions');
const paymentActions = require('./payment.actions');
const infoActions = require('./info.actions');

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
  }

  register(action) {
    this.actions.set(action.name, action);
  }

  get(name) {
    return this.actions.get(name);
  }

  // Convert actions to tool format for AI
  toTools() {
    return Array.from(this.actions.values()).map(action => ({
      name: action.name,
      description: action.description,
      parameters: action.parameters,
      required: action.required,
    }));
  }

  /**
   * Execute an action with validation
   * @param {string} name - Action name
   * @param {Object} args - Action arguments
   * @param {Object} context - Execution context (user, phoneNumber)
   * @returns {Promise<ActionResult>}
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
    return action.execute(args, context);
  }
}

module.exports = new ActionRegistry();
```

### Example Action: Get Balance

```javascript
// actions/wallet.actions.js
const walletService = require('../../account/account.service');
const { tokenToNaira } = require('../../pricing/pricing.service');

const getBalance = {
  name: 'get_balance',
  description: 'Retrieve the current balance of the user's wallet across all supported assets',
  parameters: {
    // No parameters - always returns authenticated user's balance
  },
  required: [],

  validate(args) {
    // No args to validate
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

    const wallet = await walletService.createOrGetWallet({ user });
    const balances = await walletService.tokenBalances({ wallet, limit: 10 });

    // Enrich with naira conversions
    const enriched = await Promise.all(
      balances.map(async (bal) => ({
        asset: bal.symbol,
        amount: bal.amount,
        naira: await tokenToNaira(bal.symbol, bal.amount),
      }))
    );

    return {
      success: true,
      balances: enriched,
      wallet: {
        address: wallet.address,
        network: wallet.primaryChain,
      },
    };
  },
};

const getWallet = {
  name: 'get_wallet',
  description: 'Retrieve the user's wallet address and network information. Use this when the user asks "what is my wallet address" or wants to receive funds.',
  parameters: {},
  required: [],

  validate(args) {
    return { valid: true };
  },

  async execute(args, context) {
    const { user } = context;

    const wallet = await walletService.createOrGetWallet({ user });

    return {
      success: true,
      address: wallet.address,
      network: wallet.primaryChain,
      supportedChains: wallet.supportedChains,
    };
  },
};

const getTransactionHistory = {
  name: 'get_transaction_history',
  description: 'Retrieve the user's recent transaction history',
  parameters: {
    limit: {
      type: 'number',
      description: 'Maximum number of transactions to return (default 10, max 50)',
    },
  },
  required: [],

  validate(args) {
    if (args.limit && (args.limit < 1 || args.limit > 50)) {
      return { valid: false, error: 'Limit must be between 1 and 50' };
    }
    return { valid: true };
  },

  async execute(args, context) {
    const { user } = context;
    const limit = args.limit || 10;

    const prisma = require('../../common/prisma');
    const transactions = await prisma.transaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return {
      success: true,
      transactions: transactions.map(tx => ({
        id: tx.id,
        type: tx.type,
        amount: tx.amount,
        asset: tx.asset,
        status: tx.status,
        destination: tx.destination,
        txHash: tx.txHash,
        createdAt: tx.createdAt,
      })),
    };
  },
};

module.exports = {
  getBalance,
  getWallet,
  getTransactionHistory,
};
```

### Conversation Context Manager

```javascript
// context/manager.js
const redis = require('../../common/redis');
const logger = require('../../utils/logger');

const CONTEXT_TTL = 30 * 60; // 30 minutes
const MAX_MESSAGES = 20;      // Keep last 20 messages

class ConversationContextManager {
  /**
   * Get conversation history for a user
   * @param {string} phoneNumber - User's phone number
   * @returns {Promise<Array>} Message history
   */
  async get(phoneNumber) {
    const key = `conversation:${phoneNumber}`;
    try {
      const data = await redis.get(key);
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
    const key = `conversation:${phoneNumber}`;
    try {
      let messages = await this.get(phoneNumber);
      
      // Add new message
      messages.push({
        ...message,
        timestamp: Date.now(),
      });

      // Keep only last MAX_MESSAGES
      if (messages.length > MAX_MESSAGES) {
        messages = messages.slice(-MAX_MESSAGES);
      }

      await redis.setex(key, CONTEXT_TTL, JSON.stringify(messages));
    } catch (error) {
      logger.error(`Failed to add message to context for ${phoneNumber}:`, error);
    }
  }

  /**
   * Clear conversation history for a user
   * @param {string} phoneNumber
   */
  async clear(phoneNumber) {
    const key = `conversation:${phoneNumber}`;
    try {
      await redis.del(key);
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
}

module.exports = new ConversationContextManager();
```

### System Prompt

```javascript
// prompts/system.js
module.exports = `You are the SendAm AI assistant. SendAm is a WhatsApp-first payments platform that lets users send and receive cryptocurrency without leaving WhatsApp.

## Your Role
- Help users with their SendAm wallet and transactions
- Answer questions about how SendAm works
- Explain cryptocurrency concepts in simple terms
- Be friendly, helpful, and concise

## User Context
- Users are messaging you via WhatsApp
- They may have limited crypto knowledge
- They prefer simple explanations
- They expect fast responses

## Available Operations
You can help users:
- Check their wallet balance
- View their wallet address (for receiving funds)
- See their transaction history
- Prepare payments (requires PIN confirmation)
- Get information about supported assets
- Learn how to fund their wallet

## Important Rules
1. NEVER execute a payment without explicit user confirmation and PIN entry
2. NEVER reveal private keys, seed phrases, or sensitive security information
3. ALWAYS verify the user wants to proceed before preparing a payment
4. Be honest about testnet status - this is currently on Lisk Sepolia testnet, not mainnet
5. If you don't know something, say so rather than guessing

## Response Style
- Keep responses under 3 short paragraphs when possible
- Use bullet points for lists
- Include relevant numbers (balances, amounts) when discussing transactions
- Be conversational but professional
- Use emojis sparingly and only when appropriate (✅ ❌ 💰)

## Handling Payments
When a user wants to send money:
1. Use prepare_transfer action to validate the request
2. Clearly state the amount, asset, and recipient
3. Explain that they'll need to enter their PIN to confirm
4. DO NOT proceed without explicit "yes" or "confirm" from the user

## Supported Assets
Currently: USDC.e on Lisk Sepolia testnet

## Testnet Notice
Always remind users this is a testnet when they're about to make their first transaction:
"Note: SendAm is currently running on Lisk Sepolia testnet. Do not send real money."`;
```

### Conversation Service (Main Orchestrator)

```javascript
// conversation.service.js
const aiClient = require('./ai.client');
const actionRegistry = require('./actions/registry');
const contextManager = require('./context/manager');
const systemPrompt = require('./prompts/system');
const logger = require('../utils/logger');
const { writeAuditLog } = require('../common/audit.service');

class ConversationService {
  async processMessage({ phoneNumber, user, text }) {
    try {
      // Get conversation history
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

      // Add assistant response to context
      await contextManager.add(phoneNumber, {
        role: 'assistant',
        content: finalResponse,
      });

      return finalResponse;

    } catch (error) {
      logger.error(`AI conversation failed for ${phoneNumber}:`, error);
      
      // Graceful degradation: return helpful error message
      return "I'm having trouble processing that right now. You can still use commands like 'balance', 'send [amount] to [recipient]', or 'fund me' for testnet funds.";
    }
  }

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

    // If AI made tool calls, we need to send results back and get final response
    if (results.length > 0) {
      // Add tool results to conversation
      const messagesWithResults = [
        ...messages,
        {
          role: 'assistant',
          content: initialResponse,
          tool_calls: toolCalls,
        },
        {
          role: 'user',
          content: JSON.stringify(results, null, 2),
        },
      ];

      // Get AI's final response incorporating tool results
      const followUp = await aiClient.chat({
        systemPrompt,
        messages: messagesWithResults,
        tools: actionRegistry.toTools(),
        maxTokens: 2048,
      });

      return followUp.content;
    }

    return initialResponse;
  }
}

module.exports = new ConversationService();
```

---

## Integration with Existing Assistant

### Conversation Router

```javascript
// whatsapp/conversationRouter.js
const sendamAi = require('../sendamAi/sendamAi.client');
const conversationService = require('../ai/conversation.service');
const logger = require('../utils/logger');

/**
 * Decide whether to use intent decoder or conversational AI
 */
async function route({ phoneNumber, user, text }) {
  // Priority 1: Check for pending flows (PIN, name collection)
  // (existing logic from assistant.service.js)
  
  // Priority 2: Try intent decoder for structured commands
  if (looksLikeCommand(text)) {
    try {
      if (sendamAi.configured()) {
        const decoded = await sendamAi.decode(text, { userId: user.id });
        
        // If confident classification, use intent decoder path
        if (decoded.confidence > 0.7) {
          return { type: 'intent', decoded };
        }
      }
    } catch (error) {
      logger.warn(`Intent decoder failed, falling back to AI: ${error.message}`);
    }
  }

  // Priority 3: Use conversational AI
  return { type: 'conversation' };
}

function looksLikeCommand(text) {
  const commandPatterns = [
    /^send\s+/i,
    /^balance$/i,
    /^wallet$/i,
    /^history$/i,
    /^fund\s+me$/i,
    /^transactions$/i,
  ];

  return commandPatterns.some(pattern => pattern.test(text.trim()));
}

module.exports = { route };
```

### Updated Assistant Service

```javascript
// whatsapp/assistant.service.js (updated)
const conversationService = require('../ai/conversation.service');
const conversationRouter = require('./conversationRouter');
const { sendTextMessage } = require('../services/whatsapp.service');
// ... existing imports ...

const processMessage = async ({ phoneNumber, whatsappName, text }) => {
  const user = await resolveUser(phoneNumber, whatsappName);

  // Check pending PIN verification
  if (user.pendingSend && !isExpired(user.pendingSend)) {
    const handled = await handlePendingPin({ phoneNumber, user, text });
    if (handled) return;
  }

  // Check pending flows (name collection, etc.)
  const flowHandled = await handlePendingFlow({ phoneNumber, user, text });
  if (flowHandled) return;

  // Check "get started" prompt
  const getStartedHandled = await handleGetStartedReply({ phoneNumber, user, text });
  if (getStartedHandled) return;

  // Route to appropriate handler
  const route = await conversationRouter.route({ phoneNumber, user, text });

  if (route.type === 'intent') {
    // Use existing intent-based logic
    await handleIntent({ phoneNumber, user, intent: route.decoded });
  } else {
    // Use conversational AI
    const response = await conversationService.processMessage({
      phoneNumber,
      user,
      text,
    });
    await sendTextMessage(phoneNumber, response);
  }
};

// ... rest of existing functions ...
```

---

## Environment Configuration

### New Variables

```env
# AI Provider Configuration
AI_PROVIDER=anthropic                    # 'anthropic' | 'openai'
AI_MODEL=claude-sonnet-4-0              # Model identifier
ANTHROPIC_API_KEY=                       # Anthropic API key (REQUIRED for AI)
OPENAI_API_KEY=                          # OpenAI API key (future)

# AI Behavior
AI_MAX_TOKENS=2048                       # Max tokens per response
AI_CONVERSATION_TTL_SEC=1800            # Context expiration (30 min)
AI_MAX_CONTEXT_MESSAGES=20              # Max messages in context

# Redis (required for conversation context)
REDIS_URL=redis://localhost:6379        # If not using Upstash
UPSTASH_REDIS_URL=                      # Upstash Redis URL
```

### Updated .env.example

Add to `apps/api/.env.example` after the existing `SENDAM_AI_*` variables:

```env
# --- Conversational AI (NEW) ---
# SendAm AI assistant for natural conversation, Q&A, and explanations.
# Different from SENDAM_AI above, which is an intent classification service.
# This is the real chatbot that can have conversations with users.
AI_PROVIDER=anthropic
AI_MODEL=claude-sonnet-4-0
# Anthropic API key. Get yours at: https://console.anthropic.com/
# REQUIRED for conversational AI features. Keep this secret.
ANTHROPIC_API_KEY=
# Optional: OpenAI fallback (not yet implemented)
OPENAI_API_KEY=
# Context management
AI_MAX_TOKENS=2048
AI_CONVERSATION_TTL_SEC=1800
AI_MAX_CONTEXT_MESSAGES=20
```

---

## Deployment Considerations

### Dependencies to Add

```json
{
  "dependencies": {
    "@anthropic-ai/sdk": "^0.30.0",
    "ioredis": "^5.11.1"  // Already exists
  }
}
```

### Redis Requirement

Conversation context requires Redis. Options:
1. **Upstash** (recommended for serverless): Set `UPSTASH_REDIS_URL`
2. **Self-hosted Redis**: Set `REDIS_URL`
3. **Railway/Render add-on**: Provision via platform

### API Key Security

**Critical:** ANTHROPIC_API_KEY must never be:
- Committed to git
- Exposed in logs
- Sent to frontend
- Included in error messages to users
- Stored in database

**Best Practice:**
- Store in environment variables only
- Use secret management service (Railway/Render secrets)
- Rotate periodically
- Monitor usage via Anthropic console

---

## Roqqu Integration Strategy

### Assessment Checklist

1. **API Capabilities**
   - Does Roqqu provide custody (wallet creation/signing)?
   - Does it support Lisk network?
   - Does it offer balance queries?
   - Does it support transfers?
   - Are there webhooks for transaction status?

2. **Value Proposition**
   - What does Roqqu provide that sendam-custody doesn't?
   - Would it replace custody service or complement it?
   - Does it reduce operational complexity?
   - Does it improve user experience?

3. **Integration Requirements**
   - What credentials are needed?
   - Is there a test environment?
   - What are the rate limits?
   - What's the authentication method?

### Integration Decision Matrix

| Scenario | Recommendation |
|----------|----------------|
| Roqqu provides superior custody + Lisk support | Replace sendam-custody with Roqqu adapter |
| Roqqu adds exchange liquidity, custody stays | Add Roqqu as separate rail |
| Roqqu capabilities overlap with existing stack | Skip integration, focus on core AI features |
| Roqqu not production-ready | Create adapter interface, mock for now |

### Implementation If Viable

```
src/providers/
├── custody/
│   ├── provider.interface.js
│   ├── sendam-custody.js    # Existing
│   └── roqqu-custody.js     # NEW
└── custody.factory.js       # Select provider based on config
```

---

## Transaction Lifecycle Improvements

### Enhanced States

```javascript
// common/transactionStates.js
const TRANSACTION_STATES = {
  // User intents
  INTENT_CAPTURED: 'intent_captured',           // User said "send X"
  AWAITING_CONFIRMATION: 'awaiting_confirmation', // Waiting for PIN

  // Execution
  AUTHORIZED: 'authorized',                     // PIN verified
  VALIDATING: 'validating',                     // Preflight checks
  GAS_REFILL: 'gas_refill',                    // Topping up gas
  SUBMITTED: 'submitted',                       // Sent to custody
  CONFIRMING: 'confirming',                     // On-chain, waiting confirmations

  // Terminal states
  CONFIRMED: 'confirmed',                       // Success
  FAILED: 'failed',                            // Failed after attempt
  REJECTED: 'rejected',                        // Compliance/validation failed
  EXPIRED: 'expired',                          // Timed out waiting for PIN
  CANCELLED: 'cancelled',                      // User cancelled

  // Recovery
  RECONCILIATION_NEEDED: 'reconciliation_needed', // Ambiguous state
};
```

### Reconciliation Job

```javascript
// jobs/transactionReconciliation.job.js
const prisma = require('../common/prisma');
const liskReader = require('../chain/lisk.reader');
const logger = require('../utils/logger');

/**
 * Reconcile stuck transactions by querying on-chain state
 * Run every 5 minutes
 */
async function reconcileTransactions() {
  // Find transactions stuck in intermediate states for >10 min
  const stuckTxs = await prisma.transaction.findMany({
    where: {
      status: { in: ['processing', 'submitted', 'confirming'] },
      updatedAt: { lt: new Date(Date.now() - 10 * 60 * 1000) },
    },
  });

  for (const tx of stuckTxs) {
    try {
      if (tx.txHash) {
        // Query blockchain for confirmation
        const receipt = await liskReader.getTransactionReceipt(tx.txHash);
        
        if (receipt) {
          const newStatus = receipt.status === 1 ? 'confirmed' : 'failed';
          await prisma.transaction.update({
            where: { id: tx.id },
            data: {
              status: newStatus,
              metadata: {
                ...tx.metadata,
                reconciledAt: new Date(),
                blockNumber: receipt.blockNumber,
              },
            },
          });
          logger.info(`Reconciled transaction ${tx.id}: ${newStatus}`);
        }
      } else {
        // No txHash - never submitted to blockchain
        await prisma.transaction.update({
          where: { id: tx.id },
          data: {
            status: 'reconciliation_needed',
            metadata: {
              ...tx.metadata,
              note: 'Stuck without txHash - manual review needed',
            },
          },
        });
      }
    } catch (error) {
      logger.error(`Reconciliation failed for tx ${tx.id}:`, error);
    }
  }
}

module.exports = { reconcileTransactions };
```

---

## Security Improvements

### 1. Action Authorization

Every action in the registry enforces ownership:

```javascript
// actions/payment.actions.js
const prepareTransfer = {
  name: 'prepare_transfer',
  description: 'Prepare a payment for PIN confirmation. Does NOT execute the payment.',
  parameters: {
    amount: { type: 'number', description: 'Amount to send' },
    asset: { type: 'string', description: 'Asset symbol (e.g. USDC)' },
    recipient: { type: 'string', description: 'Recipient phone, alias, or address' },
  },
  required: ['amount', 'asset', 'recipient'],

  validate(args) {
    if (!args.amount || args.amount <= 0) {
      return { valid: false, error: 'Amount must be positive' };
    }
    if (!args.asset || typeof args.asset !== 'string') {
      return { valid: false, error: 'Asset is required' };
    }
    if (!args.recipient || typeof args.recipient !== 'string') {
      return { valid: false, error: 'Recipient is required' };
    }
    return { valid: true };
  },

  async execute(args, context) {
    const { user, phoneNumber } = context;

    // CRITICAL: Never execute payment from AI
    // This only prepares and requests PIN

    // Resolve recipient
    const recipient = await resolveDestination({ user, recipient: args.recipient });
    if (!recipient.ok) {
      return {
        success: false,
        error: `Could not resolve recipient: ${recipient.reason}`,
      };
    }

    // Check user has PIN
    if (!user.pinHash) {
      return {
        success: false,
        error: 'You need to set up a PIN before sending money. Reply "setup" to get started.',
      };
    }

    // Store pending send
    const pendingSend = {
      amount: args.amount,
      asset: args.asset.toUpperCase(),
      destination: recipient.destination,
      alias: recipient.label,
      routeType: 'domestic',
      requestedAt: new Date(),
      flowToken: pinFlow.newFlowToken(),
      pinAttempts: 0,
    };

    await prisma.user.update({
      where: { id: user.id },
      data: { pendingSend },
    });

    return {
      success: true,
      message: 'Payment prepared. You will be prompted to enter your PIN to confirm.',
      details: {
        amount: args.amount,
        asset: args.asset,
        recipient: recipient.label || recipient.destination,
      },
    };
  },
};
```

### 2. Input Sanitization

All user inputs validated before reaching services:

```javascript
// utils/validators.js (enhanced)
const validateAmount = (amount) => {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Invalid amount');
  }
  if (num > 1000000) {
    throw new Error('Amount exceeds maximum');
  }
  return num;
};

const validateAddress = (address) => {
  if (!address || typeof address !== 'string') {
    throw new Error('Invalid address');
  }
  if (address.startsWith('0x') && address.length !== 42) {
    throw new Error('Invalid Ethereum address format');
  }
  // Add more validation as needed
  return address.toLowerCase();
};
```

### 3. Rate Limiting for AI Actions

```javascript
// middlewares/aiRateLimit.js
const rateLimit = require('express-rate-limit');
const PostgresRateStore = require('./postgresRateStore');

const aiActionLimiter = rateLimit({
  windowMs: 60 * 1000,  // 1 minute
  max: 10,              // 10 AI calls per user per minute
  keyGenerator: (req) => req.user.id,
  store: new PostgresRateStore({ keyPrefix: 'ai_action' }),
  message: 'Too many AI requests, please slow down',
});

module.exports = aiActionLimiter;
```

---

## Monitoring & Observability

### AI Metrics to Track

1. **Usage Metrics**
   - Requests per hour/day
   - Average tokens per request
   - Tool call frequency
   - Conversation length distribution

2. **Quality Metrics**
   - User satisfaction (implicit: conversation continues vs abandons)
   - Tool call success rate
   - Fallback rate (AI unavailable → intent decoder)
   - Error rate

3. **Cost Metrics**
   - API cost per conversation
   - Cost per user per day
   - Token usage trends

### Health Checks

Add to `/health/features`:

```javascript
aiChatbot: {
  configured: Boolean(config.ai.apiKey),
  provider: config.ai.provider,
  model: config.ai.model,
  redisConnected: await checkRedis(),
  contextEnabled: true,
}
```

---

## Testing Strategy

### Unit Tests for AI Components

```javascript
// test/ai.actions.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { getBalance } = require('../src/ai/actions/wallet.actions');

test('getBalance returns user balances', async () => {
  const mockUser = { id: 'user-1', phoneNumber: '+1234567890' };
  const mockContext = { user: mockUser };

  // Mock walletService
  const result = await getBalance.execute({}, mockContext);

  assert.strictEqual(result.success, true);
  assert.ok(Array.isArray(result.balances));
});

test('getBalance fails without user context', async () => {
  const result = await getBalance.execute({}, {});
  assert.strictEqual(result.success, false);
  assert.match(result.error, /not authenticated/i);
});
```

### Integration Tests

```javascript
// test/ai.conversation.integration.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const conversationService = require('../src/ai/conversation.service');

test('AI can answer general questions', async () => {
  const mockUser = { id: 'user-1' };
  const mockPhone = '+1234567890';

  const response = await conversationService.processMessage({
    phoneNumber: mockPhone,
    user: mockUser,
    text: 'What is SendAm?',
  });

  assert.ok(response.length > 0);
  assert.match(response, /SendAm/i);
});

test('AI can handle balance queries', async () => {
  // Mock setup...
  const response = await conversationService.processMessage({
    phoneNumber: mockPhone,
    user: mockUser,
    text: 'What is my balance?',
  });

  assert.ok(response.length > 0);
  // Should contain balance information
});
```

---

## Migration Path

### Phase 1: Foundation (Week 1)
1. ✅ Complete repository audit
2. ✅ Document current state
3. ✅ Design target architecture
4. Install AI SDK dependencies
5. Create module structure
6. Implement provider interface

### Phase 2: Core AI (Week 1-2)
7. Implement Anthropic provider
8. Build action registry
9. Create wallet/payment actions
10. Implement context manager
11. Write system prompts
12. Build conversation service

### Phase 3: Integration (Week 2)
13. Create conversation router
14. Update assistant service
15. Add environment configuration
16. Implement graceful degradation
17. Add audit logging

### Phase 4: Testing & Refinement (Week 2-3)
18. Write unit tests for actions
19. Write integration tests
20. Test conversation flows
21. Refine prompts based on testing
22. Load testing with mock users

### Phase 5: Roqqu & Enhancements (Week 3-4)
23. Research Roqqu API
24. Assess integration value
25. Implement if viable
26. Transaction reconciliation job
27. Enhanced monitoring

### Phase 6: UI & Polish (Week 4)
28. Update landing site branding
29. Improve admin dashboard
30. Documentation updates
31. Competition demo preparation

---

## Success Criteria

### Functional Requirements
- [ ] AI responds naturally to greetings ("How are you?")
- [ ] AI answers product questions ("What is SendAm?")
- [ ] AI explains crypto concepts ("What is a transaction hash?")
- [ ] AI maintains conversation context (follow-up questions work)
- [ ] AI invokes get_wallet action correctly
- [ ] AI invokes get_balance action correctly
- [ ] AI invokes prepare_transfer (never executes without PIN)
- [ ] Payment still requires PIN confirmation (AI cannot bypass)
- [ ] Conversation context expires after 30 minutes
- [ ] Fallback to intent decoder when AI unavailable

### Security Requirements
- [ ] API key never exposed to frontend
- [ ] API key never logged
- [ ] PINs never sent to AI provider
- [ ] Wallet keys never sent to AI provider
- [ ] All actions enforce user ownership
- [ ] Rate limiting prevents abuse
- [ ] Audit log captures all AI→backend actions

### Performance Requirements
- [ ] AI response < 5s (p95)
- [ ] Context retrieval < 100ms
- [ ] Action execution < 2s
- [ ] Graceful degradation when AI slow/unavailable

### Quality Requirements
- [ ] Unit test coverage > 80% for new code
- [ ] Integration tests for critical flows
- [ ] Documentation complete and accurate
- [ ] Code reviewed and approved

---

**Next Steps:** Proceed to implementation following the migration path above.
