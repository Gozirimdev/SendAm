// Maps a sendam-ai /decode result onto the shape requestConfirmation()
// expects, or returns null if it's not an actionable SEND. Never trusts the
// amount blindly: compliance.service.js does Number(amount) comparisons
// against spend limits, and every comparison against NaN is false — a
// non-numeric amount would silently sail through those limit checks instead
// of being rejected. asset defaults to 'USDC' here for the confirmation
// message's display text (sendam-ai deliberately never guesses an asset);
// executePayment() has its own separate 'USDC' default for the actual
// transfer, so this default is about not showing the user "Amount: 5000
// null", not about execution correctness.
const mapDecodedIntent = (decoded) => {
  if (!decoded || decoded.intent !== 'SEND') return null;
  if (!decoded.recipient) return null;
  const amount = Number(decoded.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const intent = {
    amount: decoded.amount,
    asset: (decoded.asset || 'USDC').toUpperCase(),
    recipient: decoded.recipient,
  };
  Object.defineProperty(intent, 'assetExplicit', { value: Boolean(decoded.asset) });
  return intent;
};

// Local parse for "send <amount> [ASSET] to <recipient>" so the send flow keeps
// working even when sendam-ai is down. Produces the same intent shape as
// mapDecodedIntent; the AI decode remains the fallback for free-form phrasing.
const SEND_COMMAND_RE = /^send\s+([\d,]+(?:\.\d+)?)\s*([a-zA-Z]{2,6})?\s+to\s+(.+)$/i;
const parseSendCommand = (text) => {
  const match = String(text || '').trim().match(SEND_COMMAND_RE);
  if (!match) return null;
  const rawAmount = match[1].replace(/,/g, '');
  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const recipient = match[3].trim();
  if (!recipient) return null;
  const intent = { amount: rawAmount, asset: (match[2] || 'USDC').toUpperCase(), recipient };
  Object.defineProperty(intent, 'assetExplicit', { value: Boolean(match[2]) });
  return intent;
};

// Renders a wallet's token balances into a WhatsApp-friendly message. Pure (no
// network/WhatsApp I/O) so it can be unit-tested directly. `entries` is
// [{ symbol, amount, naira }] where naira is a number or null.
const formatWalletBalance = (entries) => {
  if (!entries.length) return 'Your SendAm wallet is empty. Add funds to get started.';
  const fmtAmount = (a) => Number(a).toLocaleString('en-NG', { maximumFractionDigits: 6 });
  const fmtNaira = (n) => `₦${Number(n).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
  const lines = entries.map((e) => {
    const naira = e.naira != null ? ` — ~${fmtNaira(e.naira)}` : '';
    return `• ${fmtAmount(e.amount)} ${e.symbol}${naira}`;
  });
  const total = entries.reduce((sum, e) => sum + (e.naira || 0), 0);
  const totalLine = total > 0 ? `\nTotal: ~${fmtNaira(total)}` : '';
  return `Your SendAm wallet\n${lines.join('\n')}${totalLine}`;
};

// sendam-ai reads the feeling behind the user's own words and opens in a
// matching tone rather than one fixed line every time — reply is the only
// field it fills in for GREETING (every other intent leaves it null), so a
// missing/empty reply here means something upstream is wrong, not that
// GREETING itself is unhandled. Fall back to a static line rather than
// silently treating it as an unrecognized message.
const FALLBACK_GREETING_REPLY = 'Hi! I can help you send money, check balance, receive money, start escrow, find cash-out agents, or show receipts.';

const resolveGreetingReply = (decoded) => {
  if (!decoded || decoded.intent !== 'GREETING') return null;
  return decoded.reply || FALLBACK_GREETING_REPLY;
};

const NAME_PITCH =
  "Hey! I'm SendAm — send and receive crypto right here on WhatsApp, no exchange or app needed. What should I call you?";

// sendam-ai reads tone but never receives a name, so it can't personalize its
// own GREETING copy — we do that locally by addressing the user before their
// (lowercased) reply, e.g. "Ada, hey! good to hear from you — ...".
const personalizeGreeting = (reply, name) => {
  if (!name || !reply) return reply;
  return `${name}, ${reply.charAt(0).toLowerCase()}${reply.slice(1)}`;
};

// Ways people ask for test money. Exact phrases plus a loose pattern, because
// this is the first thing a new tester reaches for and getting the wording
// wrong should not leave them stuck. Deliberately local rather than another
// sendam-ai round trip: it's a fixed command, not free-form intent.
const FUND_ME_COMMANDS = new Set([
  'fund me', 'fund', 'faucet', 'test funds', 'testnet funds', 'test money',
  'get usdc', 'request usdc', 'need usdc', 'free usdc', 'top up', 'topup',
]);
const FUND_ME_PATTERN = /\b(fund|faucet|top ?up)\b.*\b(me|wallet|account)\b|\b(get|request|need|send)\b.*\btest\b.*\b(usdc|funds?|money)\b/i;

// Exported so the phrasings are tested directly. A miss here doesn't fail
// loudly — it just falls through to the generic help reply — so the matching
// needs coverage of its own rather than being inferred from the happy path.
const matchesFundRequest = (text) => {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return false;
  return FUND_ME_COMMANDS.has(normalized) || FUND_ME_PATTERN.test(normalized);
};

module.exports = { mapDecodedIntent, parseSendCommand, formatWalletBalance, resolveGreetingReply, personalizeGreeting, matchesFundRequest };
