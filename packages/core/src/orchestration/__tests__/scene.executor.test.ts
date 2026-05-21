import { describe, it, expect, vi } from "vitest";
import { SceneExecutor } from "../executors/scene.executor";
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

describe("SceneExecutor", () => {
  const executor = new SceneExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["worldSetting"]);
    expect(executor.outputResourceType).toBe("scene");
  });

  it("generates a scene", async () => {
    const result = await executor.execute(
      { type: "scene", providerId: "deepseek", location: "Server room", mood: "tense" },
      { worldSetting: { name: "Neo Tokyo", atmosphere: "dystopian" } },
      mockCtx({
        location: "Subterranean server room",
        time: "3 AM",
        mood: "tense",
        description: "Blinking LEDs in darkness",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.location).toBe("Subterranean server room");
    }
  });

  it("generates a scene without world setting", async () => {
    const result = await executor.execute(
      { type: "scene", providerId: "deepseek", location: "Beach", mood: "calm" },
      {},
      mockCtx({
        location: "Beach",
        time: "sunset",
        mood: "calm",
        description: "Waves on the shore",
      }),
    );
    expect(result.ok).toBe(true);
  });
});
