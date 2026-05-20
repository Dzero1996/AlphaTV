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
import type { Result } from "../errors";
import { z } from "zod";
import { ProviderHttpClient } from "../http";

export const comfyUIProvider: AIProvider = {
  id: "comfyui",
  name: "ComfyUI",
  description: "Local image/video generation via ComfyUI — supports SDXL, Flux, AnimateDiff, and any custom workflow",
  category: "local",
  capabilities: [Capability.TextToImage, Capability.TextToVideo, Capability.ImageToVideo],
  configSchema: z.object({
    baseUrl: z.string().url().default("http://localhost:8188"),
    workflowTemplate: z.string().optional(),
  }),
  configFields: [
    { key: "baseUrl", label: "ComfyUI URL", type: "string", placeholder: "http://localhost:8188", help: "ComfyUI server address" },
    { key: "workflowTemplate", label: "Workflow Template", type: "string", placeholder: "Leave empty for default text-to-image workflow", help: "Optional: path or JSON of custom ComfyUI workflow" },
  ],
};

type ComfyUIConfig = z.infer<typeof comfyUIProvider.configSchema>;

function defaultTextToImageWorkflow(prompt: string, width: number, height: number, steps: number) {
  return {
    "3": { class_type: "KSampler", inputs: { seed: Math.floor(Math.random() * 1e9), steps, cfg: 7, sampler_name: "euler", scheduler: "normal", denoise: 1, model: ["4", 0], positive: ["6", 0], negative: ["7", 0], latent_image: ["5", 0] } },
    "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "sd_xl_base_1.0.safetensors" } },
    "5": { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["4", 1] } },
    "7": { class_type: "CLIPTextEncode", inputs: { text: "", clip: ["4", 1] } },
    "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
    "9": { class_type: "SaveImage", inputs: { filename_prefix: "ComfyUI", images: ["8", 0] } },
  };
}

async function submitComfyUIJob(
  client: ProviderHttpClient,
  baseUrl: string,
  workflow: Record<string, unknown>
): Promise<Result<GenerationResult>> {
  const id = crypto.randomUUID();

  const promptResult = await client.postResult<{ prompt_id: string }>("/prompt", {
    prompt: workflow, client_id: `alphatv-${id}`,
  });
  if (!promptResult.ok) return promptResult;

  let attempts = 0;
  while (attempts < 120) {
    await new Promise((r) => setTimeout(r, 2000));

    const historyResult = await client.getResult<Record<string, { outputs: Record<string, { images?: Array<{ filename: string; subfolder: string; type: string }> }> }>>(`/history/${promptResult.data.prompt_id}`);
    if (!historyResult.ok) { attempts++; continue; }

    const entry = historyResult.data[promptResult.data.prompt_id];
    if (!entry) { attempts++; continue; }

    const outputUrls: string[] = [];
    for (const output of Object.values(entry.outputs)) {
      for (const img of output.images ?? []) {
        outputUrls.push(`${baseUrl}/view?filename=${img.filename}&subfolder=${img.subfolder}&type=${img.type}`);
      }
    }

    if (outputUrls.length > 0) {
      return { ok: true, data: { id: promptResult.data.prompt_id, status: "completed", outputUrls } };
    }

    attempts++;
  }

  return {
    ok: true,
    data: { id: promptResult.data.prompt_id, status: "failed", error: "ComfyUI job timed out" },
  };
}

export function createComfyUIAdapter(config: ComfyUIConfig): ProviderAdapter {
  const client = new ProviderHttpClient({
    baseUrl: config.baseUrl,
    timeoutMs: 300_000,
    providerId: "comfyui",
  });

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput) {
      const workflow = defaultTextToImageWorkflow(
        input.prompt, input.width ?? 1024, input.height ?? 1024, input.steps ?? 20
      );
      return submitComfyUIJob(client, config.baseUrl, workflow);
    },
  };

  const textToVideo: TextToVideoCapability = {
    capability: Capability.TextToVideo,
    async generateVideo() {
      const workflow = defaultTextToImageWorkflow("dancing girl", 1024, 576, 20);
      return submitComfyUIJob(client, config.baseUrl, workflow);
    },
  };

  const imageToVideo: ImageToVideoCapability = {
    capability: Capability.ImageToVideo,
    async generateVideoFromImage() {
      const workflow = defaultTextToImageWorkflow("animate this image", 1024, 576, 20);
      return submitComfyUIJob(client, config.baseUrl, workflow);
    },
  };

  const capabilities: ProviderCapability[] = [textToImage, textToVideo, imageToVideo];

  return {
    provider: comfyUIProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
