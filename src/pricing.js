/**
 * Pricing configuration for x402 paywalled endpoints — ArcSub v2
 *
 * Two pricing models:
 *   1. Pay-per-request: one-time fee per API call
 *   2. Subscription: recurring plan tiers
 *
 * All prices in USDC cents (1 = $0.01 USDC, 6 decimals on Arc)
 */

const pricing = {
  // Default pay-per-request price
  default: 1, // 1 USDC cent ($0.01)

  // Per-endpoint pricing (pay-per-request mode)
  endpoints: {
    '/api/data': 5,
    '/api/premium': 25,
  },

  // Subscription plan pricing (in USDC cents)
  subscription: {
    default: 5,
    // Plan-specific overrides
    1: 5,    // Basic Data Feed — $0.05/day
    2: 25,   // Premium Analytics — $0.25/week
    3: 100,  // Enterprise API — $1.00/month
  },

  // Token & chain config
  token: 'USDC',
  chainId: 5042002, // Arc Network testnet
  chainName: 'Arc',
  tokenDecimals: 6,
};

module.exports = pricing;
