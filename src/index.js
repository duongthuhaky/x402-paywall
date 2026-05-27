/**
 * Minimal Express server demonstrating the x402 Paywall Middleware.
 *
 * Start:  npm start  (or: node src/index.js)
 *
 * Test the paywall:
 *   # Without payment — gets 402
 *   curl -s http://localhost:3000/api/data | jq
 *
 *   # With mock proof — gets 200
 *   curl -s -H 'X-Payment-Proof: x402-mock-5' http://localhost:3000/api/data | jq
 */

require('dotenv').config();

const express = require('express');
const x402Paywall = require('./middleware');

const app = express();
const PORT = process.env.PORT || 3000;

// --- Public (unprotected) endpoint ---
app.get('/', (_req, res) => {
  res.json({ status: 'ok', message: 'x402 Paywall Middleware is running' });
});

// --- Paywalled endpoints ---
app.use('/api', x402Paywall());

app.get('/api/data', (req, res) => {
  res.json({
    success: true,
    data: {
      message: 'Here is your premium data!',
      timestamp: new Date().toISOString(),
      paid: req.x402?.amount || 'unknown',
    },
  });
});

app.get('/api/premium', (req, res) => {
  res.json({
    success: true,
    data: {
      tier: 'premium',
      insights: 'Top-secret analytics unlocked.',
      paid: req.x402?.amount || 'unknown',
    },
  });
});

// --- Start ---
app.listen(PORT, () => {
  console.log(`[x402-paywall] Server listening on http://localhost:${PORT}`);
  console.log('[x402-paywall] Paywalled routes: /api/data, /api/premium');
});
