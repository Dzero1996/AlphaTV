import {
  AIProvider,
  Capability,
  LLMCapability,
  LLMInput,
  LLMStructuredInput,
  ProviderAdapter,
  ProviderCapability,
} from "../types";
import { z } from "zod";

export const deepseekProvider: AIProvider = {
  id: "deepseek",
  name: "DeepSeek",
  description: "深度求索 DeepSeek-V3/R1 大语言模型，OpenAI 兼容 API",
  category: "llm",
  capabilities: [Capability.LLM],
  configSchema: z.object({
    apiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "sk-...", required: true, help: "从 platform.deepseek.com 获取" },
    { key: "baseUrl", label: "Base URL", type: "string", placeholder: "https://api.deepseek.com/v1", help: "支持硅基流动等第三方中转" },
  ],
};

type DeepSeekConfig = z.infer<typeof deepseekProvider.configSchema>;

export function createDeepSeekAdapter(config: DeepSeekConfig): ProviderAdapter {
  const baseUrl = config.baseUrl ?? "https://api.deepseek.com/v1";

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
          model: input.model ?? "deepseek-chat",
          messages: [
            ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
            { role: "user", content: input.prompt },
          ],
          max_tokens: input.maxTokens ?? 4096,
          temperature: input.temperature ?? 0.7,
        }),
      });

      if (!response.ok) {
        throw new Error(`DeepSeek LLM error: ${await response.text()}`);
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
        temperature: input.temperature ?? 0.1,
      });

      const cleaned = result.replace(/```json\n?|\n?```/g, "").trim();
      return input.schema.parse(JSON.parse(cleaned)) as T;
    },
  };

  const capabilities: ProviderCapability[] = [llm];

  return {
    provider: deepseekProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
