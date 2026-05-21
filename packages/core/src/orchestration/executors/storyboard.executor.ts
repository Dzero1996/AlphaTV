import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import { Capability, type TextToImageCapability } from "../../provider/types";
import type { NodeExecutor, ExecutionContext } from "./types";
import type {
  Script,
  Storyboard,
  StoryboardFrame,
  Character,
  Scene,
} from "../types";

export class StoryboardExecutor
  implements NodeExecutor<
    { type: "storyboard"; providerId: string; width?: number; height?: number; shotsPerMinute?: number },
    Storyboard
  >
{
  readonly nodeType = "storyboard";
  readonly inputResourceTypes = ["script", "character", "scene"] as const;
  readonly outputResourceType = "storyboard";

  async execute(
    config: {
      type: "storyboard";
      providerId: string;
      width?: number;
      height?: number;
      shotsPerMinute?: number;
    },
    resources: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Result<Storyboard>> {
    const script = resources.script as Script | undefined;
    if (!script?.lines?.length) {
      return {
        ok: false,
        error: new ProviderError("No script lines to storyboard", {
          code: "VALIDATION",
          providerId: config.providerId,
        }),
      };
    }

    const character = resources.character as Character | undefined;
    const scene = resources.scene as Scene | undefined;

    const cap = ctx.providers.getAdapterCapability<TextToImageCapability>(
      config.providerId,
      Capability.TextToImage,
      {},
    );

    const frames: StoryboardFrame[] = [];
    const total = script.lines.length;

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

      const line = script.lines[i]!;

      // Build prompt with character + scene context for visual consistency
      const contextParts: string[] = [];
      if (character) {
        contextParts.push(
          `${character.name}（${character.appearance}）`,
        );
      }
      if (scene) {
        contextParts.push(
          `Location: ${scene.location}, Mood: ${scene.mood}, ${scene.description}`,
        );
      }
      const contextStr =
        contextParts.length > 0
          ? `\n[${contextParts.join(" | ")}]`
          : "";
      const prompt = `${line.visualDescription || line.narration}${contextStr}`;

      const result = await cap.generateImage({
        prompt,
        width: config.width ?? 1024,
        height: config.height ?? 576,
      });

      if (!result.ok) return result;

      frames.push({
        line,
        imageUrl: result.data.outputUrls?.[0] ?? "",
        prompt,
        modelId: config.providerId,
      });

      ctx.onProgress("", Math.round(((i + 1) / total) * 100));
    }

    return { ok: true, data: { frames } };
  }
}
