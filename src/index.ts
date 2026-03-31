import express from "express";
import { registry } from "./registry";
import { webhookRouter } from "./routes/webhooks";

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// Health check
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Endpoint management
app.post("/endpoints", (req, res) => {
  const { url, description, secret } = req.body;

  if (!url) {
    res.status(400).json({ error: "url is required" });
    return;
  }

  try {
    const endpoint = registry.register({ url, description, secret });
    res.status(201).json(endpoint);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get("/endpoints", (_req, res) => {
  const endpoints = registry.list().map((ep) => ({
    id: ep.id,
    url: ep.url,
    description: ep.description,
    createdAt: ep.createdAt,
    deliveryCount: ep.deliveryCount,
  }));
  res.json(endpoints);
});

app.delete("/endpoints/:id", (req, res) => {
  const deleted = registry.delete(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: "Endpoint not found" });
    return;
  }
  res.status(204).send();
});

// Webhook delivery route
app.use("/webhooks", webhookRouter);

// Start server only when not in test
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Webhook gateway running on port ${PORT}`);
    console.log(`Register endpoints: POST /endpoints`);
    console.log(`Send webhooks: POST /webhooks/:endpointId`);
    console.log(`Billing powered by Mainlayer: https://mainlayer.fr`);
  });
}

export default app;
