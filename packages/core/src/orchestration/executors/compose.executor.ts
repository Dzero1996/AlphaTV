import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import type { NodeExecutor, ExecutionContext } from "./types";
import type {
  VideoClip,
  AudioTrackResource,
  FinalVideo,
  CompositionRecipe,
  SubtitleConfig,
  TransitionConfig,
} from "../types";

export class ComposeExecutor
  implements NodeExecutor<
    { type: "compose"; providerId?: string; outputFormat?: "mp4"; fps?: number; burnSubtitles?: boolean },
    FinalVideo
  >
{
  readonly nodeType = "compose";
  readonly inputResourceTypes = ["videoClip", "audioTrack"] as const;
  readonly outputResourceType = "finalVideo";

  async execute(
    config: {
      type: "compose";
      providerId?: string;
      outputFormat?: "mp4";
      fps?: number;
      burnSubtitles?: boolean;
    },
    resources: Record<string, unknown>,
    _ctx: ExecutionContext,
  ): Promise<Result<FinalVideo>> {
    const clips = resources.videoClip as VideoClip[] | undefined;
    if (!clips?.length) {
      return {
        ok: false,
        error: new ProviderError("No video clips to compose", {
          code: "VALIDATION",
          providerId: config.providerId ?? "compose",
        }),
      };
    }

    const audio = resources.audioTrack as AudioTrackResource | undefined;
    const totalMs = clips.reduce(
      (sum, clip) => sum + clip.durationMs,
      0,
    );

    const srtParts = clips.map((clip, i) => {
      const start = clips
        .slice(0, i)
        .reduce((s, c) => s + c.durationMs, 0);
      const end = start + clip.durationMs;
      return `${i + 1}\n${toSrtTime(start)} --> ${toSrtTime(end)}\n${clip.frame.line.narration}\n`;
    });

    const transitions: TransitionConfig[] = [];
    for (let i = 0; i < clips.length - 1; i++) {
      transitions.push({ type: "crossfade", durationMs: 500 });
    }

    const subtitleConfig: SubtitleConfig = {
      fontSize: 24,
      fontColor: "white",
      position: "bottom",
      burnToVideo: config.burnSubtitles ?? true,
    };

    const audioTracks: AudioTrackResource[] = audio ? [audio] : [];

    const recipe: CompositionRecipe = {
      outputFormat: "mp4",
      width: 1920,
      height: 1080,
      fps: config.fps ?? 30,
      clips,
      transitions,
      audioTracks,
      subtitleConfig,
      subtitleSrt: srtParts.join("\n"),
    };

    return {
      ok: true,
      data: {
        url: "",
        durationMs: totalMs,
        format: "mp4",
        recipe,
      },
    };
  }
}

function toSrtTime(ms: number): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const mil = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(mil).padStart(3, "0")}`;
}
