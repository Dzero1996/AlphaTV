import { describe, it, expect } from "vitest";
import { createDoubaoAdapter, doubaoProvider } from "../doubao.adapter";
import { Capability } from "../../../types";

describe("Doubao adapter", () => {
  it("valid config with apiKey passes schema validation", () => {
    expect(() => doubaoProvider.configSchema.parse({ apiKey: "test-key-123" })).not.toThrow();
  });

  it("missing apiKey fails schema validation", () => {
    expect(() => doubaoProvider.configSchema.parse({})).toThrow();
  });

  it("supports LLM capability", () => {
    const adapter = createDoubaoAdapter({ apiKey: "test-key" });
    expect(adapter.getCapability(Capability.LLM)).toBeDefined();
  });

  it("does not support TextToSpeech", () => {
    const adapter = createDoubaoAdapter({ apiKey: "test-key" });
    expect(adapter.getCapability(Capability.TextToSpeech)).toBeUndefined();
  });

  it("has correct provider metadata", () => {
    expect(doubaoProvider.id).toBe("doubao");
    expect(doubaoProvider.category).toBe("llm");
    expect(doubaoProvider.capabilities).toContain(Capability.LLM);
    expect(doubaoProvider.capabilities).toHaveLength(1);
  });

  it("accepts optional baseUrl", () => {
    expect(() =>
      doubaoProvider.configSchema.parse({
        apiKey: "test-key",
        baseUrl: "https://custom.ark.api.com/v3",
      })
    ).not.toThrow();
  });
});
