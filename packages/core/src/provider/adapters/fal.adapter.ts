import {
  AIProvider,
  Capability,
  ProviderAdapter,
  ProviderCapability,
  TextToImageCapability,
  TextToImageInput,
  TextToVideoCapability,
  TextToVideoInput,
  ImageToVideoCapability,
  ImageToVideoInput,
} from "../types";
import type { Result } from "../errors";
import { z } from "zod";
import { ProviderHttpClient } from "../http";

export const falProvider: AIProvider = {
  id: "fal",
  name: "fal.ai",
  description: "Fast inference for Flux, Stable Diffusion, and video models",
  category: "multimodal",
  capabilities: [Capability.TextToImage, Capability.TextToVideo, Capability.ImageToVideo],
  configSchema: z.object({
    apiKey: z.string().min(1),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "key-...", required: true },
  ],
};

type FalConfig = z.infer<typeof falProvider.configSchema>;

async function submitFalJob(
  client: ProviderHttpClient,
  endpoint: string,
  input: Record<string, unknown>
): Promise<Result<{ request_id: string; images?: Array<{ url: string }>; video?: { url: string } }>> {
  return client.postResult<{
    request_id: string;
    status: string;
    images?: Array<{ url: string }>;
    video?: { url: string };
  }>(`/${endpoint}`, input);
}

export function createFalAdapter(config: FalConfig): ProviderAdapter {
  const client = new ProviderHttpClient({
    baseUrl: "https://queue.fal.run",
    headers: { Authorization: `Key ${config.apiKey}` },
    providerId: "fal",
  });

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput) {
      const result = await submitFalJob(
        client,
        input.model ?? "fal-ai/flux/dev",
        {
          prompt: input.prompt,
          negative_prompt: input.negativePrompt,
          image_size: { width: input.width ?? 1024, height: input.height ?? 1024 },
          num_inference_steps: input.steps ?? 28,
          seed: input.seed,
        }
      );
      if (!result.ok) return result;
      return {
        ok: true,
        data: {
          id: result.data.request_id,
          status: "completed" as const,
          outputUrls: result.data.images?.map((i) => i.url) ?? (result.data.video ? [result.data.video.url] : []),
        },
      };
    },
  };

  const textToVideo: TextToVideoCapability = {
    capability: Capability.TextToVideo,
    async generateVideo(input: TextToVideoInput) {
      const result = await submitFalJob(
        client,
        input.model ?? "fal-ai/fast-svd/text-to-video",
        {
          prompt: input.prompt,
          negative_prompt: input.negativePrompt,
          video_size: { width: input.width ?? 1024, height: input.height ?? 576 },
          seconds: input.duration ?? 4,
          fps: input.fps ?? 24,
        }
      );
      if (!result.ok) return result;
      return {
        ok: true,
        data: {
          id: result.data.request_id,
          status: "completed" as const,
          outputUrls: result.data.video ? [result.data.video.url] : [],
        },
      };
    },
  };

  const imageToVideo: ImageToVideoCapability = {
    capability: Capability.ImageToVideo,
    async generateVideoFromImage(input: ImageToVideoInput) {
      const result = await submitFalJob(
        client,
        input.model ?? "fal-ai/fast-svd/image-to-video",
        {
          image_url: input.imageUrl,
          prompt: input.prompt,
        }
      );
      if (!result.ok) return result;
      return {
        ok: true,
        data: {
          id: result.data.request_id,
          status: "completed" as const,
          outputUrls: result.data.video ? [result.data.video.url] : [],
        },
      };
    },
  };

  const capabilities: ProviderCapability[] = [textToImage, textToVideo, imageToVideo];

  return {
    provider: falProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
