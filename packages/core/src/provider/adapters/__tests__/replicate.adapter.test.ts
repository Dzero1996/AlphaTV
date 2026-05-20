import { describe, it, expect } from "vitest";
import { createReplicateAdapter, replicateProvider } from "../replicate.adapter";
import { Capability } from "../../../types";

describe("Replicate adapter", () => {
  it("有效 API token 通过配置校验", () => {
    expect(() => replicateProvider.configSchema.parse({ apiToken: "r8_test123" })).not.toThrow();
  });

  it("缺少 apiToken 时配置校验失败", () => {
    expect(() => replicateProvider.configSchema.parse({})).toThrow();
  });

  it("具有 TextToImage 能力", () => {
    const adapter = createReplicateAdapter({ apiToken: "r8_test" });
    expect(adapter.getCapability(Capability.TextToImage)).toBeDefined();
  });

  it("具有 ImageToVideo 能力", () => {
    const adapter = createReplicateAdapter({ apiToken: "r8_test" });
    expect(adapter.getCapability(Capability.ImageToVideo)).toBeDefined();
  });

  it("不支持 LLM 能力", () => {
    const adapter = createReplicateAdapter({ apiToken: "r8_test" });
    expect(adapter.getCapability(Capability.LLM)).toBeUndefined();
  });
});
