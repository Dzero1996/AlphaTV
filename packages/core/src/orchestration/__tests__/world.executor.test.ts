import { describe, it, expect, vi } from "vitest";
import { WorldExecutor } from "../executors/world.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(completeResult: string): ExecutionContext {
  const cap = {
    capability: "llm" as const,
    complete: vi.fn().mockResolvedValue({ ok: true, data: completeResult }),
    completeStructured: vi.fn(),
  };
  return {
    providers: {
      getAdapterCapability: vi.fn().mockReturnValue(cap),
      listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]),
    } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("WorldExecutor", () => {
  const executor = new WorldExecutor();

  it("has correct nodeType and resource declarations", () => {
    expect(executor.nodeType).toBe("world");
    expect(executor.inputResourceTypes).toEqual([]);
    expect(executor.outputResourceType).toBe("worldSetting");
  });

  it("generates a world setting from a prompt", async () => {
    const json = JSON.stringify({
      name: "Neo Tokyo",
      description: "A cyberpunk city",
      era: "2089",
      location: "Tokyo Bay",
      atmosphere: "Neon-drenched",
    });
    const result = await executor.execute(
      { type: "world", providerId: "deepseek", prompt: "A cyberpunk Tokyo" },
      {},
      mockCtx(json),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.name).toBe("Neo Tokyo");
      expect(result.data.atmosphere).toBe("Neon-drenched");
    }
  });

  it("handles missing fields with defaults", async () => {
    const json = JSON.stringify({});
    const result = await executor.execute(
      { type: "world", providerId: "deepseek", prompt: "test" },
      {},
      mockCtx(json),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.name).toBe("Untitled World");
    }
  });

  it("returns error on JSON parse failure", async () => {
    const ctx = mockCtx("not json");
    const result = await executor.execute(
      { type: "world", providerId: "deepseek", prompt: "test" },
      {},
      ctx,
    );
    expect(result.ok).toBe(false);
  });
});
