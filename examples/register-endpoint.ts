/**
 * Example: Register a webhook endpoint with the gateway
 */

const GATEWAY_URL = process.env.GATEWAY_URL || "http://localhost:3000";

async function registerEndpoint() {
  const response = await fetch(`${GATEWAY_URL}/endpoints`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: "https://my-app.example.com/webhooks/incoming",
      description: "My app's webhook handler",
      secret: "my-signing-secret-12345",
    }),
  });

  if (!response.ok) {
    const err = await response.json();
    console.error("Failed to register:", err);
    process.exit(1);
  }

  const endpoint = await response.json();
  console.log("Endpoint registered:");
  console.log(`  ID:  ${endpoint.id}`);
  console.log(`  URL: ${endpoint.url}`);
  console.log(`\nSend webhooks to: POST ${GATEWAY_URL}/webhooks/${endpoint.id}`);
  console.log("\nBilling: each delivery costs 1 credit (via Mainlayer).");
  return endpoint;
}

async function listEndpoints() {
  const response = await fetch(`${GATEWAY_URL}/endpoints`);
  const endpoints = await response.json();
  console.log(`\nRegistered endpoints (${endpoints.length}):`);
  for (const ep of endpoints) {
    console.log(`  [${ep.id.slice(0, 8)}...] ${ep.url} (${ep.deliveryCount} deliveries)`);
  }
}

registerEndpoint()
  .then(() => listEndpoints())
  .catch(console.error);
