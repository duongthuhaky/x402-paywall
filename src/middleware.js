/**
 * x402 Paywall Middleware — ArcSub v2
 *
 * Intercepts HTTP requests and enforces x402 nanopayment.
 * Supports two modes:
 *   - 'paywall' (default): one-time payment per request
 *   - 'subscription': recurring subscription verification
 *
 * Chain: Arc Network (5042002), USDC (6 decimals)
 */

const pricing = require('./pricing');

/** Try to load the Circle x402 client; fall back to mock for dev/CI. */
let x402Client;
try {
  x402Client = require('@circle-fin/x402-batching');
} catch (_) {
  console.warn('[x402-paywall] @circle-fin/x402-batching not installed — using mock verifier');
  x402Client = mockX402Client();
}

/** Minimal mock for local development / CI */
function mockX402Client() {
  return {
    verifyPaymentProof(proof) {
      if (proof && proof.startsWith('x402-mock-')) {
        return { valid: true, amount: proof.split('-')[2] || 'unknown' };
      }
      return { valid: false, reason: 'invalid or missing payment proof' };
    },
    createPaymentChallenge(endpoint, price, token, chainId) {
      return {
        network: chainId,
        token,
        amount: price,
        payTo: '0xArcSubPaywallAddress000000000000000',
        endpoint,
        paymentHeader: 'X-Payment-Proof',
      };
    },
  };
}

/**
 * Main middleware factory.
 * @param {object} [opts]
 * @param {string} [opts.mode] — 'paywall' or 'subscription'
 * @param {object} [opts.pricing] — custom pricing config
 * @returns {function} Express middleware
 */
function x402Paywall(opts = {}) {
  const mode = opts.mode || 'paywall';
  const prices = opts.pricing || pricing;

  return function x402Middleware(req, res, next) {
    const endpoint = req.path;
    const method = req.method;

    // Determine price
    let price;
    if (mode === 'subscription') {
      // For subscription endpoints, use tier-based pricing
      const planId = req.body?.planId;
      price = prices.subscription?.[planId] ?? prices.subscription?.default ?? 5;
    } else {
      // Pay-per-request pricing
      price = prices.endpoints?.[endpoint] ?? prices.default ?? 1;
    }

    const token = prices.token || 'USDC';
    const chainId = prices.chainId || 5042002; // Arc Network by default

    // Extract payment proof
    const paymentProof =
      req.headers['x-payment-proof'] ||
      req.headers['x-402-payment'] ||
      '';

    // Verify
    const verification = x402Client.verifyPaymentProof(paymentProof);

    if (verification.valid) {
      req.x402 = {
        paid: true,
        amount: verification.amount,
        proof: paymentProof,
        mode,
      };
      return next();
    }

    // 402 Payment Required
    const challenge = x402Client.createPaymentChallenge(endpoint, price, token, chainId);

    res.status(402).json({
      error: 'Payment Required',
      message: mode === 'subscription'
        ? 'This endpoint requires an x402 subscription payment in USDC on Arc.'
        : 'This endpoint requires an x402 nanopayment in USDC on Arc.',
      payment: {
        network: challenge.network,
        networkName: 'Arc Testnet',
        token: challenge.token,
        amount: challenge.amount,
        amountDisplay: `${(challenge.amount / 100).toFixed(2)} USDC`, // cents → USDC
        payTo: challenge.payTo,
        endpoint: challenge.endpoint,
        paymentHeader: challenge.paymentHeader,
        help: 'Include proof in the X-Payment-Proof header.',
        mode,
      },
    });
  };
}

module.exports = x402Paywall;
