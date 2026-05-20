import { ProviderError, type Result } from "../../provider/errors";
import { Capability, type TextToImageCapability } from "../../provider/types";
import type { PipelineStep, Script, Storyboard, StoryboardFrame, PipelineContext } from "../types";

export class StoryboardStep implements PipelineStep<Script, Storyboard> {
  name = "StoryboardStep";

  async execute(input: Script, ctx: PipelineContext): Promise<Result<Storyboard>> {
    if (!input.lines || input.lines.length === 0) {
      return {
        ok: false,
        error: new ProviderError("Script has no lines to storyboard", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    ctx.onProgress(this.name, 0);

    const imgProviders = ctx.providers.listByCapability(Capability.TextToImage);
    if (imgProviders.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No TextToImage provider configured", {
          code: "VALIDATION", providerId: "pipeline",
        }),
      };
    }

    const providerId = imgProviders[0]!.id;
    let cap: TextToImageCapability;
    try {
      cap = ctx.providers.getAdapterCapability<TextToImageCapability>(
        providerId, Capability.TextToImage, {}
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

    const frames: StoryboardFrame[] = [];
    const total = input.lines.length;

    for (let i = 0; i < total; i++) {
      if (ctx.signal?.aborted) {
        return {
          ok: false,
          error: new ProviderError("Storyboard generation aborted", {
            code: "UNKNOWN", providerId: "pipeline",
          }),
        };
      }

      const line = input.lines[i]!;
      const result = await cap.generateImage({
        prompt: line.visualDescription || line.narration,
        width: 1024,
        height: 576,
      });

      if (!result.ok) {
        return result;
      }

      frames.push({
        line,
        imageUrl: result.data.outputUrls?.[0] ?? "",
        prompt: line.visualDescription || line.narration,
        modelId: providerId,
      });

      ctx.onProgress(this.name, Math.round(((i + 1) / total) * 100));
    }

    const storyboard: Storyboard = { frames };
    ctx.store.set("storyboard", storyboard);
    return { ok: true, data: storyboard };
  }
}
