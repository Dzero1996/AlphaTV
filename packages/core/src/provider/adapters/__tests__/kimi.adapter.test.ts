import { describe, it, expect } from "vitest";
import { createKimiAdapter, kimiProvider } from "../kimi.adapter";
import { Capability } from "../../../types";

describe("Kimi adapter", () => {
  it("valid config with apiKey passes schema validation", () => {
    expect(() => kimiProvider.configSchema.parse({ apiKey: "sk-test123" })).not.toThrow();
  });

  it("missing apiKey fails schema validation", () => {
    expect(() => kimiProvider.configSchema.parse({})).toThrow();
  });

  it("supports LLM capability", () => {
    const adapter = createKimiAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.LLM)).toBeDefined();
  });

  it("does not support TextToSpeech capability", () => {
    const adapter = createKimiAdapter({ apiKey: "sk-test" });
    expect(adapter.getCapability(Capability.TextToSpeech)).toBeUndefined();
  });

  it("has correct provider metadata", () => {
    expect(kimiProvider.id).toBe("kimi");
    expect(kimiProvider.category).toBe("llm");
    expect(kimiProvider.capabilities).toContain(Capability.LLM);
    expect(kimiProvider.capabilities).toHaveLength(1);
  });

  it("accepts optional baseUrl", () => {
    expect(() =>
      kimiProvider.configSchema.parse({
        apiKey: "sk-test",
        baseUrl: "https://custom.api.com/v1",
      })
    ).not.toThrow();
  });
});
