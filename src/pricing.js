/**
 * Pricing configuration for x402 paywalled endpoints.
 * Define costs per endpoint in USDC (or smallest unit, e.g., cents).
 */

const pricing = {
  // Default price when no endpoint-specific price is set
  default: 1, // 1 USDC cent (0.01 USDC)

  // Per-endpoint pricing overrides
  endpoints: {
    '/api/data': 5,
    '/api/premium': 25,
  },

  // Accepted token (USDC on Base by default)
  token: 'USDC',
  chainId: 8453, // Base mainnet
};

module.exports = pricing;
