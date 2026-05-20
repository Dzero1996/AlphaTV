import {
  AIProvider,
  Capability,
  GenerationResult,
  LLMCapability,
  LLMInput,
  LLMStructuredInput,
  ProviderAdapter,
  ProviderCapability,
  TextToImageCapability,
  TextToImageInput,
  TextToVideoCapability,
  TextToVideoInput,
} from "../types";
import { z } from "zod";

export const zhipuProvider: AIProvider = {
  id: "zhipu",
  name: "智谱 AI (Zhipu GLM)",
  description: "智谱 GLM-4 大语言模型、CogView 图像生成、CogVideo 视频生成",
  category: "multimodal",
  capabilities: [Capability.LLM, Capability.TextToImage, Capability.TextToVideo],
  configSchema: z.object({
    apiKey: z.string().min(1),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "填写你的智谱 API Key", required: true, help: "从 open.bigmodel.cn 获取" },
  ],
};

type ZhipuConfig = z.infer<typeof zhipuProvider.configSchema>;

export function createZhipuAdapter(config: ZhipuConfig): ProviderAdapter {
  const baseUrl = "https://open.bigmodel.cn/api/paas/v4";

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput): Promise<string> {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model ?? "glm-4-plus",
          messages: [
            ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
            { role: "user", content: input.prompt },
          ],
          max_tokens: input.maxTokens ?? 4096,
          temperature: input.temperature ?? 0.7,
        }),
      });

      if (!response.ok) {
        throw new Error(`Zhipu LLM error: ${await response.text()}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };
      return data.choices[0]?.message.content ?? "";
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const result = await this.complete({
        prompt: `${input.prompt}\n\nYou must respond with valid JSON only, no markdown code blocks.`,
        systemPrompt: input.systemPrompt,
        model: input.model,
        maxTokens: input.maxTokens,
        temperature: input.temperature ?? 0.3,
      });

      const cleaned = result.replace(/```json\n?|\n?```/g, "").trim();
      return input.schema.parse(JSON.parse(cleaned)) as T;
    },
  };

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput): Promise<GenerationResult> {
      const response = await fetch(`${baseUrl}/images/generations`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model ?? "cogview-3-plus",
          prompt: input.prompt,
          size: `${input.width ?? 1024}x${input.height ?? 1024}`,
        }),
      });

      if (!response.ok) {
        return {
          id: crypto.randomUUID(),
          status: "failed",
          error: `Zhipu T2I error: ${await response.text()}`,
        };
      }

      const data = (await response.json()) as { data: Array<{ url: string }> };
      return {
        id: crypto.randomUUID(),
        status: "completed",
        outputUrls: data.data.map((d) => d.url),
      };
    },
  };

  const textToVideo: TextToVideoCapability = {
    capability: Capability.TextToVideo,
    async generateVideo(input: TextToVideoInput): Promise<GenerationResult> {
      const response = await fetch(`${baseUrl}/videos/generations`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model ?? "cogvideox",
          prompt: input.prompt,
          size: `${input.width ?? 720}x${input.height ?? 480}`,
          duration: input.duration ?? 6,
        }),
      });

      if (!response.ok) {
        return {
          id: crypto.randomUUID(),
          status: "failed",
          error: `Zhipu T2V error: ${await response.text()}`,
        };
      }

      const { id: taskId } = (await response.json()) as { id: string };

      for (let i = 0; i < 90; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const pollRes = await fetch(`${baseUrl}/videos/generations/${taskId}`, {
          headers: { Authorization: `Bearer ${config.apiKey}` },
        });
        const pollData = (await pollRes.json()) as {
          status: string;
          video_result?: Array<{ url: string }>;
        };

        if (pollData.status === "success") {
          return {
            id: taskId,
            status: "completed",
            outputUrls: pollData.video_result?.map((v) => v.url),
          };
        }
        if (pollData.status === "failed") {
          return { id: taskId, status: "failed", error: "Video generation failed" };
        }
      }

      return { id: taskId, status: "failed", error: "Polling timeout" };
    },
  };

  const capabilities: ProviderCapability[] = [llm, textToImage, textToVideo];

  return {
    provider: zhipuProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
