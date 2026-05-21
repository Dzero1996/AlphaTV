import { describe, it, expect, vi } from "vitest";
import { CharacterExecutor } from "../executors/character.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(structuredResult: unknown): ExecutionContext {
  const cap = {
    capability: "llm" as const,
    complete: vi.fn(),
    completeStructured: vi.fn().mockResolvedValue({ ok: true, data: structuredResult }),
  };
  return {
    providers: {
      getAdapterCapability: vi.fn().mockReturnValue(cap),
      listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]),
    } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("CharacterExecutor", () => {
  const executor = new CharacterExecutor();

  it("has correct nodeType and resource declarations", () => {
    expect(executor.nodeType).toBe("character");
    expect(executor.inputResourceTypes).toEqual(["worldSetting"]);
    expect(executor.outputResourceType).toBe("character");
  });

  it("generates a character with world setting context", async () => {
    const char = {
      name: "张远",
      appearance: "瘦削，戴黑框眼镜",
      personality: "内向执着",
      background: "前黑客，现AI工程师",
      referenceImages: [],
    };
    const ctx = mockCtx(char);
    const result = await executor.execute(
      {
        type: "character",
        providerId: "deepseek",
        name: "张远",
        description: "A programmer",
        outputCount: 1,
      },
      {
        worldSetting: { name: "Neo Tokyo", atmosphere: "dystopian" },
      },
      ctx,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.name).toBe("张远");
    }
  });

  it("works without world setting", async () => {
    const char = { name: "Test", appearance: "", personality: "", background: "", referenceImages: [] };
    const result = await executor.execute(
      {
        type: "character",
        providerId: "deepseek",
        name: "Test",
        description: "test",
        outputCount: 1,
      },
      {},
      mockCtx(char),
    );
    expect(result.ok).toBe(true);
  });
});
