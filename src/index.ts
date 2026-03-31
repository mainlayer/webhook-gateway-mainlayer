import express, { Request, Response, NextFunction } from "express";
import { registry } from "./registry";
import { webhookRouter } from "./routes/webhooks";

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;
const API_TOKEN = process.env.GATEWAY_API_TOKEN;

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// Request logging middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - start;
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
  });
  next();
});

// Authentication middleware for management routes
const authenticate = (req: Request, res: Response, next: NextFunction) => {
  if (!API_TOKEN) {
    // No token required if not configured
    return next();
  }

  const authHeader = req.headers.authorization;
  const token = authHeader?.replace("Bearer ", "");

  if (token !== API_TOKEN) {
    res.status(401).json({ error: "Unauthorized: invalid or missing token" });
    return;
  }

  next();
};

// Health check
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    endpoints: registry.size(),
  });
});

// Endpoint management with auth
app.post("/endpoints", authenticate, (req: Request, res: Response) => {
  const { url, description, secret } = req.body;

  if (!url) {
    res.status(400).json({ error: "url is required" });
    return;
  }

  try {
    const endpoint = registry.register({ url, description, secret });
    res.status(201).json({
      id: endpoint.id,
      url: endpoint.url,
      description: endpoint.description,
      createdAt: endpoint.createdAt,
      deliveryCount: endpoint.deliveryCount,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get("/endpoints", authenticate, (_req: Request, res: Response) => {
  const endpoints = registry.list().map((ep) => ({
    id: ep.id,
    url: ep.url,
    description: ep.description,
    createdAt: ep.createdAt,
    deliveryCount: ep.deliveryCount,
  }));
  res.json(endpoints);
});

app.get("/endpoints/:id", authenticate, (req: Request, res: Response) => {
  const endpoint = registry.get(req.params.id);
  if (!endpoint) {
    res.status(404).json({ error: "Endpoint not found" });
    return;
  }

  res.json({
    id: endpoint.id,
    url: endpoint.url,
    description: endpoint.description,
    createdAt: endpoint.createdAt,
    deliveryCount: endpoint.deliveryCount,
  });
});

app.delete("/endpoints/:id", authenticate, (req: Request, res: Response) => {
  const deleted = registry.delete(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: "Endpoint not found" });
    return;
  }
  res.status(204).send();
});

// Webhook delivery route
app.use("/webhooks", webhookRouter);

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Not found" });
});

// Error handler
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[error]", err);
  res.status(500).json({
    error: "Internal server error",
    ...(process.env.NODE_ENV === "development" && { details: err.message })
  });
});

// Start server only when not in test
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Webhook gateway running on port ${PORT}`);
    console.log(`Register endpoints: POST /endpoints`);
    console.log(`Send webhooks: POST /webhooks/:endpointId`);
    console.log(`Health check: GET /health`);
    if (API_TOKEN) {
      console.log(`Authentication: Bearer token required`);
    }
    console.log(`Billing powered by Mainlayer: https://mainlayer.fr`);
  });
}

export default app;
