import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import { Capability, type TextToSpeechCapability } from "../../provider/types";
import type { NodeExecutor, ExecutionContext } from "./types";
import type { Script, AudioTrackResource } from "../types";

export class AudioExecutor
  implements NodeExecutor<
    { type: "audio"; providerId: string; voice?: string; speed?: number },
    AudioTrackResource
  >
{
  readonly nodeType = "audio";
  readonly inputResourceTypes = ["script", "character"] as const;
  readonly outputResourceType = "audioTrack";

  async execute(
    config: {
      type: "audio";
      providerId: string;
      voice?: string;
      speed?: number;
    },
    resources: Record<string, unknown>,
    ctx: ExecutionContext,
  ): Promise<Result<AudioTrackResource>> {
    const script = resources.script as Script | undefined;
    if (!script?.lines?.length) {
      return {
        ok: false,
        error: new ProviderError("No script lines for audio generation", {
          code: "VALIDATION",
          providerId: config.providerId,
        }),
      };
    }

    const cap = ctx.providers.getAdapterCapability<TextToSpeechCapability>(
      config.providerId,
      Capability.TextToSpeech,
      {},
    );

    const fullText = script.lines.map((l) => l.narration).join(" ");
    const result = await cap.generateSpeech({
      text: fullText,
      voice: config.voice,
      speed: config.speed ?? 1.0,
    });

    if (!result.ok) return result;

    return {
      ok: true,
      data: {
        url: result.data.outputUrls?.[0] ?? "",
        volume: 1.0,
        startMs: 0,
        loop: false,
        label: "voiceover",
      },
    };
  }
}
