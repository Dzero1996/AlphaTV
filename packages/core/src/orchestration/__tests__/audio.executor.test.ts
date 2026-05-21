import { describe, it, expect, vi } from "vitest";
import { AudioExecutor } from "../executors/audio.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(): ExecutionContext {
  const cap = {
    capability: "text-to-speech" as const,
    generateSpeech: vi
      .fn()
      .mockResolvedValue({
        ok: true,
        data: { outputUrls: ["https://example.com/audio.mp3"] },
      }),
  };
  return {
    providers: {
      getAdapterCapability: vi.fn().mockReturnValue(cap),
      listByCapability: vi.fn().mockReturnValue([{ id: "minimax" }]),
    } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("AudioExecutor", () => {
  const executor = new AudioExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["script", "character"]);
    expect(executor.outputResourceType).toBe("audioTrack");
  });

  it("generates audio from script", async () => {
    const result = await executor.execute(
      { type: "audio", providerId: "minimax", voice: "zh-CN-XiaoxiaoNeural" },
      {
        script: {
          title: "test",
          lines: [
            { narration: "你好世界", visualDescription: "", durationMs: 3000 },
          ],
        },
      },
      mockCtx(),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.label).toBe("voiceover");
    }
  });

  it("rejects empty script", async () => {
    const result = await executor.execute(
      { type: "audio", providerId: "minimax" },
      { script: { title: "", lines: [] } },
      mockCtx(),
    );
    expect(result.ok).toBe(false);
  });
});
