/**
 * x402 Paywall Middleware — Unit Tests
 *
 * Tests the core middleware.js logic with mocked Express req/res objects.
 * Covers: 402 challenge response, valid proof acceptance, pricing resolution,
 * fallback mock client behavior, and header variation handling.
 *
 * NOTE: @circle-fin/x402-batching is mocked via __mocks__/ directory.
 *   jest.mock('@circle-fin/x402-batching') is called automatically.
 */

// ── Activate the manual mock ───────────────────────────────────────────
jest.mock('@circle-fin/x402-batching', () => ({
  verifyPaymentProof: jest.fn(),
  createPaymentChallenge: jest.fn(),
}), { virtual: true });

const x402Client = require('@circle-fin/x402-batching');
const x402Paywall = require('../src/middleware');

// ── Helpers ────────────────────────────────────────────────────────────

/**
 * Build a mock Express `req` object.
 */
function mockReq(overrides = {}) {
  return {
    path: '/api/data',
    headers: {},
    ...overrides,
  };
}

/**
 * Build a mock Express `res` object. Tracks status and json body.
 */
function mockRes() {
  const res = {};
  res.statusCode = 200;
  res._json = null;

  res.status = jest.fn(function (code) {
    res.statusCode = code;
    return res;
  });

  res.json = jest.fn(function (body) {
    res._json = body;
    return res;
  });

  return res;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('x402Paywall middleware', () => {
  let next;

  beforeEach(() => {
    jest.clearAllMocks();
    next = jest.fn();
  });

  // ─── 402 challenge flow ──────────────────────────────────────────────

  describe('when no payment proof is provided', () => {
    it('returns 402 Payment Required with a challenge', () => {
      const req = mockReq({ path: '/api/data' });
      const res = mockRes();

      // Arrange: verifyPaymentProof returns invalid
      x402Client.verifyPaymentProof.mockReturnValue({
        valid: false,
        reason: 'no proof',
      });

      // Arrange: createPaymentChallenge returns a challenge
      x402Client.createPaymentChallenge.mockReturnValue({
        network: 8453,
        token: 'USDC',
        amount: 5,
        payTo: '0xMock',
        endpoint: '/api/data',
        paymentHeader: 'X-Payment-Proof',
      });

      const middleware = x402Paywall();
      middleware(req, res, next);

      // next() must NOT be called
      expect(next).not.toHaveBeenCalled();

      // Status must be 402
      expect(res.status).toHaveBeenCalledWith(402);

      // Body must contain the payment challenge
      expect(res._json).toBeDefined();
      expect(res._json.error).toBe('Payment Required');
      expect(res._json.payment).toBeDefined();
      expect(res._json.payment.network).toBe(8453);
      expect(res._json.payment.token).toBe('USDC');
      expect(res._json.payment.amount).toBe(5);
    });
  });

  // ─── Valid proof acceptance ──────────────────────────────────────────

  describe('when a valid payment proof is provided', () => {
    it('calls next() and attaches x402 metadata to req', () => {
      const req = mockReq({
        path: '/api/data',
        headers: { 'x-payment-proof': 'valid-proof-abc' },
      });
      const res = mockRes();

      x402Client.verifyPaymentProof.mockReturnValue({
        valid: true,
        amount: '5',
      });

      const middleware = x402Paywall();
      middleware(req, res, next);

      // Must call next
      expect(next).toHaveBeenCalledTimes(1);

      // Must not set status or json
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();

      // req.x402 metadata must be attached
      expect(req.x402).toEqual({
        paid: true,
        amount: '5',
        proof: 'valid-proof-abc',
      });
    });
  });

  // ─── Alternate header: x-402-payment ─────────────────────────────────

  describe('header fallback', () => {
    it('reads from x-402-payment header when x-payment-proof is absent', () => {
      const req = mockReq({
        path: '/api/data',
        headers: { 'x-402-payment': 'alt-header-proof' },
      });
      const res = mockRes();

      x402Client.verifyPaymentProof.mockReturnValue({
        valid: true,
        amount: '10',
      });

      const middleware = x402Paywall();
      middleware(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.x402.proof).toBe('alt-header-proof');
    });

    it('prefers x-payment-proof over x-402-payment when both are present', () => {
      const req = mockReq({
        path: '/api/data',
        headers: {
          'x-payment-proof': 'primary-proof',
          'x-402-payment': 'fallback-proof',
        },
      });
      const res = mockRes();

      x402Client.verifyPaymentProof.mockReturnValue({
        valid: true,
        amount: '9',
      });

      const middleware = x402Paywall();
      middleware(req, res, next);

      expect(req.x402.proof).toBe('primary-proof');
    });
  });

  // ─── Pricing resolution ──────────────────────────────────────────────

  describe('pricing', () => {
    it('uses endpoint-specific price from pricing config', () => {
      const req = mockReq({ path: '/api/premium' });
      const res = mockRes();

      x402Client.verifyPaymentProof.mockReturnValue({
        valid: false,
        reason: 'no proof',
      });
      x402Client.createPaymentChallenge.mockReturnValue({});

      const middleware = x402Paywall();
      middleware(req, res, next);

      // Should use /api/premium price (25) from pricing.js
      expect(x402Client.createPaymentChallenge).toHaveBeenCalledWith(
        '/api/premium',
        25,         // from pricing.js
        'USDC',
        8453
      );
    });

    it('falls back to default price for unknown endpoints', () => {
      const req = mockReq({ path: '/api/unknown' });
      const res = mockRes();

      x402Client.verifyPaymentProof.mockReturnValue({
        valid: false,
        reason: 'no proof',
      });
      x402Client.createPaymentChallenge.mockReturnValue({});

      const middleware = x402Paywall();
      middleware(req, res, next);

      expect(x402Client.createPaymentChallenge).toHaveBeenCalledWith(
        '/api/unknown',
        1,          // default price from pricing.js
        'USDC',
        8453
      );
    });

    it('accepts custom pricing override via opts', () => {
      const req = mockReq({ path: '/custom/endpoint' });
      const res = mockRes();

      x402Client.verifyPaymentProof.mockReturnValue({
        valid: false,
        reason: 'no proof',
      });
      x402Client.createPaymentChallenge.mockReturnValue({});

      const customPricing = {
        default: 50,
        endpoints: { '/custom/endpoint': 100 },
        token: 'USDC',
        chainId: 1,
      };

      const middleware = x402Paywall({ pricing: customPricing });
      middleware(req, res, next);

      expect(x402Client.createPaymentChallenge).toHaveBeenCalledWith(
        '/custom/endpoint',
        100,
        'USDC',
        1
      );
    });
  });

  // ─── Empty proof string ──────────────────────────────────────────────

  describe('edge cases', () => {
    it('treats empty string proof as invalid', () => {
      const req = mockReq({
        path: '/api/data',
        headers: { 'x-payment-proof': '' },
      });
      const res = mockRes();

      x402Client.verifyPaymentProof.mockReturnValue({
        valid: false,
        reason: 'empty proof',
      });
      x402Client.createPaymentChallenge.mockReturnValue({
        amount: 5,
      });

      const middleware = x402Paywall();
      middleware(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(402);
    });
  });
});
