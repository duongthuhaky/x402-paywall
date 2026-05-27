# x402 Paywall Middleware

> Turn any REST API into an **x402 paywalled endpoint** in 5 lines.

HTTP 402 Payment Required, reimagined as a real payment protocol. Agents and clients pay in USDC (via Circle nanopayments) for API access. This middleware handles the entire flow — challenge, verification, forwarding.

## Quick start

```bash
npm install
cp .env.example .env
npm start
```

## Paywall your API in 5 lines

```js
const express = require('express');
const x402Paywall = require('x402-paywall');
const app = express();

app.use('/api', x402Paywall());            // ← paywall activated
app.get('/api/data', (req, res) => {       // ← protected route
  res.json({ data: 'premium content' });   // ← only reached if paid
});
```

That's it. Every request to `/api/*` gets challenged with a 402 response unless a valid `X-Payment-Proof` header is present.

## How it works

```
Client                          x402 Paywall Server
  │                                     │
  │  GET /api/data                      │
  │────────────────────────────────────▶│  No payment proof → 402
  │  402 Payment Required               │
  │  { amount: 5, payTo: 0x..., ... }  │
  │◀────────────────────────────────────│
  │                                     │
  │  [Agent pays USDC, gets proof]      │
  │                                     │
  │  GET /api/data                      │
  │  X-Payment-Proof: <proof>           │
  │────────────────────────────────────▶│  Proof valid → 200
  │  200 OK + premium data              │
  │◀────────────────────────────────────│
```

## Testing with the built-in mock

No blockchain needed for local development:

```bash
# Without payment proof — returns 402
curl -s http://localhost:3000/api/data | jq

# With mock proof — returns 200
curl -s -H 'X-Payment-Proof: x402-mock-5' http://localhost:3000/api/data | jq
```

## Pricing

Edit `src/pricing.js` to set per-endpoint costs:

```js
module.exports = {
  default: 1,              // 1¢ USDC fallback
  endpoints: {
    '/api/data': 5,        // 5¢ USDC
    '/api/premium': 25,    // 25¢ USDC
  },
  token: 'USDC',
  chainId: 8453,           // Base
};
```

## With the real Circle x402 client

Install `@circle-fin/x402-batching` and configure your environment:

```
CIRCLE_API_KEY=your-key
CIRCLE_ENTITY_SECRET=your-secret
```

The middleware auto-detects the real client at startup and uses it for on-chain verification.

## Project structure

```
src/
├── index.js       # Express demo server
├── middleware.js   # Core paywall logic (check → 402 or forward)
└── pricing.js     # Endpoint pricing config
.env.example
package.json
README.md
```

## License

MIT
