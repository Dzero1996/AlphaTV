import { describe, it, expect } from "vitest";
import {
  validateWorkflow,
  getTopologicalOrder,
  NodeType,
  WorkflowGraph,
} from "../src";

function makeNode(
  id: string,
  type: NodeType,
  overrides?: Partial<{
    label: string;
    config: Record<string, unknown>;
    providerId: string;
    providerConfigId: string;
  }>
) {
  return {
    id,
    type,
    position: { x: 0, y: 0 },
    data: {
      label: overrides?.label ?? id,
      config: overrides?.config ?? {},
      ...(overrides?.providerId ? { providerId: overrides.providerId } : {}),
      ...(overrides?.providerConfigId
        ? { providerConfigId: overrides.providerConfigId }
        : {}),
    },
  };
}

function makeEdge(id: string, source: string, target: string) {
  return { id, source, target };
}

describe("validateWorkflow", () => {
  it("rejects an empty graph", () => {
    const result = validateWorkflow({ nodes: [], edges: [] });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes("no nodes"))).toBe(true);
  });

  it("accepts a script node with outputs connected", () => {
    const graph: WorkflowGraph = {
      nodes: [
        makeNode("n1", NodeType.Script, { config: { genre: "comedy" } }),
        makeNode("n2", NodeType.Storyboard, {
          providerConfigId: "prov1",
        }),
      ],
      edges: [makeEdge("e1", "n1", "n2")],
    };
    const result = validateWorkflow(graph);
    expect(result.valid).toBe(true);
  });

  it("rejects an isolated generation node without provider", () => {
    const graph: WorkflowGraph = {
      nodes: [makeNode("n1", NodeType.ImageShot)],
      edges: [],
    };
    const result = validateWorkflow(graph);
    expect(result.valid).toBe(false);
    expect(
      result.errors.some(
        (e) => e.nodeId === "n1" && e.message.includes("no provider")
      )
    ).toBe(true);
  });

  it("detects cycles", () => {
    const graph: WorkflowGraph = {
      nodes: [
        makeNode("n1", NodeType.Script, { config: { genre: "comedy" } }),
        makeNode("n2", NodeType.Script, { config: { genre: "drama" } }),
      ],
      edges: [makeEdge("e1", "n1", "n2"), makeEdge("e2", "n2", "n1")],
    };
    const result = validateWorkflow(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.message.includes("cycle"))).toBe(true);
  });

  it("flags disconnected nodes", () => {
    const graph: WorkflowGraph = {
      nodes: [
        makeNode("n1", NodeType.Script, { config: { genre: "comedy" } }),
        makeNode("n2", NodeType.ImageShot, {
          providerConfigId: "prov1",
        }),
      ],
      edges: [],
    };
    const result = validateWorkflow(graph);
    expect(result.valid).toBe(false);
    expect(
      result.errors.some((e) => e.message.includes("not connected"))
    ).toBe(true);
  });
});

describe("getTopologicalOrder", () => {
  it("returns nodes in correct order for a linear pipeline", () => {
    const graph: WorkflowGraph = {
      nodes: [
        makeNode("script", NodeType.Script),
        makeNode("storyboard", NodeType.Storyboard),
        makeNode("compose", NodeType.Compose),
      ],
      edges: [
        makeEdge("e1", "script", "storyboard"),
        makeEdge("e2", "storyboard", "compose"),
      ],
    };
    const order = getTopologicalOrder(graph);
    expect(order.map((n) => n.id)).toEqual(["script", "storyboard", "compose"]);
  });

  it("handles independent parallel branches", () => {
    const graph: WorkflowGraph = {
      nodes: [
        makeNode("script", NodeType.Script),
        makeNode("storyboard", NodeType.Storyboard),
        makeNode("img1", NodeType.ImageShot),
        makeNode("img2", NodeType.ImageShot),
        makeNode("compose", NodeType.Compose),
      ],
      edges: [
        makeEdge("e1", "script", "storyboard"),
        makeEdge("e2", "storyboard", "img1"),
        makeEdge("e3", "storyboard", "img2"),
        makeEdge("e4", "img1", "compose"),
        makeEdge("e5", "img2", "compose"),
      ],
    };
    const order = getTopologicalOrder(graph);
    const ids = order.map((n) => n.id);
    // script before storyboard before both images before compose
    expect(ids.indexOf("script")).toBeLessThan(ids.indexOf("storyboard"));
    expect(ids.indexOf("storyboard")).toBeLessThan(ids.indexOf("img1"));
    expect(ids.indexOf("storyboard")).toBeLessThan(ids.indexOf("img2"));
    expect(ids.indexOf("img1")).toBeLessThan(ids.indexOf("compose"));
    expect(ids.indexOf("img2")).toBeLessThan(ids.indexOf("compose"));
  });

  it("handles a single node", () => {
    const graph: WorkflowGraph = {
      nodes: [makeNode("n1", NodeType.Script)],
      edges: [],
    };
    const order = getTopologicalOrder(graph);
    expect(order).toHaveLength(1);
    expect(order[0]!.id).toBe("n1");
  });
});
