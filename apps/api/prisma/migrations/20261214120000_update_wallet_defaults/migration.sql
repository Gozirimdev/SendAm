ALTER TABLE "Wallet" ALTER COLUMN "provider" SET DEFAULT 'privy';
ALTER TABLE "Wallet" ALTER COLUMN "primaryChain" SET DEFAULT 'ethereum';
ALTER TABLE "Wallet" ALTER COLUMN "supportedChains" SET DEFAULT ARRAY['ethereum']::TEXT[];
ALTER TABLE "Wallet" ALTER COLUMN "network" SET DEFAULT 'privy';
ALTER TABLE "Escrow" ALTER COLUMN "chain" SET DEFAULT 'ethereum';
