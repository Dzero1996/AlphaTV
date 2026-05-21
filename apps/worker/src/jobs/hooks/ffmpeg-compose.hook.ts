import type { PostExecutionHook, FinalVideo } from "@alphatv/core";
import { renderVideo } from "../compose-job";
import path from "path";

export function createFfmpegHook(
  storageDir: string,
  executionId: string,
): PostExecutionHook {
  return {
    name: "ffmpeg-compose",
    dependsOn: [],
    async execute(results, hookCtx) {
      for (const [nodeId, result] of Object.entries(results)) {
        if (result.nodeType !== "compose" || result.status !== "completed") continue;

        const finalVideo = result.output as FinalVideo | undefined;
        if (!finalVideo?.recipe) continue;

        hookCtx.onProgress?.("开始渲染视频...", 0);

        try {
          const outputPath = path.join(storageDir, executionId, `${nodeId}-${Date.now()}.mp4`);
          const mp4Path = await renderVideo(finalVideo.recipe, outputPath, (pct) => {
            hookCtx.onProgress?.(`渲染中 ${pct}%`, pct);
          });

          result.output = {
            ...finalVideo,
            url: mp4Path,
            renderStatus: "completed" as const,
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          result.output = {
            ...finalVideo,
            renderStatus: "failed" as const,
          };
          throw err;
        }
      }
    },
  };
}
