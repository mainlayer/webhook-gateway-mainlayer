/**
 * Example: Send a webhook through the gateway
 *
 * The gateway will:
 * 1. Look up the endpoint
 * 2. Bill 1 credit via Mainlayer
 * 3. Forward the payload to the registered URL
 */

const GATEWAY_URL = process.env.GATEWAY_URL || "http://localhost:3000";
const ENDPOINT_ID = process.env.ENDPOINT_ID || "YOUR_ENDPOINT_ID_HERE";

async function sendWebhook() {
  const payload = {
    event: "order.completed",
    orderId: "ord_abc123",
    customerId: "cust_xyz456",
    amount: 4999, // cents
    currency: "USD",
    timestamp: new Date().toISOString(),
  };

  console.log(`Sending webhook to endpoint: ${ENDPOINT_ID}`);
  console.log("Payload:", JSON.stringify(payload, null, 2));

  const response = await fetch(`${GATEWAY_URL}/webhooks/${ENDPOINT_ID}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Event-Type": payload.event,
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json();

  if (response.status === 402) {
    console.error("\nPayment required. Add credits at:", result.upgradeUrl);
    return;
  }

  if (response.status === 404) {
    console.error("\nEndpoint not found. Register one first.");
    return;
  }

  console.log("\nDelivery result:");
  console.log(`  Delivered:     ${result.delivered}`);
  console.log(`  Forward status: ${result.forwardStatus}`);
  console.log(`  Duration:      ${result.durationMs}ms`);

  if (result.error) {
    console.log(`  Error:         ${result.error}`);
  }
}

async function checkStats() {
  const response = await fetch(`${GATEWAY_URL}/webhooks/${ENDPOINT_ID}/stats`);
  if (response.ok) {
    const stats = await response.json();
    console.log(`\nEndpoint stats: ${stats.deliveryCount} total deliveries`);
  }
}

sendWebhook()
  .then(() => checkStats())
  .catch(console.error);
