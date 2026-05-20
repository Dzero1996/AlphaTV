import { describe, it, expect } from "vitest";
import { createComfyUIAdapter, comfyUIProvider } from "../comfyui.adapter";
import { Capability } from "../../../types";

describe("ComfyUI adapter", () => {
  it("默认配置通过校验", () => {
    expect(() => comfyUIProvider.configSchema.parse({})).not.toThrow();
  });

  it("自定义 baseUrl 通过配置校验", () => {
    expect(() => comfyUIProvider.configSchema.parse({ baseUrl: "http://localhost:8288" })).not.toThrow();
  });

  it("具有 TextToImage 能力", () => {
    const adapter = createComfyUIAdapter({ baseUrl: "http://localhost:8188" });
    expect(adapter.getCapability(Capability.TextToImage)).toBeDefined();
  });

  it("具有 ImageToVideo 能力", () => {
    const adapter = createComfyUIAdapter({ baseUrl: "http://localhost:8188" });
    expect(adapter.getCapability(Capability.ImageToVideo)).toBeDefined();
  });

  it("不支持 LLM 能力", () => {
    const adapter = createComfyUIAdapter({ baseUrl: "http://localhost:8188" });
    expect(adapter.getCapability(Capability.LLM)).toBeUndefined();
  });
});
