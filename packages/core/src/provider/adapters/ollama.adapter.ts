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

export const ollamaProvider: AIProvider = {
  id: "ollama",
  name: "Ollama",
  description: "Local LLM via Ollama — supports Llama, Mistral, Gemma, Qwen, and more",
  category: "local",
  capabilities: [Capability.LLM],
  configSchema: z.object({
    baseUrl: z.string().url().default("http://localhost:11434"),
    model: z.string().default("llama3"),
  }),
  configFields: [
    { key: "baseUrl", label: "Ollama URL", type: "string", placeholder: "http://localhost:11434", help: "Ollama server address" },
    { key: "model", label: "Model", type: "string", placeholder: "llama3", help: "Model name as shown in 'ollama list'" },
  ],
};

type OllamaConfig = z.infer<typeof ollamaProvider.configSchema>;

export function createOllamaAdapter(config: OllamaConfig): ProviderAdapter {
  const baseUrl = config.baseUrl;

  const llm: LLMCapability = {
    capability: Capability.LLM,

    async complete(input: LLMInput): Promise<string> {
      const response = await fetch(`${baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: input.model ?? config.model,
          prompt: input.prompt,
          system: input.systemPrompt,
          stream: false,
          options: {
            ...(input.temperature != null ? { temperature: input.temperature } : {}),
            ...(input.maxTokens != null ? { num_predict: input.maxTokens } : {}),
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`Ollama error: ${await response.text()}`);
      }

      const data = (await response.json()) as { response: string };
      return data.response;
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const schemaStr = JSON.stringify(input.schema._def ?? {});
      const enhancedPrompt = `${input.systemPrompt ?? ""}\nYou must respond with valid JSON matching this schema: ${schemaStr}\nRespond ONLY with JSON.\n\n${input.prompt}`;

      const response = await fetch(`${baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: input.model ?? config.model,
          prompt: enhancedPrompt,
          stream: false,
          format: "json",
          options: {
            ...(input.temperature != null ? { temperature: input.temperature } : {}),
            ...(input.maxTokens != null ? { num_predict: input.maxTokens } : {}),
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`Ollama error: ${await response.text()}`);
      }

      const data = (await response.json()) as { response: string };
      const raw = JSON.parse(data.response);
      return input.schema.parse(raw) as T;
    },
  };

  const capabilities: ProviderCapability[] = [llm];

  return {
    provider: ollamaProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
