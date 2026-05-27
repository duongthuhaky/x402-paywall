/**
 * x402 Paywall Middleware
 *
 * Intercepts HTTP requests and enforces x402 nanopayment:
 *   - If a valid x402 payment proof header is present, accept and forward.
 *   - Otherwise, return 402 Payment Required with a payment challenge.
 *
 * Compatible with Express. For Hono, the pattern is identical — just adapt
 * req/res references to the Hono context object.
 */

const pricing = require('./pricing');

/** Try to load the Circle x402 client; fall back to a mock for dev/CI. */
let x402Client;
try {
  x402Client = require('@circle-fin/x402-batching');
} catch (_) {
  console.warn('[x402-paywall] @circle-fin/x402-batching not installed — using mock verifier');
  x402Client = mockX402Client();
}

/** Minimal mock for local development / CI when the real package isn't available. */
function mockX402Client() {
  return {
    verifyPaymentProof(proof) {
      // Accept any proof starting with "x402-mock-" for local testing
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
        payTo: '0xMockPaywallAddress0123456789abcdef',
        endpoint,
        paymentHeader: 'X-Payment-Proof',
      };
    },
  };
}

/**
 * Main middleware factory.
 *
 * @param {object} [opts] Optional overrides.
 * @param {object} [opts.pricing] Custom pricing config (falls back to default).
 * @returns {function} Express middleware (req, res, next).
 */
function x402Paywall(opts = {}) {
  const prices = opts.pricing || pricing;

  return function x402Middleware(req, res, next) {
    // Determine price for the requested endpoint
    const endpoint = req.path;
    const price =
      prices.endpoints?.[endpoint] ?? prices.default ?? 1;
    const token = prices.token || 'USDC';
    const chainId = prices.chainId || 8453;

    // Extract payment proof from the standard x402 header
    const paymentProof =
      req.headers['x-payment-proof'] ||
      req.headers['x-402-payment'] ||
      '';

    // Verify the payment proof
    const verification = x402Client.verifyPaymentProof(paymentProof);

    if (verification.valid) {
      // Payment verified — attach proof details and continue
      req.x402 = { paid: true, amount: verification.amount, proof: paymentProof };
      return next();
    }

    // No valid payment — return 402 with payment challenge
    const challenge = x402Client.createPaymentChallenge(
      endpoint,
      price,
      token,
      chainId
    );

    res.status(402).json({
      error: 'Payment Required',
      message: 'This endpoint requires an x402 nanopayment in USDC.',
      payment: {
        network: challenge.network,
        token: challenge.token,
        amount: challenge.amount,
        payTo: challenge.payTo,
        endpoint: challenge.endpoint,
        paymentHeader: challenge.paymentHeader,
        help: 'Include proof in the X-Payment-Proof header.',
      },
    });
  };
}

module.exports = x402Paywall;
