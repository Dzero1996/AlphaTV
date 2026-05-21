import {
  AIProvider,
  Capability,
  LLMCapability,
  LLMInput,
  LLMStructuredInput,
  ProviderAdapter,
  ProviderCapability,
} from "../types";
import { ProviderError, type Result } from "../errors";
import { z } from "zod";
import { ProviderHttpClient } from "../http";

export const kimiProvider: AIProvider = {
  id: "kimi",
  name: "Kimi (月之暗面)",
  description: "Moonshot AI Kimi — 超长上下文大语言模型 (8K/32K/128K)，OpenAI 兼容 API",
  category: "llm",
  capabilities: [Capability.LLM],
  configSchema: z.object({
    apiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "sk-...", required: true, help: "从 platform.moonshot.cn 获取" },
    { key: "baseUrl", label: "Base URL", type: "string", placeholder: "https://api.moonshot.cn/v1", help: "自定义端点或代理地址" },
  ],
};

type KimiConfig = z.infer<typeof kimiProvider.configSchema>;

type ChatResponse = {
  choices: Array<{ message: { content: string } }>;
};

export function createKimiAdapter(config: KimiConfig): ProviderAdapter {
  const baseUrl = config.baseUrl ?? "https://api.moonshot.cn/v1";
  const client = new ProviderHttpClient({
    baseUrl,
    headers: { Authorization: `Bearer ${config.apiKey}` },
    providerId: "kimi",
  });

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput) {
      const result = await client.postResult<ChatResponse>("/chat/completions", {
        model: input.model ?? "moonshot-v1-8k",
        messages: [
          ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
          { role: "user", content: input.prompt },
        ],
        max_tokens: input.maxTokens ?? 4096,
        temperature: input.temperature ?? 0.7,
      });
      if (!result.ok) return result;
      return { ok: true, data: result.data.choices[0]?.message.content ?? "" };
    },

    async completeStructured<T>(input: LLMStructuredInput) {
      const result = await this.complete({
        prompt: `${input.prompt}\n\nYou must respond with valid JSON only, no markdown code blocks.`,
        systemPrompt: input.systemPrompt,
        model: input.model,
        maxTokens: input.maxTokens,
        temperature: input.temperature ?? 0.1,
      });

      if (!result.ok) return result;

      try {
        const cleaned = result.data.replace(/```json\n?|\n?```/g, "").trim();
        const parsed = JSON.parse(cleaned);
        return { ok: true, data: input.schema.parse(parsed) as T };
      } catch (err) {
        return {
          ok: false,
          error: new ProviderError(
            err instanceof Error ? err.message : String(err),
            { code: "VALIDATION", providerId: "kimi" }
          ),
        };
      }
    },
  };

  const capabilities: ProviderCapability[] = [llm];

  return {
    provider: kimiProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
