const NETWORKS = {
  bitcoin: { asset: 'BTC', chain: 'bitcoin', label: 'Bitcoin (BTC)' },
  erc20: { asset: 'ETH', chain: 'ethereum', label: 'Ethereum (ETH)' },
  bep20: { asset: 'USDT', chain: 'bsc', label: 'BNB Smart Chain (USDT)' },
  trc20: { asset: 'USDT', chain: 'tron', label: 'Tron (USDT)' },
  solana: { asset: 'SOL', chain: 'solana', label: 'Solana (SOL)' },
  ripple: { asset: 'XRP', chain: 'xrp', label: 'XRP' },
  litecoin: { asset: 'LTC', chain: 'litecoin', label: 'Litecoin (LTC)' },
  base: { asset: 'USDC', chain: 'base', label: 'Base (USDC)' },
  dogecoin: { asset: 'DOGE', chain: 'dogecoin', label: 'Dogecoin (DOGE)' },
};

const getSupportedWalletNetworks = () =>
  Object.entries(NETWORKS).map(([network, details]) => ({ network, ...details }));

module.exports = { getSupportedWalletNetworks };
