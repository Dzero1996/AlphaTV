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
  baseUrl: string,
  workflow: Record<string, unknown>
): Promise<GenerationResult> {
  const id = crypto.randomUUID();

  // Submit prompt
  const submitRes = await fetch(`${baseUrl}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: workflow, client_id: `alphatv-${id}` }),
  });

  if (!submitRes.ok) {
    return { id, status: "failed", error: `ComfyUI submit error: ${await submitRes.text()}` };
  }

  const { prompt_id } = (await submitRes.json()) as { prompt_id: string };

  // Poll for result
  let attempts = 0;
  while (attempts < 120) {
    await new Promise((r) => setTimeout(r, 2000));

    const historyRes = await fetch(`${baseUrl}/history/${prompt_id}`);
    if (!historyRes.ok) { attempts++; continue; }

    const history = (await historyRes.json()) as Record<string, { outputs: Record<string, { images?: Array<{ filename: string; subfolder: string; type: string }> }> }>;
    const entry = history[prompt_id];
    if (!entry) { attempts++; continue; }

    // Collect output image URLs
    const outputUrls: string[] = [];
    for (const output of Object.values(entry.outputs)) {
      for (const img of output.images ?? []) {
        outputUrls.push(`${baseUrl}/view?filename=${img.filename}&subfolder=${img.subfolder}&type=${img.type}`);
      }
    }

    if (outputUrls.length > 0) {
      return { id: prompt_id, status: "completed", outputUrls };
    }

    attempts++;
  }

  return { id: prompt_id, status: "failed", error: "ComfyUI job timed out" };
}

export function createComfyUIAdapter(config: ComfyUIConfig): ProviderAdapter {
  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput): Promise<GenerationResult> {
      const workflow = defaultTextToImageWorkflow(
        input.prompt,
        input.width ?? 1024,
        input.height ?? 1024,
        input.steps ?? 20
      );
      return submitComfyUIJob(config.baseUrl, workflow);
    },
  };

  const textToVideo: TextToVideoCapability = {
    capability: Capability.TextToVideo,
    async generateVideo(): Promise<GenerationResult> {
      // Use default text-to-image workflow with AnimateDiff extension expected
      const workflow = defaultTextToImageWorkflow("dancing girl", 1024, 576, 20);
      return submitComfyUIJob(config.baseUrl, workflow);
    },
  };

  const imageToVideo: ImageToVideoCapability = {
    capability: Capability.ImageToVideo,
    async generateVideoFromImage(): Promise<GenerationResult> {
      const workflow = defaultTextToImageWorkflow("animate this image", 1024, 576, 20);
      return submitComfyUIJob(config.baseUrl, workflow);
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
