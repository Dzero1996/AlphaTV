import { z } from "zod";
export { Capability } from "../types";
import { Capability } from "../types";
import type { Result } from "./errors";

// ---- Input types ----

export interface TextToImageInput {
  prompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  seed?: number;
  model?: string;
  options?: Record<string, unknown>;
}

export interface TextToVideoInput {
  prompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
  model?: string;
  options?: Record<string, unknown>;
}

export interface ImageToVideoInput {
  imageUrl: string;
  prompt?: string;
  duration?: number;
  model?: string;
  options?: Record<string, unknown>;
}

export interface ImageToImageInput {
  imageUrl: string;
  prompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  seed?: number;
  model?: string;
  options?: Record<string, unknown>;
}

export interface LLMInput {
  prompt: string;
  systemPrompt?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  options?: Record<string, unknown>;
}

export interface LLMStructuredInput {
  prompt: string;
  systemPrompt?: string;
  schema: z.ZodSchema;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  options?: Record<string, unknown>;
}

export interface TextToSpeechInput {
  text: string;
  voice?: string;
  speed?: number;
  model?: string;
  options?: Record<string, unknown>;
}

// ---- Output types ----

export interface GenerationResult {
  id: string;
  status: "processing" | "completed" | "failed";
  outputUrls?: string[];
  progress?: number;
  metadata?: Record<string, unknown>;
  error?: string;
}

// ---- Capability interfaces ----

export interface TextToImageCapability {
  readonly capability: Capability.TextToImage;
  generateImage(input: TextToImageInput): Promise<Result<GenerationResult>>;
}

export interface TextToVideoCapability {
  readonly capability: Capability.TextToVideo;
  generateVideo(input: TextToVideoInput): Promise<Result<GenerationResult>>;
}

export interface ImageToVideoCapability {
  readonly capability: Capability.ImageToVideo;
  generateVideoFromImage(input: ImageToVideoInput): Promise<Result<GenerationResult>>;
}

export interface ImageToImageCapability {
  readonly capability: Capability.ImageToImage;
  generateImageFromImage(input: ImageToImageInput): Promise<Result<GenerationResult>>;
}

export interface VideoToVideoCapability {
  readonly capability: Capability.VideoToVideo;
  generateVideoFromVideo(input: ImageToVideoInput): Promise<Result<GenerationResult>>;
}

export interface LLMCapability {
  readonly capability: Capability.LLM;
  complete(input: LLMInput): Promise<Result<string>>;
  completeStructured<T>(input: LLMStructuredInput): Promise<Result<T>>;
}

export interface TextToSpeechCapability {
  readonly capability: Capability.TextToSpeech;
  generateSpeech(input: TextToSpeechInput): Promise<Result<GenerationResult>>;
}

export type ProviderCapability =
  | TextToImageCapability
  | TextToVideoCapability
  | ImageToVideoCapability
  | ImageToImageCapability
  | VideoToVideoCapability
  | LLMCapability
  | TextToSpeechCapability;

// ---- Config field description for visual form rendering ----

export interface ConfigField {
  key: string;
  label: string;
  type: "string" | "number" | "password" | "select" | "boolean";
  placeholder?: string;
  defaultValue?: unknown;
  required?: boolean;
  help?: string;
  options?: { label: string; value: string }[];
}

// ---- Provider definition ----

export interface AIProvider<S extends z.ZodSchema = z.ZodSchema> {
  id: string;
  name: string;
  description: string;
  category: "image" | "video" | "llm" | "multimodal" | "audio" | "local";
  capabilities: Capability[];
  configSchema: S;
  configFields: ConfigField[];
}

export type AdapterFactory<S extends z.ZodSchema = z.ZodSchema> = (
  config: z.infer<S>
) => ProviderAdapter;

export interface ProviderAdapter {
  readonly provider: AIProvider;
  readonly capabilities: ProviderCapability[];
  getCapability<T extends ProviderCapability>(type: Capability): T | undefined;
}
