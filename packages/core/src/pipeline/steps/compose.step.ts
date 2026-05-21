import { ProviderError, type Result } from "../../provider/errors";
import type {
  PipelineStep,
  VideoClip,
  FinalVideo,
  PipelineContext,
  TransitionConfig,
  SubtitleConfig,
  AudioTrack,
} from "../types";

export interface ComposeStepConfig {
  outputWidth?: number;
  outputHeight?: number;
  fps?: number;
  transitionType?: "none" | "fade" | "crossfade";
  transitionDurationMs?: number;
  subtitleFontSize?: number;
  subtitleFontColor?: string;
  subtitlePosition?: "bottom" | "top";
  burnSubtitles?: boolean;
  bgmUrl?: string;
  bgmVolume?: number;
}

export class ComposeStep implements PipelineStep<VideoClip[], FinalVideo> {
  name = "ComposeStep";

  constructor(private config: ComposeStepConfig = {}) {}

  async execute(
    input: VideoClip[],
    ctx: PipelineContext,
  ): Promise<Result<FinalVideo>> {
    if (!input || input.length === 0) {
      return {
        ok: false,
        error: new ProviderError("No video clips to compose", {
          code: "VALIDATION",
          providerId: "pipeline",
        }),
      };
    }

    ctx.onProgress(this.name, 0);

    const totalMs = input.reduce((sum, clip) => sum + clip.durationMs, 0);
    const srtParts = input.map((clip, i) => {
      const start = input.slice(0, i).reduce((s, c) => s + c.durationMs, 0);
      const end = start + clip.durationMs;
      return `${i + 1}\n${toSrtTime(start)} --> ${toSrtTime(end)}\n${clip.frame.line.narration}\n`;
    });
    const subtitleSrt = srtParts.join("\n");

    const transitions: TransitionConfig[] = [];
    if (this.config.transitionType && this.config.transitionType !== "none") {
      for (let i = 0; i < input.length - 1; i++) {
        transitions.push({
          type: this.config.transitionType,
          durationMs: this.config.transitionDurationMs ?? 500,
        });
      }
    }

    const subtitleConfig: SubtitleConfig = {
      fontSize: this.config.subtitleFontSize ?? 24,
      fontColor: this.config.subtitleFontColor ?? "white",
      position: this.config.subtitlePosition ?? "bottom",
      burnToVideo: this.config.burnSubtitles ?? true,
    };

    const audioTracks: AudioTrack[] = [];
    if (this.config.bgmUrl) {
      audioTracks.push({
        url: this.config.bgmUrl,
        volume: this.config.bgmVolume ?? 0.3,
        startMs: 0,
        loop: true,
        label: "bgm",
      });
    }

    const finalVideo: FinalVideo = {
      url: "",
      durationMs: totalMs,
      format: "mp4",
      subtitles: subtitleSrt,
      recipe: {
        outputFormat: "mp4",
        width: this.config.outputWidth ?? 1920,
        height: this.config.outputHeight ?? 1080,
        fps: this.config.fps ?? 30,
        clips: input,
        transitions,
        audioTracks,
        subtitleConfig,
        subtitleSrt,
      },
    };

    ctx.store.set("finalVideo", finalVideo);
    ctx.onProgress(this.name, 100);
    return { ok: true, data: finalVideo };
  }
}

function toSrtTime(ms: number): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const mil = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(mil).padStart(3, "0")}`;
}
