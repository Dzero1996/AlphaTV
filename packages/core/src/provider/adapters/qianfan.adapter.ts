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

export const qianfanProvider: AIProvider = {
  id: "qianfan",
  name: "百度千帆 (Qianfan)",
  description: "百度千帆 ERNIE 大模型与文心一格图像生成",
  category: "multimodal",
  capabilities: [Capability.LLM, Capability.TextToImage],
  configSchema: z.object({
    apiKey: z.string().min(1),
    secretKey: z.string().min(1),
  }),
  configFields: [
    { key: "apiKey", label: "API Key", type: "password", placeholder: "填写你的 API Key", required: true, help: "从 console.bce.baidu.com 获取" },
    { key: "secretKey", label: "Secret Key", type: "password", placeholder: "填写你的 Secret Key", required: true, help: "百度千帆需要 API Key + Secret Key" },
  ],
};

type QianfanConfig = z.infer<typeof qianfanProvider.configSchema>;

async function getAccessToken(config: QianfanConfig): Promise<string> {
  const response = await fetch(
    `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${config.apiKey}&client_secret=${config.secretKey}`,
    { method: "POST" }
  );

  if (!response.ok) throw new Error("Failed to get Baidu access token");
  const data = (await response.json()) as { access_token: string };
  return data.access_token;
}

export function createQianfanAdapter(config: QianfanConfig): ProviderAdapter {
  let tokenCache: { token: string; expires: number } | null = null;

  async function getToken(): Promise<string> {
    if (tokenCache && Date.now() < tokenCache.expires) {
      return tokenCache.token;
    }
    const token = await getAccessToken(config);
    tokenCache = { token, expires: Date.now() + 3600 * 1000 * 24 };
    return token;
  }

  const llm: LLMCapability = {
    capability: Capability.LLM,
    async complete(input: LLMInput): Promise<string> {
      const token = await getToken();
      const response = await fetch(
        `https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/completions_pro?access_token=${token}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: input.model ?? "ernie-4.0-8k",
            messages: [
              ...(input.systemPrompt ? [{ role: "system", content: input.systemPrompt }] : []),
              { role: "user", content: input.prompt },
            ],
            max_output_tokens: input.maxTokens ?? 4096,
            temperature: input.temperature ?? 0.7,
          }),
        }
      );

      if (!response.ok) {
        throw new Error(`Qianfan LLM error: ${await response.text()}`);
      }

      const data = (await response.json()) as { result: string };
      return data.result;
    },

    async completeStructured<T>(input: LLMStructuredInput): Promise<T> {
      const result = await this.complete({
        prompt: `${input.prompt}\n\n请以纯 JSON 格式回复，不要包含 markdown 代码块。`,
        systemPrompt: input.systemPrompt,
        model: input.model,
        maxTokens: input.maxTokens,
        temperature: input.temperature ?? 0.3,
      });

      const cleaned = result.replace(/```json\n?|\n?```/g, "").trim();
      return input.schema.parse(JSON.parse(cleaned)) as T;
    },
  };

  const textToImage: TextToImageCapability = {
    capability: Capability.TextToImage,
    async generateImage(input: TextToImageInput): Promise<GenerationResult> {
      const token = await getToken();
      const response = await fetch(
        `https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/text2image/sd_xl?access_token=${token}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: input.prompt,
            negative_prompt: input.negativePrompt,
            size: `${input.width ?? 1024}x${input.height ?? 1024}`,
            n: 1,
          }),
        }
      );

      if (!response.ok) {
        return {
          id: crypto.randomUUID(),
          status: "failed",
          error: `Qianfan T2I error: ${await response.text()}`,
        };
      }

      const data = (await response.json()) as { data: Array<{ url: string }> };
      return {
        id: crypto.randomUUID(),
        status: "completed",
        outputUrls: data.data?.map((d) => d.url),
      };
    },
  };

  const capabilities: ProviderCapability[] = [llm, textToImage];

  return {
    provider: qianfanProvider,
    capabilities,
    getCapability<T extends ProviderCapability>(type: Capability): T | undefined {
      return capabilities.find((c) => c.capability === type) as T | undefined;
    },
  };
}
