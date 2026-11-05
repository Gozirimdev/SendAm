const prisma = require('../common/prisma');

const hasCompletedKyc = async (user) => {
  if (!user?.id || Number(user.kycTier || 0) < 1) return false;
  const profile = await prisma.kycProfile.findUnique({
    where: { userId: user.id },
    select: { status: true, tier: true },
  });
  return profile?.status === 'approved' && Number(profile.tier || 0) >= 1;
};

module.exports = { hasCompletedKyc };
