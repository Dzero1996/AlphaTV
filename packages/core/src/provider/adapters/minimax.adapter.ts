import {
  AIProvider,
  Capability,
  GenerationResult,
  LLMCapability,
  LLMInput,
  LLMStructuredInput,
  ProviderAdapter,
  ProviderCapability,
  TextToSpeechCapability,
  TextToSpeechInput,
} from "../types";
import { z } from "zod";

export const minimaxProvider: AIProvider = {
  id: "minimax",
  name: "MiniMax",
  description: "MiniMax 海螺 AI — 大语言模型、语音合成、视频生成",
  category: "multimodal",
  capabilities: [Capability.LLM, Capability.TextToSpeech],
  configSchema: z.object({
    apiKey: z.string().min(1),
    groupId: z.string().optional(),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "填写你的 MiniMax API Key", required: true, help: "从 platform.minimaxi.com 获取" },
    { key: "groupId", label: "Group ID", type: "string", placeholder: "可选，从 MiniMax 控制台获取", help: "部分 API 需要 Group ID" },
  ],
};

type MiniMaxConfig = z.infer<typeof minimaxProvider.configSchema>;

export function createMiniMaxAdapter(config: MiniMaxConfig): ProviderAdapter {
  const baseUrl = "https://api.minimax.chat/v1";

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput): Promise<string> {
      const response = await fetch(`${baseUrl}/text/chatcompletion_v2`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model ?? "MiniMax-Text-01",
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
        throw new Error(`MiniMax LLM error: ${await response.text()}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };
      return data.choices[0]?.message.content ?? "";
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const result = await this.complete({
        prompt: `${input.prompt}\n\nYou must respond with valid JSON only.`,
        systemPrompt: input.systemPrompt,
        model: input.model,
        maxTokens: input.maxTokens,
        temperature: input.temperature ?? 0.3,
      });

      const cleaned = result.replace(/```json\n?|\n?```/g, "").trim();
      return input.schema.parse(JSON.parse(cleaned)) as T;
    },
  };

  const textToSpeech: TextToSpeechCapability = {
    capability: Capability.TextToSpeech,
    async generateSpeech(input: TextToSpeechInput): Promise<GenerationResult> {
      const response = await fetch(`${baseUrl}/t2a_v2`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: input.model ?? "speech-01-turbo",
          text: input.text,
          stream: false,
          voice_setting: {
            voice_id: input.voice ?? "female-qingxin",
            speed: input.speed ?? 1.0,
            vol: 1.0,
          },
        }),
      });

      if (!response.ok) {
        return {
          id: crypto.randomUUID(),
          status: "failed",
          error: `MiniMax TTS error: ${await response.text()}`,
        };
      }

      const data = (await response.json()) as {
        audio_file?: string;
        extra_info?: { audio_length?: number };
      };

      return {
        id: crypto.randomUUID(),
        status: "completed",
        outputUrls: data.audio_file ? [data.audio_file] : undefined,
        metadata: {
          audioLength: data.extra_info?.audio_length,
          format: "mp3",
        },
      };
    },
  };

  const capabilities: ProviderCapability[] = [llm, textToSpeech];

  return {
    provider: minimaxProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
