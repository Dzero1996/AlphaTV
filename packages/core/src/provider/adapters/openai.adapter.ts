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

export function createOpenAIAdapter(config: OpenAIConfig): ProviderAdapter {
  const baseUrl = config.baseUrl ?? "https://api.openai.com/v1";
  const client = new ProviderHttpClient({
    baseUrl,
    headers: { Authorization: `Bearer ${config.apiKey}` },
  });

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput): Promise<GenerationResult> {
      try {
        const data = await client.post<{ data: Array<{ url: string }> }>(
          "/images/generations",
          {
            model: input.model ?? "dall-e-3",
            prompt: input.prompt,
            n: 1,
            size: `${input.width ?? 1024}x${input.height ?? 1024}`,
            response_format: "url",
          }
        );
        return {
          id: crypto.randomUUID(),
          status: "completed",
          outputUrls: data.data.map((d) => d.url),
        };
      } catch (err) {
        return {
          id: crypto.randomUUID(),
          status: "failed",
          error: `OpenAI DALL-E error: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    },
  };

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput): Promise<string> {
      const data = await client.post<{
        choices: Array<{ message: { content: string } }>;
      }>("/chat/completions", {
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
      return data.choices[0]?.message.content ?? "";
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const data = await client.post<{
        choices: Array<{ message: { content: string } }>;
      }>("/chat/completions", {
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
      const raw = JSON.parse(data.choices[0]?.message.content ?? "{}");
      return input.schema.parse(raw) as T;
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
