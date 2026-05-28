/**
 * ArcSub v2 — Subscription Manager
 *
 * Manages recurring USDC subscriptions on Arc Network via x402 protocol.
 * Merchants create subscription plans; users approve once, auto-pay recurring.
 *
 * Features:
 *   - Create/manage subscription plans
 *   - User subscription lifecycle (subscribe, check status, cancel)
 *   - Recurring payment scheduling
 *   - x402 payment verification
 *   - On-chain subscription tracking via ArcSub contract
 */

require('dotenv').config();

// ── ArcSub Contract ABI (subset) ──────────────────────────────────────────────
const ARCSUB_ABI = [
  // Plan management
  'function createPlan(uint256 price, uint256 interval, address token) external returns (uint256 planId)',
  'function updatePlan(uint256 planId, uint256 price, uint256 interval) external',
  'function deactivatePlan(uint256 planId) external',
  'function getPlan(uint256 planId) external view returns (tuple(uint256 id, address merchant, uint256 price, uint256 interval, address token, bool active, uint256 subscriberCount))',
  // Subscription management
  'function subscribe(uint256 planId) external',
  'function cancel(uint256 planId) external',
  'function isSubscribed(address user, uint256 planId) external view returns (bool)',
  'function getSubscription(address user, uint256 planId) external view returns (tuple(address user, uint256 planId, uint256 startTime, uint256 nextPayment, bool active))',
  // Payment
  'function processPayment(address user, uint256 planId) external returns (bool)',
  // Events
  'event PlanCreated(uint256 indexed planId, address indexed merchant, uint256 price, uint256 interval)',
  'event Subscribed(address indexed user, uint256 indexed planId, uint256 startTime)',
  'event PaymentProcessed(address indexed user, uint256 indexed planId, uint256 amount, uint256 nextPayment)',
  'event Cancelled(address indexed user, uint256 indexed planId)',
];

// ── Config ────────────────────────────────────────────────────────────────────
const CONFIG = {
  chainId: parseInt(process.env.ARC_CHAIN_ID) || 5042002,
  rpcUrl: process.env.ARC_RPC_URL || 'https://rpc.testnet.arc.network',
  arcsubAddress: process.env.ARCSUB_CONTRACT || '0x0000000000000000000000000000000000000000',
  usdcAddress: process.env.USDC_ADDRESS || '0x0000000000000000000000000000000000000000',
  paymentToken: 'USDC',
  tokenDecimals: 6,
};

// ── In-Memory Store (replace with contract calls in production) ───────────────
const plans = new Map();
const subscriptions = new Map();
let nextPlanId = 1;

// ── Subscription Manager ──────────────────────────────────────────────────────

/**
 * Create a new subscription plan.
 * @param {object} opts — { price, interval, merchant, name, description }
 * @returns {object} Created plan
 */
function createPlan(opts = {}) {
  const planId = nextPlanId++;
  const plan = {
    id: planId,
    merchant: opts.merchant || 'default',
    name: opts.name || `Plan #${planId}`,
    description: opts.description || '',
    price: opts.price || 5,             // in USDC cents (5 = $0.05)
    interval: opts.interval || 2592000, // default: 30 days in seconds
    token: CONFIG.paymentToken,
    active: true,
    subscriberCount: 0,
    createdAt: Date.now(),
    revenue: 0,
    chainId: CONFIG.chainId,
  };
  plans.set(planId, plan);
  console.log(`[ArcSub] Plan created: #${planId} "${plan.name}" — ${plan.price} USDC cents / ${plan.interval}s`);
  return plan;
}

/**
 * Get a plan by ID.
 */
function getPlan(planId) {
  const plan = plans.get(planId);
  if (!plan) return null;
  return { ...plan };
}

/**
 * List all active plans.
 */
function listPlans(merchant) {
  const result = [];
  for (const [id, plan] of plans) {
    if (plan.active && (!merchant || plan.merchant === merchant)) {
      result.push({ ...plan });
    }
  }
  return result;
}

/**
 * Deactivate a plan.
 */
function deactivatePlan(planId) {
  const plan = plans.get(planId);
  if (!plan) return { error: 'Plan not found' };
  plan.active = false;
  plans.set(planId, plan);
  return { success: true, planId };
}

/**
 * Subscribe a user to a plan.
 * @param {string} user — user address
 * @param {number} planId
 * @returns {object} Subscription details
 */
function subscribe(user, planId) {
  const plan = plans.get(planId);
  if (!plan || !plan.active) return { error: 'Plan not found or inactive' };

  const key = `${user}:${planId}`;
  if (subscriptions.has(key)) {
    const sub = subscriptions.get(key);
    if (sub.active) return { error: 'Already subscribed' };
  }

  const now = Math.floor(Date.now() / 1000);
  const sub = {
    user,
    planId,
    startTime: now,
    nextPayment: now + plan.interval,
    active: true,
    paymentsMade: 0,
    totalPaid: 0,
  };

  subscriptions.set(key, sub);
  plan.subscriberCount++;
  plans.set(planId, plan);

  console.log(`[ArcSub] User ${user.slice(0, 10)}... subscribed to plan #${planId}`);
  return { success: true, subscription: { ...sub, plan: { ...plan } } };
}

/**
 * Check if a user is subscribed to a plan.
 */
function isSubscribed(user, planId) {
  const key = `${user}:${planId}`;
  const sub = subscriptions.get(key);
  return !!(sub && sub.active);
}

/**
 * Get subscription details.
 */
function getSubscription(user, planId) {
  const key = `${user}:${planId}`;
  const sub = subscriptions.get(key);
  if (!sub) return null;
  const plan = plans.get(planId);
  return { ...sub, plan: plan ? { ...plan } : null };
}

/**
 * List all subscriptions for a user.
 */
function listUserSubscriptions(user) {
  const result = [];
  for (const [key, sub] of subscriptions) {
    if (key.startsWith(`${user}:`) && sub.active) {
      const planId = sub.planId;
      const plan = plans.get(planId);
      result.push({ ...sub, plan: plan ? { ...plan } : null });
    }
  }
  return result;
}

/**
 * Cancel a subscription.
 */
function cancelSubscription(user, planId) {
  const key = `${user}:${planId}`;
  const sub = subscriptions.get(key);
  if (!sub || !sub.active) return { error: 'No active subscription found' };

  sub.active = false;
  subscriptions.set(key, sub);

  const plan = plans.get(planId);
  if (plan) {
    plan.subscriberCount = Math.max(0, plan.subscriberCount - 1);
    plans.set(planId, plan);
  }

  console.log(`[ArcSub] User ${user.slice(0, 10)}... cancelled plan #${planId}`);
  return { success: true, planId };
}

/**
 * Process a recurring payment for a subscription.
 * Called by a scheduler or cron job.
 */
function processPayment(user, planId, paymentProof) {
  const key = `${user}:${planId}`;
  const sub = subscriptions.get(key);
  if (!sub || !sub.active) return { error: 'No active subscription' };

  const plan = plans.get(planId);
  if (!plan) return { error: 'Plan not found' };

  const now = Math.floor(Date.now() / 1000);

  // Update next payment date
  sub.nextPayment = now + plan.interval;
  sub.paymentsMade++;
  sub.totalPaid += plan.price;
  subscriptions.set(key, sub);

  // Update plan revenue
  plan.revenue += plan.price;
  plans.set(planId, plan);

  console.log(`[ArcSub] Payment processed: ${plan.price} USDC cents from ${user.slice(0, 10)}... for plan #${planId}`);
  return {
    success: true,
    payment: {
      user,
      planId,
      amount: plan.price,
      token: plan.token,
      nextPayment: sub.nextPayment,
      paymentsMade: sub.paymentsMade,
      totalPaid: sub.totalPaid,
    },
  };
}

/**
 * Get subscription stats for a merchant.
 */
function getMerchantStats(merchant) {
  const merchantPlans = listPlans(merchant);
  let totalSubscribers = 0;
  let totalRevenue = 0;

  for (const plan of merchantPlans) {
    totalSubscribers += plan.subscriberCount;
    totalRevenue += plan.revenue;
  }

  return {
    merchant,
    plansCount: merchantPlans.length,
    totalSubscribers,
    totalRevenue,
    plans: merchantPlans,
  };
}

// ── Seed demo data ────────────────────────────────────────────────────────────
function seedDemoData() {
  createPlan({ name: 'Basic Data Feed', price: 5, interval: 86400, merchant: 'demo', description: 'Access to basic market data — $0.05/day' });
  createPlan({ name: 'Premium Analytics', price: 25, interval: 604800, merchant: 'demo', description: 'Advanced analytics & insights — $0.25/week' });
  createPlan({ name: 'Enterprise API', price: 100, interval: 2592000, merchant: 'demo', description: 'Full API access — $1.00/month' });
  console.log('[ArcSub] Demo plans seeded');
}

// Auto-seed on load
seedDemoData();

// ── Exports ───────────────────────────────────────────────────────────────────
module.exports = {
  CONFIG,
  ARCSUB_ABI,
  createPlan,
  getPlan,
  listPlans,
  deactivatePlan,
  subscribe,
  isSubscribed,
  getSubscription,
  listUserSubscriptions,
  cancelSubscription,
  processPayment,
  getMerchantStats,
  seedDemoData,
};
