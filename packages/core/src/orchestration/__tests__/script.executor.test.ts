import { describe, it, expect, vi } from "vitest";
import { ScriptExecutor } from "../executors/script.executor";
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

describe("ScriptExecutor", () => {
  const executor = new ScriptExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["character"]);
    expect(executor.outputResourceType).toBe("script");
  });

  it("generates a script with character context injected", async () => {
    const json = JSON.stringify({
      title: "The Last Commit",
      lines: [
        {
          narration: "张远 stared at the screen",
          visualDescription: "Dim room, monitor glow",
          durationMs: 5000,
        },
      ],
    });
    const result = await executor.execute(
      { type: "script", providerId: "deepseek", genre: "sci-fi" },
      {
        character: {
          name: "张远",
          appearance: "瘦削",
          personality: "执着",
          background: "AI engineer",
          referenceImages: [],
        },
      },
      mockCtx(json),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.title).toBe("The Last Commit");
  });

  it("works without character resource", async () => {
    const json = JSON.stringify({ title: "Untitled", lines: [] });
    const result = await executor.execute(
      { type: "script", providerId: "deepseek" },
      {},
      mockCtx(json),
    );
    expect(result.ok).toBe(true);
  });

  it("returns error on bad JSON", async () => {
    const result = await executor.execute(
      { type: "script", providerId: "deepseek" },
      {},
      mockCtx("not json"),
    );
    expect(result.ok).toBe(false);
  });
});
