import { describe, it, expect } from "vitest";
import { createOpenAIAdapter, openAIProvider } from "../openai.adapter";
import { Capability } from "../../../types";

describe("OpenAI adapter", () => {
  it("有效 API key 通过配置校验", () => {
    expect(() => openAIProvider.configSchema.parse({ apiKey: "sk-test123" })).not.toThrow();
  });

  it("缺少 apiKey 时配置校验失败", () => {
    expect(() => openAIProvider.configSchema.parse({})).toThrow();
  });

  it("具有 LLM 能力", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.LLM)).toBeDefined();
  });

  it("具有 TextToImage 能力", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.TextToImage)).toBeDefined();
  });

  it("不支持的能力返回 undefined", () => {
    const adapter = createOpenAIAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.ImageToVideo)).toBeUndefined();
  });
});
