import {
  AIProvider,
  Capability,
  GenerationResult,
  ImageToImageInput,
  ImageToVideoInput,
  ProviderAdapter,
  ProviderCapability,
  TextToImageCapability,
  TextToImageInput,
  TextToVideoInput,
  TextToVideoCapability,
  ImageToVideoCapability,
  ImageToImageCapability,
} from "../types";
import type { Result } from "../errors";
import { z } from "zod";
import { ProviderHttpClient } from "../http";

export const replicateProvider: AIProvider = {
  id: "replicate",
  name: "Replicate",
  description: "SDXL, Stable Video Diffusion, and other hosted models",
  category: "multimodal",
  capabilities: [Capability.TextToImage, Capability.TextToVideo, Capability.ImageToVideo, Capability.ImageToImage],
  configSchema: z.object({
    apiToken: z.string().min(1),
  }),
  configFields: [
    { key: "apiToken", label: "API Token", type: "password", placeholder: "r8_...", required: true },
  ],
};

type ReplicateConfig = z.infer<typeof replicateProvider.configSchema>;

type ReplicatePrediction = {
  id: string;
  status: string;
  output?: string[];
  error?: string;
};

async function createPrediction(
  client: ProviderHttpClient,
  modelName: string,
  input: Record<string, unknown>
): Promise<Result<GenerationResult>> {
  const initResult = await client.postResult<ReplicatePrediction>("/predictions", {
    version: modelName, input,
  });
  if (!initResult.ok) return initResult;

  if (initResult.data.status === "succeeded") {
    return { ok: true, data: { id: initResult.data.id, status: "completed", outputUrls: initResult.data.output } };
  }

  let attempts = 0;
  let prediction = initResult.data;
  while (
    prediction.status !== "succeeded" &&
    prediction.status !== "failed" &&
    attempts < 60
  ) {
    await new Promise((r) => setTimeout(r, 3000));
    const pollResult = await client.getResult<ReplicatePrediction>(`/predictions/${prediction.id}`);
    if (!pollResult.ok) { attempts++; continue; }
    prediction = pollResult.data;
    attempts++;
  }

  if (prediction.status === "failed") {
    return { ok: true, data: { id: prediction.id, status: "failed", error: prediction.error } };
  }

  return { ok: true, data: { id: prediction.id, status: "completed", outputUrls: prediction.output } };
}

export function createReplicateAdapter(
  config: ReplicateConfig
): ProviderAdapter {
  const client = new ProviderHttpClient({
    baseUrl: "https://api.replicate.com/v1",
    headers: { Authorization: `Bearer ${config.apiToken}` },
    providerId: "replicate",
  });

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput) {
      return createPrediction(
        client,
        input.model ?? "stability-ai/sdxl:39ed52f2a78e934b3ba6e2a89f5b1c712de7dfea535525255b1aa35c5565e08b",
        {
          prompt: input.prompt,
          negative_prompt: input.negativePrompt,
          width: input.width ?? 1024,
          height: input.height ?? 1024,
          num_inference_steps: input.steps ?? 30,
          seed: input.seed,
        }
      );
    },
  };

  const textToVideo: TextToVideoCapability = {
    capability: Capability.TextToVideo,
    async generateVideo(input: TextToVideoInput) {
      return createPrediction(
        client,
        input.model ?? "anotherjesse/zeroscope-v2-xl:71996d331e8ede8ef7bd76eba4eae88b68ddb7cdb07c138eb1b1e43e7de74fc1",
        {
          prompt: input.prompt,
          negative_prompt: input.negativePrompt,
          width: input.width ?? 1024,
          height: input.height ?? 576,
          num_frames: (input.duration ?? 2) * (input.fps ?? 8),
        }
      );
    },
  };

  const imageToVideo: ImageToVideoCapability = {
    capability: Capability.ImageToVideo,
    async generateVideoFromImage(input: ImageToVideoInput) {
      return createPrediction(
        client,
        input.model ?? "stability-ai/stable-video-diffusion:3f0457e4619daac51303ce4b64fd7b9d2b7204d51c25b7c17cb6c24c5f4aa1c6",
        {
          input_image: input.imageUrl,
          motion_bucket_id: 127,
          cond_aug: 0.02,
        }
      );
    },
  };

  const imageToImage: ImageToImageCapability = {
    capability: Capability.ImageToImage,
    async generateImageFromImage(input: ImageToImageInput) {
      return createPrediction(
        client,
        input.model ?? "stability-ai/sdxl:39ed52f2a78e934b3ba6e2a89f5b1c712de7dfea535525255b1aa35c5565e08b",
        {
          image: input.imageUrl,
          prompt: input.prompt,
          negative_prompt: input.negativePrompt,
          width: input.width ?? 1024,
          height: input.height ?? 1024,
          num_inference_steps: input.steps ?? 30,
          seed: input.seed,
        }
      );
    },
  };

  const capabilities: ProviderCapability[] = [
    textToImage, textToVideo, imageToVideo, imageToImage,
  ];

  return {
    provider: replicateProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
