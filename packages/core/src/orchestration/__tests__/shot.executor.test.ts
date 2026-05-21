import { describe, it, expect, vi } from "vitest";
import { ShotExecutor } from "../executors/shot.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(): ExecutionContext {
  const cap = {
    capability: "image-to-video" as const,
    generateVideoFromImage: vi
      .fn()
      .mockResolvedValue({
        ok: true,
        data: { outputUrls: ["https://example.com/vid.mp4"] },
      }),
  };
  return {
    providers: {
      getAdapterCapability: vi.fn().mockReturnValue(cap),
      listByCapability: vi.fn().mockReturnValue([{ id: "replicate" }]),
    } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("ShotExecutor", () => {
  const executor = new ShotExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["storyboard"]);
    expect(executor.outputResourceType).toBe("videoClip");
  });

  it("generates video clips from storyboard frames", async () => {
    const result = await executor.execute(
      { type: "shot", providerId: "replicate" },
      {
        storyboard: {
          frames: [
            {
              line: {
                narration: "test",
                visualDescription: "test",
                durationMs: 5000,
              },
              imageUrl: "https://example.com/img.png",
              prompt: "test",
              modelId: "fal",
            },
          ],
        },
      },
      mockCtx(),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toHaveLength(1);
    }
  });

  it("rejects empty storyboard", async () => {
    const result = await executor.execute(
      { type: "shot", providerId: "replicate" },
      { storyboard: { frames: [] } },
      mockCtx(),
    );
    expect(result.ok).toBe(false);
  });
});
