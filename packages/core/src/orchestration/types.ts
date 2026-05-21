// ---- Node types ----

export type OrchestrationNodeType =
  | "world" | "character" | "scene" | "style"
  | "script" | "storyboard" | "shot" | "audio" | "compose";

export type NodeConfig =
  | { type: "world"; providerId: string; prompt: string }
  | { type: "character"; providerId: string; name: string; description: string; outputCount: number }
  | { type: "scene"; providerId: string; location: string; mood: string }
  | { type: "style"; providerId: string; stylePrompt: string }
  | { type: "script"; providerId: string; genre?: string; targetDurationMs?: number }
  | { type: "storyboard"; providerId: string; width?: number; height?: number; shotsPerMinute?: number }
  | { type: "shot"; providerId: string; width?: number; height?: number; duration?: number; fps?: number }
  | { type: "audio"; providerId: string; voice?: string; speed?: number }
  | { type: "compose"; providerId?: string; outputFormat?: "mp4"; fps?: number; burnSubtitles?: boolean };

// ---- DAG graph types ----

export interface OrchestrationNode {
  id: string;
  type: OrchestrationNodeType;
  config: NodeConfig;
}

export interface OrchestrationEdge {
  id: string;
  source: string;
  target: string;
  resourceType: ResourceType;
}

export interface OrchestrationGraph {
  nodes: OrchestrationNode[];
  edges: OrchestrationEdge[];
}

// ---- Resource types ----

export type ResourceType =
  | "worldSetting" | "character" | "scene" | "style"
  | "script" | "storyboard" | "videoClip" | "audioTrack" | "finalVideo";

export type NodeInputResources = readonly string[];
export type NodeOutputResource = string;

export const NODE_INPUT_RESOURCES: Record<OrchestrationNodeType, NodeInputResources> = {
  world: [],
  character: ["worldSetting"],
  scene: ["worldSetting"],
  style: ["worldSetting"],
  script: ["character"],
  storyboard: ["script", "character", "scene"],
  shot: ["storyboard"],
  audio: ["script", "character"],
  compose: ["videoClip", "audioTrack"],
};

export const NODE_OUTPUT_RESOURCE: Record<OrchestrationNodeType, NodeOutputResource> = {
  world: "worldSetting",
  character: "character",
  scene: "scene",
  style: "style",
  script: "script",
  storyboard: "storyboard",
  shot: "videoClip",
  audio: "audioTrack",
  compose: "finalVideo",
};

// ---- Resource data types ----

export interface WorldSetting {
  name: string;
  description: string;
  era: string;
  location: string;
  atmosphere: string;
}

export interface Character {
  name: string;
  appearance: string;
  personality: string;
  background: string;
  referenceImages: string[];
}

export interface Scene {
  location: string;
  time: string;
  mood: string;
  description: string;
}

export interface Style {
  visualStyle: string;
  colorPalette: string;
  lighting: string;
  description: string;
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

export interface FinalVideo {
  url: string;
  durationMs: number;
  format: "mp4";
  recipe: CompositionRecipe;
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

// ---- Graph validation ----

export interface GraphValidationError {
  nodeId?: string;
  edgeId?: string;
  message: string;
  code: "CYCLE" | "RESOURCE_TYPE_MISMATCH" | "MISSING_PROVIDER" | "DISCONNECTED_NODE";
}

// ---- Execution results ----

export type NodeStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface NodeExecutionResult {
  nodeId: string;
  nodeType: OrchestrationNodeType;
  status: NodeStatus;
  output?: unknown;
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface GraphExecutionResult {
  status: "completed" | "failed";
  nodeResults: Record<string, NodeExecutionResult>;
  hookErrors: { hookName: string; error: string }[];
  startedAt: string;
  completedAt: string;
}
