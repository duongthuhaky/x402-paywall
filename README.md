# ArcSub v2 — x402 Subscription Manager

**"Stripe Subscription, but on Arc with agent payments"**

ArcSub v2 is a subscription management system built on **Arc Network** (Chain 5042002) using the **x402 nanopayment protocol**. Merchants create subscription plans; users approve once and pay recurring automatically via x402.

## Features

- **x402 Payment Integration** — All subscription actions verified via x402 nanopayments
- **Subscription Plans** — Create, manage, and price recurring plans
- **Recurring Payments** — Auto-process subscription renewals
- **Merchant Dashboard** — Track subscribers, revenue, and plan performance
- **User Management** — Subscribe, check status, cancel subscriptions
- **Arc Native** — USDC gas, 6 decimals, chain ID 5042002

## API Routes

### Public
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/plans` | List all active subscription plans |
| GET | `/api/plans/:id` | Get plan details |

### User (partially paywalled)
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/subscribe` | Subscribe to a plan (x402 paywalled) |
| GET | `/api/subscription/:id` | Check subscription status |
| GET | `/api/subscriptions` | List user's subscriptions |
| POST | `/api/cancel` | Cancel a subscription |
| POST | `/api/process-payment` | Process recurring payment (x402 paywalled) |

### Merchant
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/merchant/plans` | Create a new plan |
| GET | `/api/merchant/stats` | Get merchant dashboard stats |

## Demo Plans (auto-seeded)

| ID | Name | Price | Interval |
|----|------|-------|----------|
| 1 | Basic Data Feed | $0.05 | Daily |
| 2 | Premium Analytics | $0.25 | Weekly |
| 3 | Enterprise API | $1.00 | Monthly |

*Prices in USDC (6 decimals on Arc)*

## Quick Start

```bash
npm install
cp .env.example .env
npm start
```

## Testing

```bash
# List plans
curl http://localhost:3000/api/plans

# Subscribe (with mock proof)
curl -X POST http://localhost:3000/api/subscribe \
  -H 'Content-Type: application/json' \
  -H 'X-Payment-Proof: x402-mock-5' \
  -d '{"planId":1,"user":"0xTestUser123456789"}'

# Check subscription
curl 'http://localhost:3000/api/subscription/1?user=0xTestUser123456789'

# Cancel
curl -X POST http://localhost:3000/api/cancel \
  -H 'Content-Type: application/json' \
  -d '{"planId":1,"user":"0xTestUser123456789"}'
```

## Arc Network Config

| Config | Value |
|--------|-------|
| Chain ID | 5042002 |
| RPC | https://rpc.testnet.arc.network |
| Explorer | https://testnet.arcscan.app |
| Gas Token | USDC (6 decimals) |

## Roadmap

- [ ] On-chain ArcSub contract integration (Foundry/Solidity)
- [ ] Frontend merchant dashboard (Next.js)
- [ ] User wallet connect (wagmi/ethers)
- [ ] x402 protocol live verification
- [ ] Recurring payment scheduler/cron

## License

MIT
