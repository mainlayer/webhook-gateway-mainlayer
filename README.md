# webhook-gateway-mainlayer

[![CI](https://github.com/mainlayer/webhook-gateway-mainlayer/actions/workflows/ci.yml/badge.svg)](https://github.com/mainlayer/webhook-gateway-mainlayer/actions/workflows/ci.yml)
[![npm version](https://badge.fury.io/js/webhook-gateway-mainlayer.svg)](https://badge.fury.io/js/webhook-gateway-mainlayer)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

An Express.js webhook gateway that routes webhooks to registered endpoints and bills **per delivery** via [Mainlayer](https://mainlayer.fr).

Charge customers for each webhook delivered to their endpoint — ideal for SaaS integrations, event platforms, and notification services.

## Quick Start

```bash
npm install
export MAINLAYER_API_KEY=your_api_key
export MAINLAYER_RESOURCE_ID=your_resource_id
npm start
```

## API Reference

### Register an Endpoint

```bash
curl -X POST http://localhost:3000/endpoints \
  -H "Content-Type: application/json" \
  -d '{"url": "https://my-app.com/webhooks", "description": "My app"}'

# Response:
# { "id": "abc-123", "url": "https://my-app.com/webhooks", ... }
```

### Send a Webhook

```bash
curl -X POST http://localhost:3000/webhooks/abc-123 \
  -H "Content-Type: application/json" \
  -H "X-Event-Type: order.completed" \
  -d '{"orderId": "ord_xyz", "amount": 4999}'

# Response:
# { "delivered": true, "forwardStatus": 200, "durationMs": 124 }
```

### List Endpoints

```bash
curl http://localhost:3000/endpoints
```

### Delivery Stats

```bash
curl http://localhost:3000/webhooks/abc-123/stats
```

## Billing Flow

1. Webhook arrives at `POST /webhooks/:endpointId`
2. Gateway calls Mainlayer to deduct 1 credit from the endpoint owner
3. If credits are insufficient → `402 Payment Required`
4. If billing succeeds → payload is forwarded to the registered URL
5. Delivery status is returned to the sender

## Environment Variables

```bash
MAINLAYER_API_KEY=mlk_xxxxxxxxxxxxxxxx   # Your Mainlayer API key
MAINLAYER_RESOURCE_ID=res_xxxxxxxx       # Resource to bill against
PORT=3000                                 # Server port (default: 3000)
```

## Architecture

```
src/
├── index.ts           # Express app + endpoint management routes
├── billing.ts         # Mainlayer per-delivery billing
├── registry.ts        # In-memory endpoint registry
└── routes/
    └── webhooks.ts    # Webhook receive + bill + forward logic
```

## Production Notes

- Replace the in-memory `EndpointRegistry` with a database
- Add authentication to `/endpoints` management routes
- Implement HMAC signature verification for inbound webhooks
- Add retry logic for failed deliveries

Get your Mainlayer API key at [mainlayer.fr](https://mainlayer.fr).
