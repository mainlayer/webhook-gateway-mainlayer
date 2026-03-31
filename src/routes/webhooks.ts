import { Router, Request, Response } from "express";
import { registry } from "../registry";
import { billDelivery } from "../billing";

export const webhookRouter = Router();

const MAINLAYER_API_KEY = process.env.MAINLAYER_API_KEY || "";
const MAINLAYER_RESOURCE_ID = process.env.MAINLAYER_RESOURCE_ID || "";

/**
 * POST /webhooks/:endpointId
 *
 * 1. Look up the registered endpoint
 * 2. Bill the owner via Mainlayer
 * 3. Forward the payload to the endpoint URL
 * 4. Return 200 with delivery status
 */
webhookRouter.post("/:endpointId", async (req: Request, res: Response) => {
  const { endpointId } = req.params;

  // 1. Look up endpoint
  const endpoint = registry.get(endpointId);
  if (!endpoint) {
    res.status(404).json({ error: `Endpoint ${endpointId} not found` });
    return;
  }

  const payloadString = JSON.stringify(req.body);
  const payloadBytes = Buffer.byteLength(payloadString, "utf-8");
  const eventType = (req.headers["x-event-type"] as string) || "webhook";

  // 2. Bill before forwarding
  if (MAINLAYER_API_KEY && MAINLAYER_RESOURCE_ID) {
    const billing = await billDelivery({
      apiKey: MAINLAYER_API_KEY,
      resourceId: MAINLAYER_RESOURCE_ID,
      endpointId,
      eventType,
      payloadBytes,
    });

    if (!billing.success) {
      res.status(402).json({
        error: "Payment required",
        detail: billing.error,
        upgradeUrl: "https://mainlayer.fr",
      });
      return;
    }
  }

  // 3. Forward the webhook
  const forwardStart = Date.now();
  let forwardStatus: number;
  let forwardError: string | undefined;

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Gateway-Endpoint-Id": endpointId,
      "X-Gateway-Event-Type": eventType,
      "X-Gateway-Forwarded-At": new Date().toISOString(),
    };

    // Forward the HMAC secret header if the endpoint has one
    if (endpoint.secret) {
      headers["X-Gateway-Secret"] = endpoint.secret;
    }

    // Copy original headers that start with X-
    for (const [key, value] of Object.entries(req.headers)) {
      if (key.toLowerCase().startsWith("x-") && !key.toLowerCase().startsWith("x-gateway")) {
        headers[key] = String(value);
      }
    }

    const response = await fetch(endpoint.url, {
      method: "POST",
      headers,
      body: payloadString,
      signal: AbortSignal.timeout(10_000), // 10s timeout
    });

    forwardStatus = response.status;
    registry.incrementDelivery(endpointId);
  } catch (err: any) {
    forwardStatus = 0;
    forwardError = err.message || "Forward failed";
  }

  const durationMs = Date.now() - forwardStart;
  const success = forwardStatus >= 200 && forwardStatus < 300;

  res.status(200).json({
    delivered: success,
    endpointId,
    forwardStatus,
    durationMs,
    ...(forwardError && { error: forwardError }),
  });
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
  });
});
