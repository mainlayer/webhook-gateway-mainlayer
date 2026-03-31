import { v4 as uuidv4 } from "uuid";

export interface Endpoint {
  id: string;
  url: string;
  description?: string;
  secret?: string;
  createdAt: Date;
  deliveryCount: number;
}

export interface RegisterOptions {
  url: string;
  description?: string;
  secret?: string;
}

/**
 * In-memory endpoint registry.
 * Replace with a database (Postgres, Redis, etc.) for production.
 */
export class EndpointRegistry {
  private endpoints = new Map<string, Endpoint>();

  register(options: RegisterOptions): Endpoint {
    if (!options.url) {
      throw new Error("url is required");
    }

    try {
      new URL(options.url);
    } catch {
      throw new Error(`Invalid URL: ${options.url}`);
    }

    const endpoint: Endpoint = {
      id: uuidv4(),
      url: options.url,
      description: options.description,
      secret: options.secret,
      createdAt: new Date(),
      deliveryCount: 0,
    };

    this.endpoints.set(endpoint.id, endpoint);
    return endpoint;
  }

  get(id: string): Endpoint | undefined {
    return this.endpoints.get(id);
  }

  list(): Endpoint[] {
    return Array.from(this.endpoints.values());
  }

  delete(id: string): boolean {
    return this.endpoints.delete(id);
  }

  incrementDelivery(id: string): void {
    const ep = this.endpoints.get(id);
    if (ep) ep.deliveryCount++;
  }

  size(): number {
    return this.endpoints.size;
  }
}

// Singleton registry
export const registry = new EndpointRegistry();
