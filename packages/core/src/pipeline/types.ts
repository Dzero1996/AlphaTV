import type { Result } from "../provider/errors";
import type { ProviderRegistry } from "../provider/registry";

export interface PipelineStep<TInput, TOutput> {
  name: string;
  execute(input: TInput, ctx: PipelineContext): Promise<Result<TOutput>>;
}

export interface PipelineContext {
  providers: ProviderRegistry;
  store: PipelineStore;
  onProgress: (step: string, pct: number) => void;
  signal?: AbortSignal;
}

export interface PipelineStore {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T): void;
}

export interface ScriptInput {
  prompt: string;
  style?: string;
  shotCount?: number;
  language?: "zh" | "en";
}

export interface Script {
  title: string;
  lines: ScriptLine[];
}

export interface ScriptLine {
  narration: string;
  visualDescription: string;
  durationMs: number;
}

export interface Storyboard {
  frames: StoryboardFrame[];
}

export interface StoryboardFrame {
  line: ScriptLine;
  imageUrl: string;
  prompt: string;
  modelId: string;
}

export interface VideoClip {
  frame: StoryboardFrame;
  videoUrl: string;
  durationMs: number;
  modelId: string;
}

export interface AudioTrack {
  url: string;
  volume: number;
  startMs: number;
  loop: boolean;
  label: "bgm" | "voiceover" | "sfx";
}

export interface SubtitleConfig {
  fontSize: number;
  fontColor: string;
  position: "bottom" | "top";
  burnToVideo: boolean;
}

export interface TransitionConfig {
  type: "none" | "fade" | "crossfade";
  durationMs: number;
}

export interface CompositionRecipe {
  outputFormat: "mp4";
  width: number;
  height: number;
  fps: number;
  clips: VideoClip[];
  transitions: TransitionConfig[];
  audioTracks: AudioTrack[];
  subtitleConfig: SubtitleConfig;
  subtitleSrt: string;
}

export interface FinalVideo {
  url: string;
  durationMs: number;
  format: "mp4";
  subtitles?: string;
  recipe: CompositionRecipe;
}

export type StepStatus = "pending" | "running" | "completed" | "failed";

export interface PipelineProgress {
  currentStep: string;
  stepStatuses: Record<string, StepStatus>;
  stepProgress: Record<string, number>;
}
