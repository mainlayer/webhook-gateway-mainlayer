import request from "supertest";
import app from "../src/index";
import { registry } from "../src/registry";

// Mock @mainlayer/sdk
jest.mock("@mainlayer/sdk", () => ({
  MainlayerClient: jest.fn().mockImplementation(() => ({
    resources: {
      consume: jest.fn(),
    },
  })),
}));

// Mock node fetch for webhook forwarding
global.fetch = jest.fn();

import { MainlayerClient } from "@mainlayer/sdk";
import { resetClientForTesting } from "../src/billing";

describe("Webhook Gateway", () => {
  beforeEach(() => {
    // Clear registry state between tests
    registry.list().forEach((ep) => registry.delete(ep.id));
    jest.clearAllMocks();
    resetClientForTesting();
    delete process.env.MAINLAYER_API_KEY;
    delete process.env.MAINLAYER_RESOURCE_ID;
  });

  describe("GET /health", () => {
    it("returns 200 with status ok", async () => {
      const res = await request(app).get("/health");
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
    });
  });

  describe("POST /endpoints", () => {
    it("registers a new endpoint", async () => {
      const res = await request(app)
        .post("/endpoints")
        .send({ url: "https://example.com/hooks", description: "Test endpoint" });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeTruthy();
      expect(res.body.url).toBe("https://example.com/hooks");
    });

    it("returns 400 when url is missing", async () => {
      const res = await request(app).post("/endpoints").send({ description: "No URL" });
      expect(res.status).toBe(400);
    });

    it("returns 400 for invalid URL", async () => {
      const res = await request(app).post("/endpoints").send({ url: "not-a-url" });
      expect(res.status).toBe(400);
    });
  });

  describe("GET /endpoints", () => {
    it("returns empty array initially", async () => {
      const res = await request(app).get("/endpoints");
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it("returns registered endpoints", async () => {
      registry.register({ url: "https://a.example.com" });
      registry.register({ url: "https://b.example.com" });

      const res = await request(app).get("/endpoints");
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
    });
  });

  describe("DELETE /endpoints/:id", () => {
    it("deletes an endpoint", async () => {
      const ep = registry.register({ url: "https://example.com" });

      const res = await request(app).delete(`/endpoints/${ep.id}`);
      expect(res.status).toBe(204);
      expect(registry.get(ep.id)).toBeUndefined();
    });

    it("returns 404 for unknown id", async () => {
      const res = await request(app).delete("/endpoints/unknown-id");
      expect(res.status).toBe(404);
    });
  });

  describe("POST /webhooks/:endpointId", () => {
    it("returns 404 for unknown endpoint", async () => {
      const res = await request(app)
        .post("/webhooks/nonexistent")
        .send({ event: "test" });
      expect(res.status).toBe(404);
    });

    it("forwards webhook when no billing is configured", async () => {
      const ep = registry.register({ url: "https://target.example.com/hook" });

      (global.fetch as jest.Mock).mockResolvedValueOnce({ status: 200 });

      const res = await request(app)
        .post(`/webhooks/${ep.id}`)
        .send({ event: "order.created", orderId: "123" });

      expect(res.status).toBe(200);
      expect(res.body.delivered).toBe(true);
      expect(res.body.forwardStatus).toBe(200);
    });

    it("bills via Mainlayer and forwards webhook", async () => {
      process.env.MAINLAYER_API_KEY = "test-api-key";
      process.env.MAINLAYER_RESOURCE_ID = "res_test";

      const mockConsume = jest.fn().mockResolvedValueOnce({
        transactionId: "txn_123",
        remainingBalance: 49,
      });

      (MainlayerClient as jest.Mock).mockImplementation(() => ({
        resources: { consume: mockConsume },
      }));

      const ep = registry.register({ url: "https://target.example.com/hook" });
      (global.fetch as jest.Mock).mockResolvedValueOnce({ status: 200 });

      const res = await request(app)
        .post(`/webhooks/${ep.id}`)
        .send({ event: "payment.received" });

      expect(res.status).toBe(200);
      expect(mockConsume).toHaveBeenCalledWith(
        expect.objectContaining({ resourceId: "res_test", quantity: 1 })
      );
    });

    it("returns 402 when credits are insufficient", async () => {
      process.env.MAINLAYER_API_KEY = "test-key";
      process.env.MAINLAYER_RESOURCE_ID = "res_test";

      const mockConsume = jest.fn().mockRejectedValueOnce(
        new Error("insufficient balance")
      );

      (MainlayerClient as jest.Mock).mockImplementation(() => ({
        resources: { consume: mockConsume },
      }));

      const ep = registry.register({ url: "https://target.example.com/hook" });

      const res = await request(app)
        .post(`/webhooks/${ep.id}`)
        .send({ event: "test" });

      expect(res.status).toBe(402);
      expect(res.body.upgradeUrl).toBe("https://mainlayer.fr");
    });

    it("increments delivery count on success", async () => {
      const ep = registry.register({ url: "https://target.example.com/hook" });
      (global.fetch as jest.Mock).mockResolvedValue({ status: 200 });

      await request(app).post(`/webhooks/${ep.id}`).send({ event: "test" });
      await request(app).post(`/webhooks/${ep.id}`).send({ event: "test" });

      const stats = await request(app).get(`/webhooks/${ep.id}/stats`);
      expect(stats.body.deliveryCount).toBe(2);
    });

    it("handles forwarding errors gracefully", async () => {
      const ep = registry.register({ url: "https://target.example.com/hook" });
      (global.fetch as jest.Mock).mockRejectedValueOnce(new Error("Connection refused"));

      const res = await request(app)
        .post(`/webhooks/${ep.id}`)
        .send({ event: "test" });

      expect(res.status).toBe(200);
      expect(res.body.delivered).toBe(false);
      expect(res.body.error).toBeTruthy();
    });
  });
});
