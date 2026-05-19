import {
  AIProvider,
  Capability,
  GenerationResult,
  ProviderAdapter,
  ProviderCapability,
  TextToSpeechCapability,
  TextToSpeechInput,
} from "../types";
import { z } from "zod";

export const localTTSProvider: AIProvider = {
  id: "local-tts",
  name: "Local TTS",
  description: "Local text-to-speech via Piper TTS compatible API — supports multiple voices and languages",
  category: "local",
  capabilities: [Capability.TextToSpeech],
  configSchema: z.object({
    baseUrl: z.string().url().default("http://localhost:5000"),
    voice: z.string().default("en_US-lessac-medium"),
    speaker: z.string().optional(),
  }),
  configFields: [
    { key: "baseUrl", label: "TTS Server URL", type: "string", placeholder: "http://localhost:5000", help: "Piper TTS server or compatible endpoint" },
    { key: "voice", label: "Voice Model", type: "string", placeholder: "en_US-lessac-medium", help: "Voice model name (e.g., en_US-lessac-medium, zh_CN-huayan-medium)" },
    { key: "speaker", label: "Speaker ID", type: "string", placeholder: "Optional multi-speaker model ID", help: "Only needed for multi-speaker voice models" },
  ],
};

type LocalTTSConfig = z.infer<typeof localTTSProvider.configSchema>;

export function createLocalTTSAdapter(config: LocalTTSConfig): ProviderAdapter {
  const tts: TextToSpeechCapability = {
    capability: Capability.TextToSpeech,

    async generateSpeech(input: TextToSpeechInput): Promise<GenerationResult> {
      const id = crypto.randomUUID();

      const response = await fetch(`${config.baseUrl}/api/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: input.text,
          voice: input.voice ?? config.voice,
          speaker: input.options?.speaker ?? config.speaker,
          speed: input.speed ?? 1.0,
        }),
      });

      if (!response.ok) {
        return {
          id,
          status: "failed",
          error: `TTS error (${response.status}): ${await response.text()}`,
        };
      }

      const audioArray = new Uint8Array(await response.arrayBuffer());
      const base64 = btoa(String.fromCharCode(...audioArray));
      const outputUrl = `data:audio/wav;base64,${base64}`;

      return {
        id,
        status: "completed",
        outputUrls: [outputUrl],
        metadata: {
          voice: input.voice ?? config.voice,
          format: "wav",
          size: audioArray.length,
        },
      };
    },
  };

  const capabilities: ProviderCapability[] = [tts];

  return {
    provider: localTTSProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
