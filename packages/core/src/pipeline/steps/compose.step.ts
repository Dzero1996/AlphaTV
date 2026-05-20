import { ProviderError, type Result } from "../../provider/errors";
import type { PipelineStep, VideoClip, FinalVideo, PipelineContext } from "../types";

export class ComposeStep implements PipelineStep<VideoClip[], FinalVideo> {
  name = "ComposeStep";

  async execute(input: VideoClip[], ctx: PipelineContext): Promise<Result<FinalVideo>> {
    if (!input || input.length === 0) {
      const result: Result<FinalVideo> = {
        ok: false,
        error: new ProviderError("No video clips to compose", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
      return result;
    }

    ctx.onProgress(this.name, 0);

    const totalMs = input.reduce((sum, clip) => sum + clip.durationMs, 0);
    const srtParts = input.map((clip, i) => {
      const start = input.slice(0, i).reduce((s, c) => s + c.durationMs, 0);
      const end = start + clip.durationMs;
      return `${i + 1}\n${toSrtTime(start)} --> ${toSrtTime(end)}\n${clip.frame.line.narration}\n`;
    });

    const finalVideo: FinalVideo = {
      url: "",
      durationMs: totalMs,
      format: "mp4",
      subtitles: srtParts.join("\n"),
    };

    ctx.store.set("finalVideo", finalVideo);
    ctx.onProgress(this.name, 100);
    const result: Result<FinalVideo> = { ok: true, data: finalVideo };
    return result;
  }
}

function toSrtTime(ms: number): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const mil = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(mil).padStart(3, "0")}`;
}
