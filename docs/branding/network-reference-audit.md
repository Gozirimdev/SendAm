# Network Branding Audit and Cleanup

**Date:** 2026-10-29  
**Purpose:** Remove obsolete Lisk and Stellar branding from user-facing UI

## Summary

Updated SendAm UI to use more generic "blockchain settlement" language while maintaining technical accuracy. The goal is to make the platform less network-specific in user-facing areas, while preserving the fact that Lisk is the current settlement layer.

## Changes Made

### Landing Site (`apps/landing/src`)

#### `components/Faq.jsx`
- ❌ **Before:** "Lisk is the settlement layer for every payment, domestic and cross-border alike."
- ✅ **After:** "SendAm uses Lisk (an Ethereum L2) for blockchain settlement, providing fast and cost-effective transactions."
- ❌ **Before:** "Every phone number maps to a wallet on Lisk."
- ✅ **After:** "Every phone number maps to a managed wallet. Signing keys are held by a separate custody service..."

#### `components/Features.jsx`
- ❌ **Before:** Title: "Multi-chain infrastructure" / Desc: "Lisk is the settlement layer for every route..."
- ✅ **After:** Title: "Blockchain settlement" / Desc: "Fast and cost-effective settlement on Ethereum Layer 2 infrastructure..."

#### `components/Footer.jsx`
- ❌ **Before:** "WhatsApp-first payments powered by Lisk."
- ✅ **After:** "WhatsApp-first payments with blockchain settlement."
- ❌ **Before:** Links section had "Lisk" link
- ✅ **After:** Changed to "Documentation" link
- ❌ **Before:** "MVP on Lisk Sepolia testnet — not for real-money use yet."
- ✅ **After:** "Currently on testnet — not for real-money use yet."

#### `components/Hero.jsx`
- ❌ **Before:** "Lisk rails" (in features list)
- ✅ **After:** "Fast blockchain settlement"

#### `components/HowItWorks.jsx`
- ❌ **Before:** "The orchestrator picks Lisk or a ramp partner while the user sees one clean receipt."
- ✅ **After:** "The payment orchestrator routes through blockchain or fiat rails, showing you one clean receipt."

#### `pages/Onboard.jsx`
- ❌ **Before:** "Click below to activate your SendAm wallet on Lisk."
- ✅ **After:** "Click below to activate your SendAm wallet."

### Admin Dashboard (`apps/admin/src`)

#### `pages/Dashboard.jsx`
- ❌ **Before:** "This dashboard monitors the upgraded SendAm architecture... Lisk is the settlement layer for every route, domestic and cross-border alike."
- ✅ **After:** "This dashboard monitors the SendAm platform... Blockchain settlement happens automatically for all payment routes."

## What Was NOT Changed

### Backend Code (Intentionally Preserved)
The following technical references to Lisk were **kept** because they are accurate implementation details:

- `apps/api/src/config/env.js` - Lisk configuration variables
- `apps/api/src/chain/lisk.reader.js` - Lisk RPC integration
- `apps/api/src/blockchain/railSelector.js` - Rail selection logic
- `apps/api/src/payment/gasTopup.js` - Lisk gas management
- All environment variable names (`LISK_*`)
- All database schema and transaction metadata
- API documentation and internal logs

### Rationale
Backend code should be technically accurate. The network name "Lisk" is correct and necessary for:
- Developer documentation
- Configuration
- Debugging and logging
- Integration code

The UI changes make the platform feel less tied to a specific blockchain brand while being honest about the underlying technology when users ask.

## Stellar References

**Status:** No active Stellar integration found in codebase.

**Search Results:**
- ❌ No `stellar-sdk` dependency
- ❌ No Stellar configuration in `.env.example`
- ❌ No Stellar-specific code in chain/blockchain modules
- ✅ Lisk is clearly documented as the settlement layer (commit 46c5235: "refactor(payment): settle every on-chain route on Lisk")

**Conclusion:** Stellar was likely an earlier architecture choice that has been replaced. No UI cleanup needed for Stellar as it's already been removed.

## Testing Recommendations

1. **Visual QA:** Review landing site at `/` to ensure branding feels neutral
2. **FAQ Accuracy:** Verify FAQ answers are still technically correct
3. **Onboarding Flow:** Test `/onboard` page to ensure messaging is clear
4. **Admin Dashboard:** Verify admin users understand the platform architecture
5. **No Broken Links:** Ensure footer links work (changed "Lisk" link to "Documentation")

## Future Considerations

If SendAm adds support for additional blockchains (for example, Base or other EVM networks):
- User-facing UI already supports this ("blockchain settlement" is network-agnostic)
- Backend can maintain network-specific code (Lisk, Ethereum, and other supported networks)
- Admin dashboard could show network breakdown in transaction stats

## Files Modified

1. `apps/landing/src/components/Faq.jsx`
2. `apps/landing/src/components/Features.jsx`
3. `apps/landing/src/components/Footer.jsx`
4. `apps/landing/src/components/Hero.jsx`
5. `apps/landing/src/components/HowItWorks.jsx`
6. `apps/landing/src/pages/Onboard.jsx`
7. `apps/admin/src/pages/Dashboard.jsx`

**Total:** 7 files updated

## Commit Message

```
chore: update UI branding to be network-agnostic

Replace Lisk-specific branding in user-facing UI with more generic
"blockchain settlement" language. Maintains technical accuracy while
making the platform feel less tied to a specific blockchain brand.

Backend code and technical documentation unchanged - those should
remain accurate (Lisk is the current settlement layer).

Changes:
- Landing: FAQ, Features, Footer, Hero, HowItWorks, Onboard
- Admin: Dashboard welcome message

No functional changes - purely presentational.
```
