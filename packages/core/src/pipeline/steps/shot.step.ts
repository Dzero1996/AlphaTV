import { ProviderError, type Result } from "../../provider/errors";
import { Capability, type ImageToVideoCapability } from "../../provider/types";
import type { PipelineStep, Storyboard, VideoClip, PipelineContext } from "../types";

export class ShotStep implements PipelineStep<Storyboard, VideoClip[]> {
  name = "ShotStep";

  async execute(input: Storyboard, ctx: PipelineContext): Promise<Result<VideoClip[]>> {
    if (!input.frames || input.frames.length === 0) {
      return {
        ok: false,
        error: new ProviderError("Storyboard has no frames to convert", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    ctx.onProgress(this.name, 0);

    const vidProviders = ctx.providers.listByCapability(Capability.ImageToVideo);
    if (vidProviders.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No ImageToVideo provider configured", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providerId = vidProviders[0]!.id;
    let cap: ImageToVideoCapability;
    try {
      cap = ctx.providers.getAdapterCapability<ImageToVideoCapability>(
        providerId, Capability.ImageToVideo, {}
      );
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError(
          err instanceof Error ? err.message : String(err),
          { code: "PROVIDER", providerId }
        ),
      };
    }

    const clips: VideoClip[] = [];
    const total = input.frames.length;

    for (let i = 0; i < total; i++) {
      if (ctx.signal?.aborted) {
        return {
          ok: false,
          error: new ProviderError("Shot generation aborted", {
            code: "UNKNOWN", providerId: "pipeline",
          }),
        };
      }

      const frame = input.frames[i]!;
      const result = await cap.generateVideoFromImage({
        imageUrl: frame.imageUrl,
        prompt: frame.prompt,
        duration: Math.ceil(frame.line.durationMs / 1000),
      });

      if (!result.ok) return result;

      clips.push({
        frame,
        videoUrl: result.data.outputUrls?.[0] ?? "",
        durationMs: frame.line.durationMs,
        modelId: providerId,
      });

      ctx.onProgress(this.name, Math.round(((i + 1) / total) * 100));
    }

    ctx.store.set("clips", clips);
    return { ok: true, data: clips };
  }
}
