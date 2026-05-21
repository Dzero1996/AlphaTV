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

export const doubaoProvider: AIProvider = {
  id: "doubao",
  name: "豆包 (Doubao)",
  description: "字节跳动豆包大模型 — OpenAI 兼容 API，支持 Doubao-pro 等模型",
  category: "llm",
  capabilities: [Capability.LLM],
  configSchema: z.object({
    apiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "您的 Ark API Key", required: true, help: "从 console.volcengine.com/ark 获取" },
    { key: "baseUrl", label: "Base URL", type: "string", placeholder: "https://ark.cn-beijing.volces.com/api/v3", help: "火山引擎 Ark API 地址" },
  ],
};

type DoubaoConfig = z.infer<typeof doubaoProvider.configSchema>;

type ChatResponse = {
  choices: Array<{ message: { content: string } }>;
};

export function createDoubaoAdapter(config: DoubaoConfig): ProviderAdapter {
  const baseUrl = config.baseUrl ?? "https://ark.cn-beijing.volces.com/api/v3";
  const client = new ProviderHttpClient({
    baseUrl,
    headers: { Authorization: `Bearer ${config.apiKey}` },
    providerId: "doubao",
  });

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput) {
      const result = await client.postResult<ChatResponse>("/chat/completions", {
        model: input.model ?? "doubao-pro-32k",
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
            { code: "VALIDATION", providerId: "doubao" }
          ),
        };
      }
    },
  };

  const capabilities: ProviderCapability[] = [llm];

  return {
    provider: doubaoProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
