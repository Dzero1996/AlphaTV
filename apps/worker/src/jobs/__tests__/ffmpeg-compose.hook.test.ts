import { describe, it, expect, vi } from "vitest";
import type { NodeExecutionResult, PostExecutionHook } from "@alphatv/core";

describe("createFfmpegHook", () => {
  function makeComposeResult(overrides?: Partial<NodeExecutionResult>): NodeExecutionResult {
    return {
      nodeId: "compose-1",
      nodeType: "compose",
      status: "completed",
      output: {
        url: "",
        durationMs: 0,
        format: "mp4" as const,
        recipe: { outputFormat: "mp4" as const, width: 1920, height: 1080, fps: 30, clips: [], transitions: [], audioTracks: [], subtitleConfig: { fontSize: 24, fontColor: "#FFFFFF", position: "bottom" as const, burnToVideo: false }, subtitleSrt: "" },
      },
      ...overrides,
    };
  }

  it("no-ops when no compose nodes exist", async () => {
    const { createFfmpegHook } = await import("../hooks/ffmpeg-compose.hook");
    const hook = createFfmpegHook("/tmp/storage", "exec-1");
    const results: Record<string, NodeExecutionResult> = {
      "script-1": {
        nodeId: "script-1", nodeType: "script", status: "completed",
        output: { title: "Test" },
      },
    };
    await expect(hook.execute(results, {})).resolves.toBeUndefined();
    // output should remain unchanged
    expect(results["script-1"]!.output).toEqual({ title: "Test" });
  });

  it("no-ops when compose node is not completed", async () => {
    const { createFfmpegHook } = await import("../hooks/ffmpeg-compose.hook");
    const hook = createFfmpegHook("/tmp/storage", "exec-1");
    const results: Record<string, NodeExecutionResult> = {
      "compose-1": makeComposeResult({ status: "failed" }),
    };
    await expect(hook.execute(results, {})).resolves.toBeUndefined();
  });

  it("sets renderStatus to failed when renderVideo throws", async () => {
    const { createFfmpegHook } = await import("../hooks/ffmpeg-compose.hook");
    const hook = createFfmpegHook("/tmp/storage", "exec-1");
    const result = makeComposeResult();
    const results: Record<string, NodeExecutionResult> = { "compose-1": result };

    await expect(hook.execute(results, {})).rejects.toThrow();
    expect((result.output as any).renderStatus).toBe("failed");
  });

  it("calls onProgress with progress messages", async () => {
    const { createFfmpegHook } = await import("../hooks/ffmpeg-compose.hook");
    const hook = createFfmpegHook("/tmp/storage", "exec-1");
    const progress: [string, number][] = [];
    const result = makeComposeResult();
    const results: Record<string, NodeExecutionResult> = { "compose-1": result };

    await hook.execute(results, {
      onProgress: (msg, pct) => progress.push([msg, pct]),
    }).catch(() => {});

    expect(progress.length).toBeGreaterThan(0);
    expect(progress[0]![0]).toBe("开始渲染视频...");
  });
});