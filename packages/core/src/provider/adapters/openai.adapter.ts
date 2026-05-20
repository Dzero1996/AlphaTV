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
import { ProviderError, type Result } from "../errors";
import { z } from "zod";
import { ProviderHttpClient } from "../http";

export const openAIProvider: AIProvider = {
  id: "openai",
  name: "OpenAI",
  description: "GPT-4o for text, DALL-E for images",
  category: "multimodal",
  capabilities: [Capability.LLM, Capability.TextToImage],
  configSchema: z.object({
    apiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "sk-...", required: true },
    { key: "baseUrl", label: "Base URL", type: "string", placeholder: "https://api.openai.com/v1", help: "Custom endpoint for proxies or compatible services" },
  ],
};

type OpenAIConfig = z.infer<typeof openAIProvider.configSchema>;

type ChatResponse = {
  choices: Array<{ message: { content: string } }>;
};

export function createOpenAIAdapter(config: OpenAIConfig): ProviderAdapter {
  const baseUrl = config.baseUrl ?? "https://api.openai.com/v1";
  const client = new ProviderHttpClient({
    baseUrl,
    headers: { Authorization: `Bearer ${config.apiKey}` },
    providerId: "openai",
  });

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput) {
      const result = await client.postResult<{ data: Array<{ url: string }> }>(
        "/images/generations",
        {
          model: input.model ?? "dall-e-3",
          prompt: input.prompt,
          n: 1,
          size: `${input.width ?? 1024}x${input.height ?? 1024}`,
          response_format: "url",
        }
      );
      if (!result.ok) return result;
      return {
        ok: true,
        data: {
          id: crypto.randomUUID(),
          status: "completed" as const,
          outputUrls: result.data.data.map((d) => d.url),
        },
      };
    },
  };

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput) {
      const result = await client.postResult<ChatResponse>("/chat/completions", {
        model: input.model ?? "gpt-4o",
        messages: [
          ...(input.systemPrompt
            ? [{ role: "system", content: input.systemPrompt }]
            : []),
          { role: "user", content: input.prompt },
        ],
        max_tokens: input.maxTokens ?? 4096,
        temperature: input.temperature ?? 0.7,
      });
      if (!result.ok) return result;
      return { ok: true, data: result.data.choices[0]?.message.content ?? "" };
    },

    async completeStructured<T>(input: LLMStructuredInput) {
      const result = await client.postResult<ChatResponse>("/chat/completions", {
        model: input.model ?? "gpt-4o",
        messages: [
          ...(input.systemPrompt
            ? [{ role: "system", content: input.systemPrompt }]
            : []),
          { role: "user", content: input.prompt },
        ],
        max_tokens: input.maxTokens ?? 4096,
        temperature: input.temperature ?? 0.3,
        response_format: { type: "json_object" },
      });
      if (!result.ok) return result;
      try {
        const raw = JSON.parse(result.data.choices[0]?.message.content ?? "{}");
        return { ok: true, data: input.schema.parse(raw) as T };
      } catch (err) {
        return {
          ok: false,
          error: new ProviderError(
            err instanceof Error ? err.message : String(err),
            { code: "VALIDATION", providerId: "openai" }
          ),
        };
      }
    },
  };

  const capabilities: ProviderCapability[] = [textToImage, llm];

  return {
    provider: openAIProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
