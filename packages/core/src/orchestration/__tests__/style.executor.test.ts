import { describe, it, expect, vi } from "vitest";
import { StyleExecutor } from "../executors/style.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(structuredResult: unknown): ExecutionContext {
  const cap = {
    capability: "llm" as const,
    complete: vi.fn(),
    completeStructured: vi
      .fn()
      .mockResolvedValue({ ok: true, data: structuredResult }),
  };
  return {
    providers: {
      getAdapterCapability: vi.fn().mockReturnValue(cap),
      listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]),
    } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("StyleExecutor", () => {
  const executor = new StyleExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["worldSetting"]);
    expect(executor.outputResourceType).toBe("style");
  });

  it("generates a visual style", async () => {
    const result = await executor.execute(
      {
        type: "style",
        providerId: "deepseek",
        stylePrompt: "Studio Ghibli meets Blade Runner",
      },
      {
        worldSetting: { name: "Neo Tokyo", atmosphere: "neon-drenched" },
      },
      mockCtx({
        visualStyle: "Anime noir",
        colorPalette: "Neon blues and deep blacks",
        lighting: "High contrast",
        description: "Ghibli painterly style with cyberpunk edge",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.visualStyle).toBe("Anime noir");
    }
  });

  it("generates a style without world setting", async () => {
    const result = await executor.execute(
      { type: "style", providerId: "deepseek", stylePrompt: "Watercolor painting" },
      {},
      mockCtx({
        visualStyle: "Watercolor",
        colorPalette: "Soft pastels",
        lighting: "Natural light",
        description: "Soft watercolor illustrations",
      }),
    );
    expect(result.ok).toBe(true);
  });
});
