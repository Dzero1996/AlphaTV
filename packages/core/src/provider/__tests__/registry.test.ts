import { describe, it, expect } from "vitest";
import { z } from "zod";
import { ProviderRegistry } from "../registry";
import { AIProvider, Capability, ProviderAdapter } from "../types";

const testProvider: AIProvider<z.ZodObject<{ apiKey: z.ZodString }>> = {
  id: "test",
  name: "Test",
  description: "Test provider",
  category: "llm",
  capabilities: [Capability.LLM],
  configSchema: z.object({ apiKey: z.string().min(1) }),
  configFields: [{ key: "apiKey", label: "API Key", type: "password", required: true }],
};

function createAdapter(config: { apiKey: string }): ProviderAdapter {
  return {
    provider: testProvider,
    capabilities: [],
    getCapability() { return undefined; },
  };
}

describe("ProviderRegistry", () => {
  it("注册时无需类型强转即可通过编译", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    expect(registry.getProvider("test")).toBe(testProvider);
  });

  it("重复注册应抛出错误", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    expect(() => registry.register(testProvider, createAdapter)).toThrow(
      'Provider "test" is already registered'
    );
  });

  it("为未注册 provider 创建 adapter 应抛错", () => {
    const registry = new ProviderRegistry();
    expect(() => registry.createAdapter("nonexistent", {})).toThrow(
      'No adapter factory registered for provider "nonexistent"'
    );
  });

  it("按能力筛选提供者", () => {
    const registry = new ProviderRegistry();
    registry.register(testProvider, createAdapter);
    const llmProviders = registry.listByCapability(Capability.LLM);
    expect(llmProviders).toHaveLength(1);
    expect(llmProviders[0]!.id).toBe("test");

    const imageProviders = registry.listByCapability(Capability.TextToImage);
    expect(imageProviders).toHaveLength(0);
  });
});
