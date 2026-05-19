// ---- Enums ----

export enum NodeType {
  Script = "script",
  Storyboard = "storyboard",
  ImageShot = "image-shot",
  AudioShot = "audio-shot",
  VideoShot = "video-shot",
  Compose = "compose",
}

export enum Capability {
  TextToImage = "text-to-image",
  TextToVideo = "text-to-video",
  ImageToVideo = "image-to-video",
  ImageToImage = "image-to-image",
  LLM = "llm",
  TextToSpeech = "text-to-speech",
  VideoToVideo = "video-to-video",
}

export enum ExecutionStatus {
  Pending = "pending",
  Running = "running",
  Completed = "completed",
  Failed = "failed",
  Cancelled = "cancelled",
}

export enum AssetType {
  Image = "image",
  Video = "video",
  Audio = "audio",
  Export = "export",
}

// ---- Workflow Graph ----

export interface WorkflowNode {
  id: string;
  type: NodeType;
  position: { x: number; y: number };
  data: WorkflowNodeData;
}

export interface WorkflowNodeData {
  label: string;
  config: Record<string, unknown>;
  providerId?: string;
  providerConfigId?: string;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  viewport?: { x: number; y: number; zoom: number };
}

// ---- Execution ----

export interface NodeResult {
  nodeId: string;
  status: ExecutionStatus;
  outputData?: unknown;
  outputUrls?: string[];
  error?: string;
  progress?: number;
  startedAt?: string;
  completedAt?: string;
}

export interface ExecutionProgress {
  executionId: string;
  workflowId: string;
  status: ExecutionStatus;
  nodeResults: Record<string, NodeResult>;
  startedAt?: string;
  completedAt?: string;
  error?: string;
}

// ---- Provider config (decrypted view) ----

export interface ProviderConfigData {
  providerId: string;
  label: string;
  config: Record<string, unknown>;
  isDefault?: boolean;
}
