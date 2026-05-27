/**
 * Manual mock for @circle-fin/x402-batching.
 * Used by Jest when the real package is not installed.
 */
module.exports = {
  verifyPaymentProof: jest.fn(),
  createPaymentChallenge: jest.fn(),
};
