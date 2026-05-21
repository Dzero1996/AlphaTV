import { describe, it, expect, vi } from "vitest";
import { ComposeExecutor } from "../executors/compose.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(): ExecutionContext {
  return {
    providers: {} as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("ComposeExecutor", () => {
  const executor = new ComposeExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["videoClip", "audioTrack"]);
    expect(executor.outputResourceType).toBe("finalVideo");
  });

  it("builds a composition recipe from clips", async () => {
    const result = await executor.execute(
      { type: "compose", outputFormat: "mp4", fps: 24 },
      {
        videoClip: [
          {
            frame: {
              line: {
                narration: "Hello",
                visualDescription: "",
                durationMs: 5000,
              },
              imageUrl: "",
              prompt: "",
              modelId: "",
            },
            videoUrl: "https://example.com/v.mp4",
            durationMs: 5000,
            modelId: "replicate",
          },
        ],
        audioTrack: {
          url: "https://example.com/a.mp3",
          volume: 1.0,
          startMs: 0,
          loop: false,
          label: "voiceover",
        },
      },
      mockCtx(),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.recipe.clips).toHaveLength(1);
      expect(result.data.recipe.audioTracks).toHaveLength(1);
      expect(result.data.recipe.subtitleSrt.length).toBeGreaterThan(0);
    }
  });

  it("rejects empty clips", async () => {
    const result = await executor.execute(
      { type: "compose" },
      { videoClip: [] },
      mockCtx(),
    );
    expect(result.ok).toBe(false);
  });

  it("builds recipe without audio track", async () => {
    const result = await executor.execute(
      { type: "compose" },
      {
        videoClip: [
          {
            frame: {
              line: {
                narration: "Hello",
                visualDescription: "",
                durationMs: 5000,
              },
              imageUrl: "",
              prompt: "",
              modelId: "",
            },
            videoUrl: "https://example.com/v.mp4",
            durationMs: 5000,
            modelId: "replicate",
          },
        ],
      },
      mockCtx(),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.recipe.audioTracks).toHaveLength(0);
    }
  });
});
