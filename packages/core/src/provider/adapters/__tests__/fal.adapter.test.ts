import { describe, it, expect } from "vitest";
import { createFalAdapter, falProvider } from "../fal.adapter";
import { Capability } from "../../../types";

describe("fal.ai adapter", () => {
  it("有效 API key 通过配置校验", () => {
    expect(() => falProvider.configSchema.parse({ apiKey: "key-test123" })).not.toThrow();
  });

  it("缺少 apiKey 时配置校验失败", () => {
    expect(() => falProvider.configSchema.parse({})).toThrow();
  });

  it("具有 TextToImage 能力", () => {
    const adapter = createFalAdapter({ apiKey: "key-test" });
    expect(adapter.getCapability(Capability.TextToImage)).toBeDefined();
  });

  it("具有 ImageToVideo 能力", () => {
    const adapter = createFalAdapter({ apiKey: "key-test" });
    expect(adapter.getCapability(Capability.ImageToVideo)).toBeDefined();
  });

  it("不支持 LLM 能力", () => {
    const adapter = createFalAdapter({ apiKey: "key-test" });
    expect(adapter.getCapability(Capability.LLM)).toBeUndefined();
  });
});
