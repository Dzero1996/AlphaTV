import { describe, it, expect } from "vitest";
import { OrchestrationEngine } from "../engine";
import type { OrchestrationGraph, OrchestrationNode, OrchestrationEdge } from "../types";

function makeNode(
  id: string,
  type: OrchestrationNode["type"],
  overrides?: Partial<Record<string, unknown>>
): OrchestrationNode {
  const configDefaults: Record<string, unknown> = {
    type,
    providerId: "deepseek",
    prompt: "test",
  };
  return {
    id,
    type,
    config: { ...configDefaults, ...overrides } as OrchestrationNode["config"],
  };
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  resourceType: string
): OrchestrationEdge {
  return {
    id,
    source,
    target,
    resourceType: resourceType as OrchestrationEdge["resourceType"],
  };
}

const mockEngine = new OrchestrationEngine();

describe("OrchestrationEngine — validate", () => {
  it("rejects graph with a cycle", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "char-1",
          type: "character",
          config: {
            type: "character",
            providerId: "deepseek",
            name: "张远",
            description: "test",
            outputCount: 1,
          },
        },
        {
          id: "script-1",
          type: "script",
          config: { type: "script", providerId: "deepseek" },
        },
      ],
      edges: [
        makeEdge("e1", "char-1", "script-1", "character"),
        makeEdge("e2", "script-1", "char-1", "script"),
      ],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "CYCLE")).toBe(true);
  });

  it("rejects edge with mismatched resource type", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "char-1",
          type: "character",
          config: {
            type: "character",
            providerId: "deepseek",
            name: "张远",
            description: "test",
            outputCount: 1,
          },
        },
        {
          id: "script-1",
          type: "script",
          config: { type: "script", providerId: "deepseek" },
        },
      ],
      edges: [makeEdge("e1", "char-1", "script-1", "worldSetting")],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "RESOURCE_TYPE_MISMATCH")).toBe(true);
  });

  it("rejects edge where target does not accept the resource type", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "world-1",
          type: "world",
          config: { type: "world", providerId: "deepseek", prompt: "test" },
        },
        {
          id: "script-1",
          type: "script",
          config: { type: "script", providerId: "deepseek" },
        },
      ],
      edges: [makeEdge("e1", "world-1", "script-1", "worldSetting")],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "RESOURCE_TYPE_MISMATCH")).toBe(true);
  });

  it("accepts a valid linear graph", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "char-1",
          type: "character",
          config: {
            type: "character",
            providerId: "deepseek",
            name: "张远",
            description: "test",
            outputCount: 1,
          },
        },
        {
          id: "script-1",
          type: "script",
          config: { type: "script", providerId: "deepseek" },
        },
      ],
      edges: [makeEdge("e1", "char-1", "script-1", "character")],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects node with missing providerId", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "char-1",
          type: "character",
          config: {
            type: "character",
            providerId: "",
            name: "张远",
            description: "test",
            outputCount: 1,
          },
        },
      ],
      edges: [],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "MISSING_PROVIDER")).toBe(true);
  });

  it("allows compose node without providerId", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "comp-1", type: "compose", config: { type: "compose", outputFormat: "mp4" } },
      ],
      edges: [],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(true);
  });

  it("rejects empty graph", () => {
    const result = mockEngine.validate({ nodes: [], edges: [] });
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "DISCONNECTED_NODE")).toBe(true);
  });
});

describe("OrchestrationEngine — topologicalSort", () => {
  it("returns nodes in correct order for a linear graph", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "char-1",
          type: "character",
          config: {
            type: "character",
            providerId: "deepseek",
            name: "张远",
            description: "test",
            outputCount: 1,
          },
        },
        {
          id: "script-1",
          type: "script",
          config: { type: "script", providerId: "deepseek" },
        },
        {
          id: "sb-1",
          type: "storyboard",
          config: { type: "storyboard", providerId: "fal" },
        },
      ],
      edges: [
        makeEdge("e1", "char-1", "script-1", "character"),
        makeEdge("e2", "script-1", "sb-1", "script"),
        makeEdge("e3", "char-1", "sb-1", "character"),
      ],
    };
    const sorted = mockEngine.topologicalSort(graph);
    const ids = sorted.map(n => n.id);
    expect(ids.indexOf("char-1")).toBeLessThan(ids.indexOf("script-1"));
    expect(ids.indexOf("script-1")).toBeLessThan(ids.indexOf("sb-1"));
  });

  it("handles single node", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "world-1",
          type: "world",
          config: { type: "world", providerId: "deepseek", prompt: "test" },
        },
      ],
      edges: [],
    };
    const sorted = mockEngine.topologicalSort(graph);
    expect(sorted).toHaveLength(1);
    expect(sorted[0]!.id).toBe("world-1");
  });

  it("handles independent parallel branches", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "world-1",
          type: "world",
          config: { type: "world", providerId: "deepseek", prompt: "test" },
        },
        {
          id: "char-1",
          type: "character",
          config: {
            type: "character",
            providerId: "deepseek",
            name: "A",
            description: "test",
            outputCount: 1,
          },
        },
        {
          id: "char-2",
          type: "character",
          config: {
            type: "character",
            providerId: "deepseek",
            name: "B",
            description: "test",
            outputCount: 1,
          },
        },
      ],
      edges: [
        makeEdge("e1", "world-1", "char-1", "worldSetting"),
        makeEdge("e2", "world-1", "char-2", "worldSetting"),
      ],
    };
    const sorted = mockEngine.topologicalSort(graph);
    const ids = sorted.map(n => n.id);
    expect(ids.indexOf("world-1")).toBeLessThan(ids.indexOf("char-1"));
    expect(ids.indexOf("world-1")).toBeLessThan(ids.indexOf("char-2"));
  });
});
