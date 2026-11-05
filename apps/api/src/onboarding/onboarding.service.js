const prisma = require('../common/prisma');
const { sendReplyButtons } = require('../services/whatsapp.service');
const { hashPin } = require('../compliance/pin.service');
const config = require('../config/env');

const FUND_ACCOUNT_BUTTON = 'sendam_fund_account';

// Looks up the user a registration token belongs to, without mutating
// anything — used by the GET the browser form makes on load to prefill the
// name field and confirm the link is still good before showing the form.
// Also the shared re-entry point for every step below: the token, not a
// client-supplied user id, is the only credential this flow ever trusts.
const findByRegistrationToken = async (token) => {
  if (!token) return null;
  const user = await prisma.user.findUnique({ where: { registrationToken: token } });
  if (!user) return null;
  if (user.registrationTokenExpiresAt && Date.now() > new Date(user.registrationTokenExpiresAt).getTime()) {
    return null;
  }
  return user;
};

// Step 1 of the onboarding form: name, terms acceptance, and PIN. Does not
// touch the wallet or WhatsApp — the token stays alive (not burned here) so
// step 2 (provisionWallet) can still use it, and so a passkey registration
// ceremony can happen in between. hashPin enforces the 4-6 digit format
// itself (throws if invalid), so this doesn't duplicate that check.
const saveSetup = async ({ token, name, acceptedTerms, pin }) => {
  const user = await findByRegistrationToken(token);
  if (!user) return null;

  const preferredName = name && name.trim() ? name.trim() : user.preferredName;

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      preferredName,
      termsAcceptedAt: acceptedTerms ? new Date() : user.termsAcceptedAt,
      pinHash: hashPin(pin),
      pinSetAt: new Date(),
    },
  });

  return { user: updated };
};

// Final setup step: the selected wallet is provisioned from WhatsApp first;
// this step verifies the user accepted the terms and set a PIN, then burns
// the token so it cannot be replayed.
const provisionWallet = async ({ token }) => {
  const user = await findByRegistrationToken(token);
  if (!user) return null;
  if (!user.termsAcceptedAt || !user.pinHash) {
    throw new Error('Finish setting up your PIN and accepting the terms to activate your wallet.');
  }

  // WhatsApp onboarding now provisions the selected network before asking the
  // user to set a PIN. Never fall back to the historical default chain here:
  // an old or replayed setup link must not silently create a Lisk wallet.
  const existingWallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
  if (!existingWallet) {
    throw new Error('Choose and create a wallet from WhatsApp before finishing setup.');
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      registrationToken: null,
      registrationTokenExpiresAt: null,
      // Grant the onboarding tier. Tier 0 carries {daily: 0, single: 0}
      // limits, so a user left there can never complete a payment — which is
      // how every first send used to fail. See config.compliance.onboardingKycTier
      // for the policy knob and its caveat.
      ...(config.compliance.onboardingKycTier > (user.kycTier || 0)
        ? { kycTier: config.compliance.onboardingKycTier }
        : {}),
    },
  });

  // Keep the KYC profile in step with the tier we just granted, including for
  // users who already had a tier-0 profile from an earlier failed send.
  if (config.compliance.onboardingKycTier > 0) {
    await prisma.kycProfile.upsert({
      where: { userId: updated.id },
      create: {
        userId: updated.id,
        provider: config.compliance.provider,
        tier: config.compliance.onboardingKycTier,
        status: 'approved',
      },
      update: { tier: config.compliance.onboardingKycTier, status: 'approved' },
    });
  }

  const wallet = existingWallet;
  const hasPasskey = Boolean(await prisma.webauthnCredential.findFirst({ where: { userId: updated.id } }));

  await sendReplyButtons(updated.phoneNumber, {
    bodyText: `Congratulations${updated.preferredName ? `, ${updated.preferredName}` : ''}! Your SendAm verification and wallet setup are complete. Your payment PIN is set${hasPasskey ? ' and your passkey is enabled' : ''}.\n\nWallet address: ${wallet.address}\n\nTap below to check funding options.`,
    buttons: [{ id: FUND_ACCOUNT_BUTTON, title: 'Fund account' }],
  });

  return { user: updated, wallet };
};

module.exports = {
  findByRegistrationToken,
  saveSetup,
  provisionWallet,
  FUND_ACCOUNT_BUTTON,
};
