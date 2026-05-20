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
} from "../types";
import { z } from "zod";

export const tongyiProvider: AIProvider = {
  id: "tongyi",
  name: "阿里通义 (Tongyi)",
  description: "阿里巴巴通义千问大模型与万象图像生成",
  category: "multimodal",
  capabilities: [Capability.LLM, Capability.TextToImage],
  configSchema: z.object({
    apiKey: z.string().min(1),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "sk-...", required: true, help: "从 dashscope.aliyun.com 获取" },
  ],
};

type TongyiConfig = z.infer<typeof tongyiProvider.configSchema>;

export function createTongyiAdapter(config: TongyiConfig): ProviderAdapter {
  const baseUrl = "https://dashscope.aliyuncs.com/api/v1";

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput): Promise<string> {
      const response = await fetch(`${baseUrl}/services/aigc/text-generation/generation`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model ?? "qwen-plus",
          input: {
            messages: [
              ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
              { role: "user", content: input.prompt },
            ],
          },
          parameters: {
            max_tokens: input.maxTokens ?? 4096,
            temperature: input.temperature ?? 0.7,
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`Tongyi LLM error: ${await response.text()}`);
      }

      const data = (await response.json()) as {
        output: { text: string };
      };
      return data.output.text;
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const result = await this.complete({
        prompt: `${input.prompt}\n\nYou must respond with valid JSON only.`,
        systemPrompt: input.systemPrompt,
        model: input.model,
        maxTokens: input.maxTokens,
        temperature: input.temperature ?? 0.3,
      });

      const raw = JSON.parse(result.replace(/```json\n?|\n?```/g, ""));
      return input.schema.parse(raw) as T;
    },
  };

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput): Promise<GenerationResult> {
      const response = await fetch(`${baseUrl}/services/aigc/text2image/image-synthesis`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
          "X-DashScope-Async": "enable",
        },
        body: JSON.stringify({
          model: input.model ?? "wanx-v1",
          input: {
            prompt: input.prompt,
            negative_prompt: input.negativePrompt,
            size: `${input.width ?? 1024}*${input.height ?? 1024}`,
          },
        }),
      });

      if (!response.ok) {
        return {
          id: crypto.randomUUID(),
          status: "failed",
          error: `Tongyi T2I error: ${await response.text()}`,
        };
      }

      const { output } = (await response.json()) as {
        output: { task_id: string; task_status: string };
      };

      const taskId = output.task_id;
      const pollUrl = `${baseUrl}/tasks/${taskId}`;

      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const pollRes = await fetch(pollUrl, {
          headers: { Authorization: `Bearer ${config.apiKey}` },
        });
        const pollData = (await pollRes.json()) as {
          output: { task_status: string; results?: Array<{ url: string }> };
        };

        if (pollData.output.task_status === "SUCCEEDED") {
          return {
            id: taskId,
            status: "completed",
            outputUrls: pollData.output.results?.map((r: { url: string }) => r.url),
          };
        }
        if (pollData.output.task_status === "FAILED") {
          return { id: taskId, status: "failed", error: "Task failed" };
        }
      }

      return { id: taskId, status: "failed", error: "Polling timeout" };
    },
  };

  const capabilities: ProviderCapability[] = [llm, textToImage];

  return {
    provider: tongyiProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
