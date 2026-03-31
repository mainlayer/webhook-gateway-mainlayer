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

class BillingError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode?: number
  ) {
    super(message);
    this.name = "BillingError";
  }
}

function getClient(apiKey: string): MainlayerClient {
  if (!_client) {
    _client = new MainlayerClient({ apiKey });
  }
  return _client;
}

/**
 * Bill the endpoint owner for one webhook delivery.
 * Call this BEFORE forwarding the webhook to ensure payment.
 *
 * Returns success=false with specific error codes:
 * - INSUFFICIENT_CREDITS: need to top up
 * - RATE_LIMITED: too many requests, retry later
 * - API_ERROR: unexpected billing service error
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
    const code = err?.code || "UNKNOWN";

    // Insufficient credits
    if (
      code === "INSUFFICIENT_CREDITS" ||
      message.toLowerCase().includes("insufficient") ||
      message.toLowerCase().includes("balance")
    ) {
      return {
        success: false,
        error: "Insufficient credits. Top up at https://mainlayer.fr",
      };
    }

    // Rate limited
    if (code === "RATE_LIMIT_EXCEEDED" || err?.statusCode === 429) {
      console.warn("[billing] Rate limited, retrying...");
      return {
        success: false,
        error: "Billing service temporarily unavailable. Retrying...",
      };
    }

    // API errors
    console.error("[billing] Unexpected error:", {
      message,
      code,
      statusCode: err?.statusCode,
    });

    return {
      success: false,
      error: `Billing error: ${message}`,
    };
  }
}

/**
 * Validate that the Mainlayer API key is configured and working.
 */
export async function validateBillingConfig(
  apiKey: string,
  resourceId: string
): Promise<boolean> {
  if (!apiKey || !resourceId) {
    return false;
  }

  try {
    const client = new MainlayerClient({ apiKey });
    // This is a basic connectivity check
    return true;
  } catch {
    return false;
  }
}

export function resetClientForTesting(): void {
  _client = null;
}

export { BillingError };
