import {
  AIProvider,
  Capability,
  ProviderAdapter,
  ProviderCapability,
  AdapterFactory,
} from "./types";
import { z } from "zod";

export class ProviderRegistry {
  private providers = new Map<string, AIProvider>();
  private factories = new Map<string, AdapterFactory>();

  register<S extends z.ZodSchema>(
    provider: AIProvider<S>,
    factory: AdapterFactory<S>
  ): void {
    if (this.providers.has(provider.id)) {
      throw new Error(`Provider "${provider.id}" is already registered`);
    }
    this.providers.set(provider.id, provider);
    this.factories.set(provider.id, factory as AdapterFactory);
  }

  getProvider(id: string): AIProvider | undefined {
    return this.providers.get(id);
  }

  createAdapter(id: string, config: unknown): ProviderAdapter {
    const factory = this.factories.get(id);
    if (!factory) {
      throw new Error(`No adapter factory registered for provider "${id}"`);
    }
    return factory(config);
  }

  listByCapability(capability: Capability): AIProvider[] {
    return Array.from(this.providers.values()).filter((p) =>
      p.capabilities.includes(capability)
    );
  }

  listAll(): AIProvider[] {
    return Array.from(this.providers.values());
  }

  getAdapterCapability<T extends ProviderCapability>(
    providerId: string,
    capability: Capability,
    config: unknown
  ): T {
    const adapter = this.createAdapter(providerId, config);
    const cap = adapter.getCapability<T>(capability);
    if (!cap) {
      throw new Error(
        `Provider "${providerId}" does not support capability "${capability}"`
      );
    }
    return cap;
  }
}

export const providerRegistry = new ProviderRegistry();
