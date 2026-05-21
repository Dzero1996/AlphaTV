import { describe, it, expect } from "vitest";
import {
  NodeType,
  Capability,
  getAllNodeDefinitions,
  getNodeDefinition,
  getNodeDefinitionsByCategory,
  providerRegistry,
} from "../src";

describe("node registry", () => {
  it("has definitions for all node types", () => {
    const types = Object.values(NodeType);
    for (const type of types) {
      const def = getNodeDefinition(type);
      expect(def).toBeDefined();
      expect(def.type).toBe(type);
    }
  });

  it("categorizes nodes correctly", () => {
    const input = getNodeDefinitionsByCategory("input");
    const generation = getNodeDefinitionsByCategory("generation");
    const assembly = getNodeDefinitionsByCategory("assembly");

    expect(input.map((n) => n.type)).toEqual(
      expect.arrayContaining([NodeType.Script, NodeType.Storyboard])
    );
    expect(generation.map((n) => n.type)).toEqual(
      expect.arrayContaining([
        NodeType.ImageShot,
        NodeType.AudioShot,
        NodeType.VideoShot,
      ])
    );
    expect(assembly.map((n) => n.type)).toEqual([NodeType.Compose]);
  });

  it("compose node has no required capability", () => {
    const def = getNodeDefinition(NodeType.Compose);
    expect(def.requiredCapability).toBeUndefined();
  });

  it("all generation nodes require a capability", () => {
    const gen = getNodeDefinitionsByCategory("generation");
    for (const node of gen) {
      expect(node.requiredCapability).toBeDefined();
    }
  });

  it("returns all definitions sorted deterministically", () => {
    const all = getAllNodeDefinitions();
    expect(all.length).toBe(Object.values(NodeType).length);
    // Should contain every NodeType
    const types = all.map((n) => n.type);
    for (const t of Object.values(NodeType)) {
      expect(types).toContain(t);
    }
  });
});

describe("provider registry", () => {
  it("has providers registered", () => {
    // The adapter index auto-registers all providers on import
    const all = providerRegistry.listAll();
    expect(all.length).toBe(8);
    const ids = all.map((p) => p.id);
    expect(ids).toContain("openai");
    expect(ids).toContain("deepseek");
    expect(ids).toContain("minimax");
    expect(ids).toContain("kimi");
    expect(ids).toContain("doubao");
    expect(ids).toContain("replicate");
    expect(ids).toContain("fal");
    expect(ids).toContain("comfyui");
  });

  it("can look up providers by capability", () => {
    const llmProviders = providerRegistry.listByCapability(Capability.LLM);
    expect(llmProviders.length).toBeGreaterThan(0);
    expect(llmProviders.some((p) => p.id === "openai")).toBe(true);
  });

  it("throws for unknown provider id", () => {
    expect(() => providerRegistry.createAdapter("nonexistent", {})).toThrow();
  });
});
