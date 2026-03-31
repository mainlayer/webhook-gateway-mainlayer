import { MainlayerClient } from "@mainlayer/sdk";

export interface BillingResult {
  success: boolean;
  transactionId?: string;
  creditsRemaining?: number;
  error?: string;
}

export interface DeliveryBillingOptions {
  apiKey: string;
  resourceId: string;
  endpointId: string;
  eventType?: string;
  payloadBytes?: number;
}

let _client: MainlayerClient | null = null;

function getClient(apiKey: string): MainlayerClient {
  if (!_client) {
    _client = new MainlayerClient({ apiKey });
  }
  return _client;
}

/**
 * Bill the endpoint owner for one webhook delivery.
 * Call this BEFORE forwarding the webhook to ensure payment.
 */
export async function billDelivery(options: DeliveryBillingOptions): Promise<BillingResult> {
  const client = getClient(options.apiKey);

  try {
    const result = await client.resources.consume({
      resourceId: options.resourceId,
      quantity: 1,
      metadata: {
        endpointId: options.endpointId,
        eventType: options.eventType || "unknown",
        payloadBytes: String(options.payloadBytes || 0),
        billedAt: new Date().toISOString(),
      },
    });

    return {
      success: true,
      transactionId: result.transactionId,
      creditsRemaining: result.remainingBalance,
    };
  } catch (err: any) {
    const message = err?.message || "Billing error";

    if (message.toLowerCase().includes("insufficient") || message.toLowerCase().includes("balance")) {
      return {
        success: false,
        error: "Insufficient credits. Top up at https://mainlayer.fr",
      };
    }

    // Log unexpected errors but don't crash the gateway
    console.error("[billing] Unexpected error:", message);
    return {
      success: false,
      error: `Billing error: ${message}`,
    };
  }
}

export function resetClientForTesting(): void {
  _client = null;
}
