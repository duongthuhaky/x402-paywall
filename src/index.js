/**
 * ArcSub v2 — x402 Subscription Manager
 *
 * Express server with x402 paywall + subscription management.
 * Merchants create plans; users subscribe and pay recurring via x402.
 *
 * USP: "Stripe Subscription, but on Arc with agent payments"
 *
 * Start: npm start
 */

require('dotenv').config();

const express = require('express');
const x402Paywall = require('./middleware');
const arcsub = require('./subscription');

const app = express();
app.use(express.json());
const PORT = process.env.PORT || 3000;

// ── Public endpoints ──────────────────────────────────────────────────────────

app.get('/', (_req, res) => {
  res.json({
    name: 'ArcSub v2',
    version: '2.0.0',
    description: 'x402 Subscription Manager — Stripe for Arc Network',
    network: `Arc Testnet (${arcsub.CONFIG.chainId})`,
    docs: {
      plans: '/api/plans',
      subscribe: 'POST /api/subscribe',
      status: '/api/subscription/:planId',
      cancel: 'POST /api/cancel',
      merchant: '/api/merchant/stats',
    },
  });
});

// ── Subscription API (public read, protected write) ───────────────────────────

// List all active plans
app.get('/api/plans', (_req, res) => {
  const plans = arcsub.listPlans();
  res.json({ success: true, count: plans.length, plans });
});

// Get a specific plan
app.get('/api/plans/:planId', (req, res) => {
  const plan = arcsub.getPlan(parseInt(req.params.planId));
  if (!plan) return res.status(404).json({ error: 'Plan not found' });
  res.json({ success: true, plan });
});

// ── Paywalled endpoints (require x402 payment) ────────────────────────────────

const paywall = x402Paywall({ mode: 'subscription' });

// Subscribe to a plan (paywalled — user pays first payment via x402)
app.post('/api/subscribe', paywall, (req, res) => {
  const { planId, user } = req.body;
  if (!planId) return res.status(400).json({ error: 'planId required' });
  if (!user) return res.status(400).json({ error: 'user address required' });

  const result = arcsub.subscribe(user, parseInt(planId));
  if (result.error) return res.status(400).json(result);

  res.status(201).json({
    success: true,
    message: `Subscribed to plan #${planId}`,
    subscription: result.subscription,
    nextPayment: new Date(result.subscription.nextPayment * 1000).toISOString(),
  });
});

// Check subscription status
app.get('/api/subscription/:planId', (req, res) => {
  const user = req.query.user || req.headers['x-user-address'];
  if (!user) return res.status(400).json({ error: 'user address required (query or X-User-Address header)' });

  const planId = parseInt(req.params.planId);
  const sub = arcsub.getSubscription(user, planId);

  if (!sub) {
    return res.json({
      subscribed: false,
      message: 'Not subscribed to this plan',
      plan: arcsub.getPlan(planId),
    });
  }

  res.json({
    subscribed: sub.active,
    subscription: {
      startTime: new Date(sub.startTime * 1000).toISOString(),
      nextPayment: new Date(sub.nextPayment * 1000).toISOString(),
      paymentsMade: sub.paymentsMade,
      totalPaid: sub.totalPaid,
      active: sub.active,
    },
    plan: sub.plan,
  });
});

// List user's subscriptions
app.get('/api/subscriptions', (req, res) => {
  const user = req.query.user || req.headers['x-user-address'];
  if (!user) return res.status(400).json({ error: 'user address required' });

  const subs = arcsub.listUserSubscriptions(user);
  res.json({ success: true, count: subs.length, subscriptions: subs });
});

// Cancel subscription
app.post('/api/cancel', (req, res) => {
  const { planId, user } = req.body;
  if (!planId) return res.status(400).json({ error: 'planId required' });
  if (!user) return res.status(400).json({ error: 'user address required' });

  const result = arcsub.cancelSubscription(user, parseInt(planId));
  if (result.error) return res.status(400).json(result);

  res.json({ success: true, message: `Subscription to plan #${planId} cancelled` });
});

// Process recurring payment (could be called by cron/scheduler)
app.post('/api/process-payment', paywall, (req, res) => {
  const { planId, user, paymentProof } = req.body;
  if (!planId || !user) return res.status(400).json({ error: 'planId and user required' });

  const result = arcsub.processPayment(user, parseInt(planId), paymentProof);
  if (result.error) return res.status(400).json(result);

  res.json(result);
});

// ── Merchant API (create/manage plans) ────────────────────────────────────────

app.post('/api/merchant/plans', (req, res) => {
  const { name, price, interval, merchant, description } = req.body;
  if (!name || !price || !interval) {
    return res.status(400).json({ error: 'name, price, and interval required' });
  }

  const plan = arcsub.createPlan({ name, price, interval, merchant: merchant || 'default', description });
  res.status(201).json({ success: true, plan });
});

app.get('/api/merchant/stats', (req, res) => {
  const merchant = req.query.merchant || 'default';
  const stats = arcsub.getMerchantStats(merchant);
  res.json({ success: true, ...stats });
});

// ── Error handling ────────────────────────────────────────────────────────────

app.use((err, _req, res, _next) => {
  console.error('[ArcSub] Error:', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

// ── Start ─────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`\n╔══════════════════════════════════════════╗`);
  console.log(`║  ArcSub v2 — Subscription Manager       ║`);
  console.log(`║  Network: Arc Testnet (${arcsub.CONFIG.chainId})          ║`);
  console.log(`║  URL: http://localhost:${PORT}              ║`);
  console.log(`║  Token: ${arcsub.CONFIG.paymentToken} (${arcsub.CONFIG.tokenDecimals} decimals)                ║`);
  console.log(`╚══════════════════════════════════════════╝\n`);
  console.log('[ArcSub] API Routes:');
  console.log('  GET  /api/plans               — List plans');
  console.log('  GET  /api/plans/:id           — Get plan');
  console.log('  POST /api/subscribe           — Subscribe (x402 paywalled)');
  console.log('  GET  /api/subscription/:id    — Check status');
  console.log('  GET  /api/subscriptions       — List user subs');
  console.log('  POST /api/cancel              — Cancel subscription');
  console.log('  POST /api/process-payment     — Process recurring (x402 paywalled)');
  console.log('  POST /api/merchant/plans      — Create plan');
  console.log('  GET  /api/merchant/stats      — Merchant dashboard');
});
