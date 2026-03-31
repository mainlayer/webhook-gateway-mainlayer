import { Router, Request, Response } from "express";
import { registry } from "../registry";
import { billDelivery } from "../billing";

export const webhookRouter = Router();

const MAINLAYER_API_KEY = process.env.MAINLAYER_API_KEY || "";
const MAINLAYER_RESOURCE_ID = process.env.MAINLAYER_RESOURCE_ID || "";

const MAX_PAYLOAD_SIZE = 1024 * 100; // 100KB
const FORWARD_TIMEOUT_MS = 10_000; // 10 seconds

interface DeliveryResult {
  delivered: boolean;
  endpointId: string;
  forwardStatus: number;
  durationMs: number;
  transactionId?: string;
  creditsRemaining?: number;
  error?: string;
}

/**
 * POST /webhooks/:endpointId
 *
 * Workflow:
 * 1. Validate endpoint exists
 * 2. Check payload size
 * 3. Bill the owner via Mainlayer (if configured)
 * 4. Forward the payload to the registered URL
 * 5. Return 200 with delivery status
 */
webhookRouter.post("/:endpointId", async (req: Request, res: Response) => {
  const { endpointId } = req.params;
  const startTime = Date.now();

  try {
    // 1. Validate endpoint
    const endpoint = registry.get(endpointId);
    if (!endpoint) {
      res.status(404).json({ error: `Endpoint ${endpointId} not found` });
      return;
    }

    // 2. Prepare payload
    const payloadString = JSON.stringify(req.body);
    const payloadBytes = Buffer.byteLength(payloadString, "utf-8");

    if (payloadBytes > MAX_PAYLOAD_SIZE) {
      res.status(413).json({
        error: "Payload too large",
        maxBytes: MAX_PAYLOAD_SIZE,
        receivedBytes: payloadBytes,
      });
      return;
    }

    const eventType = (req.headers["x-event-type"] as string) || "webhook";
    const idempotencyKey = req.headers["idempotency-key"] as string | undefined;

    // 3. Bill before forwarding (if configured)
    let transactionId: string | undefined;
    let creditsRemaining: number | undefined;

    if (MAINLAYER_API_KEY && MAINLAYER_RESOURCE_ID) {
      const billing = await billDelivery({
        apiKey: MAINLAYER_API_KEY,
        resourceId: MAINLAYER_RESOURCE_ID,
        endpointId,
        eventType,
        payloadBytes,
      });

      if (!billing.success) {
        console.warn("[webhooks] Billing failed for endpoint", {
          endpointId,
          error: billing.error,
        });

        res.status(402).json({
          error: "Payment required",
          detail: billing.error,
          upgradeUrl: "https://mainlayer.fr",
        });
        return;
      }

      transactionId = billing.transactionId;
      creditsRemaining = billing.creditsRemaining;
    }

    // 4. Forward the webhook
    const forwardStart = Date.now();
    let forwardStatus: number;
    let forwardError: string | undefined;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Gateway-Endpoint-Id": endpointId,
        "X-Gateway-Event-Type": eventType,
        "X-Gateway-Forwarded-At": new Date().toISOString(),
        "User-Agent": "Mainlayer-Gateway/1.0",
      };

      // Include idempotency key if provided
      if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
      }

      // Forward the secret reference (not the actual secret)
      if (endpoint.secret) {
        headers["X-Gateway-Secret"] = endpoint.secret;
      }

      // Copy original X- headers
      for (const [key, value] of Object.entries(req.headers)) {
        if (
          key.toLowerCase().startsWith("x-") &&
          !key.toLowerCase().startsWith("x-gateway") &&
          key.toLowerCase() !== "x-forwarded-for"
        ) {
          headers[key] = String(value);
        }
      }

      const response = await fetch(endpoint.url, {
        method: "POST",
        headers,
        body: payloadString,
        signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
      });

      forwardStatus = response.status;
      registry.incrementDelivery(endpointId);

      console.info("[webhooks] Delivery success", {
        endpointId,
        status: forwardStatus,
        bytes: payloadBytes,
      });
    } catch (err: any) {
      forwardStatus = 0;
      forwardError = err.message || "Forward failed";

      console.error("[webhooks] Delivery failed", {
        endpointId,
        error: forwardError,
      });
    }

    const durationMs = Date.now() - forwardStart;
    const success = forwardStatus >= 200 && forwardStatus < 300;

    const result: DeliveryResult = {
      delivered: success,
      endpointId,
      forwardStatus,
      durationMs,
      ...(transactionId && { transactionId }),
      ...(creditsRemaining !== undefined && { creditsRemaining }),
      ...(forwardError && { error: forwardError }),
    };

    res.status(200).json(result);
  } catch (err: any) {
    console.error("[webhooks] Unexpected error", {
      endpointId: req.params.endpointId,
      error: err.message,
    });

    res.status(500).json({
      error: "Internal server error",
      ...(process.env.NODE_ENV === "development" && { details: err.message }),
    });
  }
});

/**
 * GET /webhooks/:endpointId/stats
 * Returns delivery statistics for an endpoint.
 */
webhookRouter.get("/:endpointId/stats", (req: Request, res: Response) => {
  const endpoint = registry.get(req.params.endpointId);
  if (!endpoint) {
    res.status(404).json({ error: "Endpoint not found" });
    return;
  }

  res.json({
    endpointId: endpoint.id,
    deliveryCount: endpoint.deliveryCount,
    createdAt: endpoint.createdAt,
    successRate: endpoint.deliveryCount > 0 ? "N/A - see logs for details" : "N/A",
  });
});
