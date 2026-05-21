import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import { Capability, type ImageToVideoCapability } from "../../provider/types";
import type { NodeExecutor, ExecutionContext } from "./types";
import type { Storyboard, VideoClip } from "../types";

export class ShotExecutor
  implements NodeExecutor<
    { type: "shot"; providerId: string; width?: number; height?: number; duration?: number; fps?: number },
    VideoClip[]
  >
{
  readonly nodeType = "shot";
  readonly inputResourceTypes = ["storyboard"] as const;
  readonly outputResourceType = "videoClip";

  async execute(
    config: {
      type: "shot";
      providerId: string;
      width?: number;
      height?: number;
      duration?: number;
      fps?: number;
    },
    resources: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Result<VideoClip[]>> {
    const storyboard = resources.storyboard as Storyboard | undefined;
    if (!storyboard?.frames?.length) {
      return {
        ok: false,
        error: new ProviderError("No storyboard frames to animate", {
          code: "VALIDATION",
          providerId: config.providerId,
        }),
      };
    }

    const cap = ctx.providers.getAdapterCapability<ImageToVideoCapability>(
      config.providerId,
      Capability.ImageToVideo,
      {},
    );

    const clips: VideoClip[] = [];
    const total = storyboard.frames.length;

    for (let i = 0; i < total; i++) {
      if (ctx.signal?.aborted) {
        return {
          ok: false,
          error: new ProviderError("Aborted", {
            code: "UNKNOWN",
            providerId: config.providerId,
          }),
        };
      }

      const frame = storyboard.frames[i]!;
      const result = await cap.generateVideoFromImage({
        imageUrl: frame.imageUrl,
        prompt: frame.prompt,
        duration:
          config.duration ?? Math.ceil(frame.line.durationMs / 1000),
      });

      if (!result.ok) return result;

      clips.push({
        frame,
        videoUrl: result.data.outputUrls?.[0] ?? "",
        durationMs: frame.line.durationMs,
        modelId: config.providerId,
      });

      ctx.onProgress("", Math.round(((i + 1) / total) * 100));
    }

    return { ok: true, data: clips };
  }
}
