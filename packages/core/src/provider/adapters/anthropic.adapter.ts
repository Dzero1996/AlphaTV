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

export const anthropicProvider: AIProvider = {
  id: "anthropic",
  name: "Anthropic",
  description: "Claude for script and storyboard generation",
  category: "llm",
  capabilities: [Capability.LLM],
  configSchema: z.object({
    apiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "sk-ant-...", required: true },
    { key: "baseUrl", label: "Base URL", type: "string", placeholder: "https://api.anthropic.com/v1", help: "Optional custom endpoint" },
  ],
};

type AnthropicConfig = z.infer<typeof anthropicProvider.configSchema>;

export function createAnthropicAdapter(
  config: AnthropicConfig
): ProviderAdapter {
  const baseUrl = config.baseUrl ?? "https://api.anthropic.com/v1";

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput): Promise<string> {
      const response = await fetch(`${baseUrl}/messages`, {
        method: "POST",
        headers: {
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model ?? "claude-sonnet-4-6",
          max_tokens: input.maxTokens ?? 4096,
          system: input.systemPrompt,
          messages: [{ role: "user", content: input.prompt }],
        }),
      });

      if (!response.ok) {
        throw new Error(`Anthropic API error: ${await response.text()}`);
      }

      const data = (await response.json()) as {
        content: Array<{ type: string; text: string }>;
      };
      return data.content
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("");
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const systemWithSchema = [
        input.systemPrompt ?? "",
        `\nYou must respond with valid JSON matching this schema: ${JSON.stringify(
          input.schema._def ?? {}
        )}`,
        "Respond ONLY with the JSON object, no other text.",
      ]
        .filter(Boolean)
        .join("\n");

      const response = await fetch(`${baseUrl}/messages`, {
        method: "POST",
        headers: {
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model ?? "claude-sonnet-4-6",
          max_tokens: input.maxTokens ?? 4096,
          system: systemWithSchema,
          messages: [{ role: "user", content: input.prompt }],
        }),
      });

      if (!response.ok) {
        throw new Error(`Anthropic API error: ${await response.text()}`);
      }

      const data = (await response.json()) as {
        content: Array<{ type: string; text: string }>;
      };
      const text = data.content
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("");
      const raw = JSON.parse(text);
      return input.schema.parse(raw) as T;
    },
  };

  const capabilities: ProviderCapability[] = [llm];

  return {
    provider: anthropicProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(
      type: Capability
    ): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
