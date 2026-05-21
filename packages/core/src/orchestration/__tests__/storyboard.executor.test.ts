import { describe, it, expect, vi } from "vitest";
import { StoryboardExecutor } from "../executors/storyboard.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(): ExecutionContext {
  const cap = {
    capability: "text-to-image" as const,
    generateImage: vi
      .fn()
      .mockResolvedValue({
        ok: true,
        data: { outputUrls: ["https://example.com/img.png"] },
      }),
  };
  return {
    providers: {
      getAdapterCapability: vi.fn().mockReturnValue(cap),
      listByCapability: vi.fn().mockReturnValue([{ id: "fal" }]),
    } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("StoryboardExecutor", () => {
  const executor = new StoryboardExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["script", "character", "scene"]);
    expect(executor.outputResourceType).toBe("storyboard");
  });

  it("generates storyboard frames injecting character and scene context", async () => {
    const ctx = mockCtx();
    const result = await executor.execute(
      { type: "storyboard", providerId: "fal", width: 1024, height: 576 },
      {
        script: {
          title: "test",
          lines: [
            {
              narration: "Hello",
              visualDescription: "A room",
              durationMs: 5000,
            },
          ],
        },
        character: {
          name: "张远",
          appearance: "瘦削，戴黑框眼镜",
          personality: "执着",
          background: "...",
          referenceImages: [],
        },
        scene: {
          location: "Server room",
          time: "night",
          mood: "tense",
          description: "Blinking LEDs",
        },
      },
      ctx,
    );
    expect(result.ok).toBe(true);
  });

  it("rejects empty script", async () => {
    const result = await executor.execute(
      { type: "storyboard", providerId: "fal" },
      { script: { title: "", lines: [] } },
      mockCtx(),
    );
    expect(result.ok).toBe(false);
  });

  it("generates storyboard without optional resources", async () => {
    const ctx = mockCtx();
    const result = await executor.execute(
      { type: "storyboard", providerId: "fal" },
      {
        script: {
          title: "test",
          lines: [{ narration: "Hello", visualDescription: "", durationMs: 5000 }],
        },
      },
      ctx,
    );
    expect(result.ok).toBe(true);
  });
});
