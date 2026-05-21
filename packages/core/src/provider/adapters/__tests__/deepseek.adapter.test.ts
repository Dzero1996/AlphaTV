import { describe, it, expect } from "vitest";
import { createDeepSeekAdapter, deepseekProvider } from "../deepseek.adapter";
import { Capability } from "../../../types";

describe("DeepSeek adapter", () => {
  it("有效 API key 通过配置校验", () => {
    expect(() => deepseekProvider.configSchema.parse({ apiKey: "sk-test123" })).not.toThrow();
  });

  it("缺少 apiKey 时配置校验失败", () => {
    expect(() => deepseekProvider.configSchema.parse({})).toThrow();
  });

  it("具有 LLM 能力", () => {
    const adapter = createDeepSeekAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.LLM)).toBeDefined();
  });

  it("不支持 ImageToVideo 能力", () => {
    const adapter = createDeepSeekAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.ImageToVideo)).toBeUndefined();
  });
});
