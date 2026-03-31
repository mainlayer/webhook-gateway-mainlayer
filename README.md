# webhook-gateway-mainlayer

[![CI](https://github.com/mainlayer/webhook-gateway-mainlayer/actions/workflows/ci.yml/badge.svg)](https://github.com/mainlayer/webhook-gateway-mainlayer/actions/workflows/ci.yml)
[![npm version](https://badge.fury.io/js/webhook-gateway-mainlayer.svg)](https://badge.fury.io/js/webhook-gateway-mainlayer)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Production-ready webhook gateway that routes webhooks to registered endpoints and bills **per delivery** via [Mainlayer](https://mainlayer.fr).

Perfect for SaaS integrations, event platforms, notification services, and AI agent infrastructures that need metered access control.

## Features

- **Per-delivery billing** — charge users for each webhook delivered
- **Entitlement checks** — 402 Payment Required when credits depleted
- **Endpoint management** — register, list, delete webhook endpoints
- **Authentication** — optional Bearer token authentication for management routes
- **Payload forwarding** — preserve headers, custom event types, idempotency keys
- **Request logging** — structured logs with timing and error details
- **Production-ready** — comprehensive error handling and validation

## Quick Start

```bash
# Install dependencies
npm install

# Set up credentials
export MAINLAYER_API_KEY=your_api_key
export MAINLAYER_RESOURCE_ID=your_resource_id
export GATEWAY_API_TOKEN=your_management_token  # optional

# Start server
npm run dev
```

## API Reference

### Health Check

```bash
curl http://localhost:3000/health
```

Response:
```json
{ "status": "ok", "timestamp": "...", "endpoints": 2 }
```

### Register Endpoint (with auth)

```bash
curl -X POST http://localhost:3000/endpoints \
  -H "Authorization: Bearer $GATEWAY_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://my-app.com/webhooks/incoming",
    "description": "My app webhook handler",
    "secret": "my-signing-secret"
  }'
```

Response (201):
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "url": "https://my-app.com/webhooks/incoming",
  "description": "My app webhook handler",
  "createdAt": "2024-01-01T00:00:00Z",
  "deliveryCount": 0
}
```

### List Endpoints

```bash
curl -H "Authorization: Bearer $GATEWAY_API_TOKEN" \
  http://localhost:3000/endpoints
```

### Get Endpoint Details

```bash
curl -H "Authorization: Bearer $GATEWAY_API_TOKEN" \
  http://localhost:3000/endpoints/{endpoint_id}
```

### Delete Endpoint

```bash
curl -X DELETE \
  -H "Authorization: Bearer $GATEWAY_API_TOKEN" \
  http://localhost:3000/endpoints/{endpoint_id}
```

### Send Webhook

```bash
curl -X POST http://localhost:3000/webhooks/{endpoint_id} \
  -H "Content-Type: application/json" \
  -H "X-Event-Type: order.completed" \
  -H "Idempotency-Key: req_123" \
  -d '{"orderId": "ord_xyz", "amount": 4999}'
```

Response (200):
```json
{
  "delivered": true,
  "endpointId": "550e8400-e29b-41d4-a716-446655440000",
  "forwardStatus": 200,
  "durationMs": 124,
  "transactionId": "txn_abc123",
  "creditsRemaining": 49
}
```

When insufficient credits:
```json
{
  "error": "Payment required",
  "detail": "Insufficient credits. Top up at https://mainlayer.fr",
  "upgradeUrl": "https://mainlayer.fr"
}
```

### Get Delivery Stats

```bash
curl -H "Authorization: Bearer $GATEWAY_API_TOKEN" \
  http://localhost:3000/webhooks/{endpoint_id}/stats
```

Response:
```json
{
  "endpointId": "550e8400-e29b-41d4-a716-446655440000",
  "deliveryCount": 42,
  "createdAt": "2024-01-01T00:00:00Z"
}
```

## Billing Flow

1. **Webhook arrives** at `POST /webhooks/:endpointId`
2. **Validation** — endpoint exists, payload size OK
3. **Credit check** — Mainlayer verifies sufficient credits
4. **Consumption** — 1 credit deducted from endpoint owner
5. **If insufficient** — returns `402 Payment Required`
6. **If success** — payload forwarded to registered URL
7. **Response** — caller receives delivery status + transaction ID

## Environment Variables

```bash
# Required
MAINLAYER_API_KEY=mlk_xxxxxxxxxxxxxxxx     # Mainlayer API key
MAINLAYER_RESOURCE_ID=res_xxxxxxxx         # Resource to bill

# Optional
GATEWAY_API_TOKEN=token_xxxxxxxx           # Bearer token for /endpoints routes
PORT=3000                                   # Server port (default: 3000)
NODE_ENV=production                         # production or development
```

## Headers

### Request Headers

- `X-Event-Type` — Event type for billing metadata (default: "webhook")
- `Idempotency-Key` — Request ID for deduplication
- `X-*` — Custom headers are forwarded to endpoint

### Response Headers

- `X-RateLimit-*` — Rate limit information (if applicable)

### Forwarded Headers

The gateway adds these headers when forwarding to endpoints:

- `X-Gateway-Endpoint-Id` — Endpoint ID
- `X-Gateway-Event-Type` — Event type
- `X-Gateway-Forwarded-At` — ISO timestamp
- `X-Gateway-Secret` — Endpoint secret (for HMAC signing)
- `Idempotency-Key` — Request ID (if provided)

## Architecture

```
src/
├── index.ts              # Express app, middleware, routes
├── billing.ts            # Mainlayer credit consumption
├── registry.ts           # Endpoint registry (in-memory)
└── routes/
    └── webhooks.ts       # Webhook receive + forward logic
```

## Testing

```bash
npm test                  # Run all tests
npm test -- --coverage    # With coverage report
npm run lint              # Check code style
```

## Production Checklist

- [ ] Replace in-memory registry with persistent database (PostgreSQL, MongoDB)
- [ ] Add request signing/HMAC verification for inbound webhooks
- [ ] Implement retry logic with exponential backoff for failed deliveries
- [ ] Add webhook delivery logs and audit trail
- [ ] Set up monitoring/alerting on delivery failures
- [ ] Use strong API tokens and rotate regularly
- [ ] Enable rate limiting on public endpoints
- [ ] Deploy behind a reverse proxy with TLS
- [ ] Configure CORS policy appropriately
- [ ] Add request size limits and timeouts

## Examples

See `/examples` directory for:
- `register-endpoint.ts` — Register endpoint and list
- `send-webhook.ts` — Send webhooks to registered endpoints

## Support

- Documentation: [mainlayer.fr/docs](https://mainlayer.fr/docs)
- GitHub: [github.com/mainlayer/webhook-gateway-mainlayer](https://github.com/mainlayer/webhook-gateway-mainlayer)
- Issues: [github.com/mainlayer/webhook-gateway-mainlayer/issues](https://github.com/mainlayer/webhook-gateway-mainlayer/issues)
