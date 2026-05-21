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
import { ProviderError, type Result } from "../errors";
import { z } from "zod";
import { ProviderHttpClient } from "../http";

export const minimaxProvider: AIProvider = {
  id: "minimax",
  name: "MiniMax",
  description: "MiniMax 海螺AI — 大语言模型 + 语音合成 (TTS)",
  category: "multimodal",
  capabilities: [Capability.LLM, Capability.TextToSpeech],
  configSchema: z.object({
    apiKey: z.string().min(1),
    groupId: z.string().optional(),
    baseUrl: z.string().url().optional(),
    ttsBaseUrl: z.string().url().optional(),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "eyJ...", required: true, help: "从 minimax.com 获取" },
    { key: "groupId", label: "Group ID", type: "string", placeholder: "您的 Group ID", help: "MiniMax 账户 Group ID，部分 API 需要" },
    { key: "baseUrl", label: "LLM Base URL", type: "string", placeholder: "https://api.minimax.chat/v1", help: "LLM API 地址" },
    { key: "ttsBaseUrl", label: "TTS Base URL", type: "string", placeholder: "https://api.minimax.chat/v1", help: "TTS API 地址" },
  ],
};

type MiniMaxConfig = z.infer<typeof minimaxProvider.configSchema>;

type ChatResponse = {
  choices: Array<{ message: { content: string } }>;
};

type TTSResponse = {
  data?: { audio: string };
  audio?: string;
  base_resp?: { status_code: number; status_msg: string };
};

export function createMiniMaxAdapter(config: MiniMaxConfig): ProviderAdapter {
  const llmBaseUrl = config.baseUrl ?? "https://api.minimax.chat/v1";
  const ttsBaseUrl = config.ttsBaseUrl ?? "https://api.minimax.chat/v1";

  const llmClient = new ProviderHttpClient({
    baseUrl: llmBaseUrl,
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      ...(config.groupId ? { "X-Minimax-Group-Id": config.groupId } : {}),
    },
    providerId: "minimax",
  });

  const ttsClient = new ProviderHttpClient({
    baseUrl: ttsBaseUrl,
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      ...(config.groupId ? { "X-Minimax-Group-Id": config.groupId } : {}),
    },
    providerId: "minimax",
  });

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput) {
      const result = await llmClient.postResult<ChatResponse>("/text/chatcompletion_v2", {
        model: input.model ?? "MiniMax-Text-01",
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
            { code: "VALIDATION", providerId: "minimax" }
          ),
        };
      }
    },
  };

  const textToSpeech: TextToSpeechCapability = {
    capability: Capability.TextToSpeech,
    async generateSpeech(input: TextToSpeechInput) {
      const result = await ttsClient.postResult<TTSResponse>("/t2a_v2", {
        model: input.model ?? "speech-02",
        text: input.text,
        stream: false,
        voice_setting: {
          voice_id: input.voice ?? "male-qn-qingse",
          speed: input.speed ?? 1.0,
          vol: 1.0,
          pitch: 0,
        },
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: "mp3",
          channel: 1,
        },
        ...(input.options ?? {}),
      });
      if (!result.ok) return result;

      const audioData = result.data.data?.audio ?? result.data.audio;
      if (!audioData) {
        return {
          ok: false,
          error: new ProviderError(
            `TTS response missing audio data: ${JSON.stringify(result.data)}`,
            { code: "PROVIDER", providerId: "minimax" }
          ),
        };
      }

      return {
        ok: true,
        data: {
          id: crypto.randomUUID(),
          status: "completed" as const,
          outputUrls: [audioData],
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
