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
          model: input.model ?? "dall-e-3",
          prompt: input.prompt,
          n: 1,
          size: `${input.width ?? 1024}x${input.height ?? 1024}`,
          response_format: "url",
        }),
      });

      if (!response.ok) {
        const err = await response.text();
        return {
          id: crypto.randomUUID(),
          status: "failed",
          error: `OpenAI DALL-E error: ${err}`,
        };
      }

      const data = (await response.json()) as {
        data: Array<{ url: string }>;
      };

      return {
        id: crypto.randomUUID(),
        status: "completed",
        outputUrls: data.data.map((d) => d.url),
      };
    },
  };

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
          model: input.model ?? "gpt-4o",
          messages: [
            ...(input.systemPrompt
              ? [{ role: "system", content: input.systemPrompt }]
              : []),
            { role: "user", content: input.prompt },
          ],
          max_tokens: input.maxTokens ?? 4096,
          temperature: input.temperature ?? 0.7,
        }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI chat error: ${await response.text()}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };
      return data.choices[0]?.message.content ?? "";
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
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
        }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI structured error: ${await response.text()}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };
      const raw = JSON.parse(data.choices[0]?.message.content ?? "{}");
      return input.schema.parse(raw) as T;
    },
  };

  const capabilities: ProviderCapability[] = [textToImage, llm];

  return {
    provider: openAIProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(
      type: Capability
    ): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
