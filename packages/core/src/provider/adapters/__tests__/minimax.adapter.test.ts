import { describe, it, expect } from "vitest";
import { createMiniMaxAdapter, minimaxProvider } from "../minimax.adapter";
import { Capability } from "../../../types";

describe("MiniMax adapter", () => {
  it("valid config with apiKey passes schema validation", () => {
    expect(() => minimaxProvider.configSchema.parse({ apiKey: "test-key-123" })).not.toThrow();
  });

  it("missing apiKey fails schema validation", () => {
    expect(() => minimaxProvider.configSchema.parse({})).toThrow();
  });

  it("supports LLM capability", () => {
    const adapter = createMiniMaxAdapter({ apiKey: "test-key" });
    expect(adapter.getCapability(Capability.LLM)).toBeDefined();
  });

  it("supports TextToSpeech capability", () => {
    const adapter = createMiniMaxAdapter({ apiKey: "test-key" });
    expect(adapter.getCapability(Capability.TextToSpeech)).toBeDefined();
  });

  it("does not support ImageToVideo capability", () => {
    const adapter = createMiniMaxAdapter({ apiKey: "test-key" });
    expect(adapter.getCapability(Capability.ImageToVideo)).toBeUndefined();
  });

  it("has correct provider metadata", () => {
    expect(minimaxProvider.id).toBe("minimax");
    expect(minimaxProvider.category).toBe("multimodal");
    expect(minimaxProvider.capabilities).toContain(Capability.LLM);
    expect(minimaxProvider.capabilities).toContain(Capability.TextToSpeech);
  });

  it("accepts optional groupId and baseUrl", () => {
    expect(() =>
      minimaxProvider.configSchema.parse({
        apiKey: "test-key",
        groupId: "group-123",
        baseUrl: "https://custom.api.com/v1",
        ttsBaseUrl: "https://tts.custom.api.com/v1",
      })
    ).not.toThrow();
  });
});
