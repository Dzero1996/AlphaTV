import {
  AIProvider,
  Capability,
  GenerationResult,
  ProviderAdapter,
  ProviderCapability,
  TextToImageCapability,
  TextToImageInput,
  TextToVideoCapability,
  TextToVideoInput,
  ImageToVideoCapability,
  ImageToVideoInput,
} from "../types";
import { z } from "zod";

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
  apiKey: string,
  endpoint: string,
  input: Record<string, unknown>
): Promise<GenerationResult> {
  const response = await fetch(`https://queue.fal.run/${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    return {
      id: crypto.randomUUID(),
      status: "failed",
      error: `fal.ai error: ${await response.text()}`,
    };
  }

  const data = (await response.json()) as {
    request_id: string;
    status: string;
    images?: Array<{ url: string }>;
    video?: { url: string };
  };

  if (data.images) {
    return {
      id: data.request_id,
      status: "completed",
      outputUrls: data.images.map((i) => i.url),
    };
  }

  if (data.video) {
    return {
      id: data.request_id,
      status: "completed",
      outputUrls: [data.video.url],
    };
  }

  return {
    id: data.request_id,
    status: "completed",
  };
}

export function createFalAdapter(config: FalConfig): ProviderAdapter {
  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput): Promise<GenerationResult> {
      return submitFalJob(
        config.apiKey,
        input.model ?? "fal-ai/flux/dev",
        {
          prompt: input.prompt,
          negative_prompt: input.negativePrompt,
          image_size: {
            width: input.width ?? 1024,
            height: input.height ?? 1024,
          },
          num_inference_steps: input.steps ?? 28,
          seed: input.seed,
        }
      );
    },
  };

  const textToVideo: TextToVideoCapability = {
    capability: Capability.TextToVideo,
    async generateVideo(input: TextToVideoInput): Promise<GenerationResult> {
      return submitFalJob(
        config.apiKey,
        input.model ?? "fal-ai/fast-svd/text-to-video",
        {
          prompt: input.prompt,
          negative_prompt: input.negativePrompt,
          video_size: {
            width: input.width ?? 1024,
            height: input.height ?? 576,
          },
          seconds: input.duration ?? 4,
          fps: input.fps ?? 24,
        }
      );
    },
  };

  const imageToVideo: ImageToVideoCapability = {
    capability: Capability.ImageToVideo,
    async generateVideoFromImage(
      input: ImageToVideoInput
    ): Promise<GenerationResult> {
      return submitFalJob(
        config.apiKey,
        input.model ?? "fal-ai/fast-svd/image-to-video",
        {
          image_url: input.imageUrl,
          prompt: input.prompt,
        }
      );
    },
  };

  const capabilities: ProviderCapability[] = [
    textToImage,
    textToVideo,
    imageToVideo,
  ];

  return {
    provider: falProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(
      type: Capability
    ): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
