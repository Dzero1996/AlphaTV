import { describe, it, expect, vi } from "vitest";
import { OrchestrationEngine } from "../engine";
import type { ExecutionContext } from "../executors/types";
import type { OrchestrationGraph, OrchestrationNode, OrchestrationEdge } from "../types";
import { ProviderError } from "../../provider/errors";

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

describe("OrchestrationEngine — getTopologicalLevels", () => {
  it("returns levels for a linear graph (world → char → script)", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "world-1", type: "world",
          config: { type: "world", providerId: "deepseek", prompt: "test" },
        },
        {
          id: "char-1", type: "character",
          config: { type: "character", providerId: "deepseek", name: "A", description: "test", outputCount: 1 },
        },
        {
          id: "script-1", type: "script",
          config: { type: "script", providerId: "deepseek" },
        },
      ],
      edges: [
        makeEdge("e1", "world-1", "char-1", "worldSetting"),
        makeEdge("e2", "char-1", "script-1", "character"),
      ],
    };
    const levels = mockEngine.getTopologicalLevels(graph);
    expect(levels).toHaveLength(3);
    expect(levels[0]!.map(n => n.id)).toEqual(["world-1"]);
    expect(levels[1]!.map(n => n.id)).toEqual(["char-1"]);
    expect(levels[2]!.map(n => n.id)).toEqual(["script-1"]);
  });

  it("groups independent nodes into same level", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "world-1", type: "world",
          config: { type: "world", providerId: "deepseek", prompt: "test" },
        },
        {
          id: "char-1", type: "character",
          config: { type: "character", providerId: "deepseek", name: "A", description: "test", outputCount: 1 },
        },
        {
          id: "char-2", type: "character",
          config: { type: "character", providerId: "deepseek", name: "B", description: "test", outputCount: 1 },
        },
      ],
      edges: [
        makeEdge("e1", "world-1", "char-1", "worldSetting"),
        makeEdge("e2", "world-1", "char-2", "worldSetting"),
      ],
    };
    const levels = mockEngine.getTopologicalLevels(graph);
    expect(levels).toHaveLength(2);
    expect(levels[0]!.map(n => n.id)).toEqual(["world-1"]);
    expect(levels[1]!.map(n => n.id).sort()).toEqual(["char-1", "char-2"]);
  });

  it("handles single node", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "world-1", type: "world",
          config: { type: "world", providerId: "deepseek", prompt: "test" },
        },
      ],
      edges: [],
    };
    const levels = mockEngine.getTopologicalLevels(graph);
    expect(levels).toHaveLength(1);
    expect(levels[0]!.map(n => n.id)).toEqual(["world-1"]);
  });

  it("handles diamond graph with correct levels", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        {
          id: "world-1", type: "world",
          config: { type: "world", providerId: "deepseek", prompt: "test" },
        },
        {
          id: "char-1", type: "character",
          config: { type: "character", providerId: "deepseek", name: "A", description: "test", outputCount: 1 },
        },
        {
          id: "scene-1", type: "scene",
          config: { type: "scene", providerId: "deepseek", location: "test", mood: "test" },
        },
        {
          id: "script-1", type: "script",
          config: { type: "script", providerId: "deepseek" },
        },
      ],
      edges: [
        makeEdge("e1", "world-1", "char-1", "worldSetting"),
        makeEdge("e2", "world-1", "scene-1", "worldSetting"),
        makeEdge("e3", "char-1", "script-1", "character"),
        makeEdge("e4", "scene-1", "script-1", "scene"),
      ],
    };
    const levels = mockEngine.getTopologicalLevels(graph);
    expect(levels).toHaveLength(3);
    expect(levels[0]!.map(n => n.id)).toEqual(["world-1"]);
    expect(levels[1]!.map(n => n.id).sort()).toEqual(["char-1", "scene-1"]);
    expect(levels[2]!.map(n => n.id)).toEqual(["script-1"]);
  });
});

describe("OrchestrationEngine — run (parallel levels)", () => {
  const mockProviders = { getAdapterCapability: vi.fn(), listAll: vi.fn() } as any;

  it("executes in dependency order with parallel levels", async () => {
    const engine = new OrchestrationEngine();
    const order: string[] = [];

    engine.registerExecutor({
      nodeType: "world",
      inputResourceTypes: [],
      outputResourceType: "worldSetting",
      execute: async (_c: any, _r: any, _ctx: any) => {
        order.push("world");
        await new Promise(r => setTimeout(r, 50));
        return { ok: true, data: { name: "t", description: "", era: "", location: "", atmosphere: "" } };
      },
    });
    engine.registerExecutor({
      nodeType: "character",
      inputResourceTypes: ["worldSetting"],
      outputResourceType: "character",
      execute: async (_c: any, _r: any, _ctx: any) => {
        order.push("char");
        return { ok: true, data: { name: "A", appearance: "", personality: "", background: "", referenceImages: [] } };
      },
    });

    const graph: OrchestrationGraph = {
      nodes: [
        { id: "w", type: "world", config: { type: "world", providerId: "d", prompt: "test" } },
        { id: "c", type: "character", config: { type: "character", providerId: "d", name: "A", description: "t", outputCount: 1 } },
      ],
      edges: [makeEdge("e", "w", "c", "worldSetting")],
    };

    const result = await engine.run(graph, {
      providers: mockProviders,
      onProgress: () => {},
    });

    expect(order.indexOf("world")).toBeLessThan(order.indexOf("char"));
    expect(result.nodeResults["w"]!.status).toBe("completed");
    expect(result.nodeResults["c"]!.status).toBe("completed");
  });

  it("skips downstream nodes when upstream fails", async () => {
    const engine = new OrchestrationEngine();

    engine.registerExecutor({
      nodeType: "world",
      inputResourceTypes: [],
      outputResourceType: "worldSetting",
      execute: async () => ({ ok: false, error: new ProviderError("API down", { code: "PROVIDER", providerId: "test" }) }),
    });
    engine.registerExecutor({
      nodeType: "character",
      inputResourceTypes: ["worldSetting"],
      outputResourceType: "character",
      execute: async () => ({ ok: true, data: { name: "A", appearance: "", personality: "", background: "", referenceImages: [] } }),
    });

    const graph: OrchestrationGraph = {
      nodes: [
        { id: "w", type: "world", config: { type: "world", providerId: "d", prompt: "t" } },
        { id: "c", type: "character", config: { type: "character", providerId: "d", name: "A", description: "t", outputCount: 1 } },
      ],
      edges: [makeEdge("e", "w", "c", "worldSetting")],
    };

    const result = await engine.run(graph, {
      providers: mockProviders,
      onProgress: () => {},
    });

    expect(result.nodeResults["w"]!.status).toBe("failed");
    expect(result.nodeResults["c"]!.status).toBe("skipped");
  });

  it("calls onNodeComplete for each node", async () => {
    const engine = new OrchestrationEngine();
    const completed: string[] = [];

    engine.registerExecutor({
      nodeType: "world",
      inputResourceTypes: [],
      outputResourceType: "worldSetting",
      execute: async () => ({ ok: true, data: { name: "t", description: "", era: "", location: "", atmosphere: "" } }),
    });
    engine.registerExecutor({
      nodeType: "character",
      inputResourceTypes: ["worldSetting"],
      outputResourceType: "character",
      execute: async () => ({ ok: true, data: { name: "A", appearance: "", personality: "", background: "", referenceImages: [] } }),
    });

    const graph: OrchestrationGraph = {
      nodes: [
        { id: "w", type: "world", config: { type: "world", providerId: "d", prompt: "t" } },
        { id: "c", type: "character", config: { type: "character", providerId: "d", name: "A", description: "t", outputCount: 1 } },
      ],
      edges: [makeEdge("e", "w", "c", "worldSetting")],
    };

    await engine.run(graph, {
      providers: mockProviders,
      onProgress: () => {},
    }, {
      onNodeComplete: async (nodeId, _result) => {
        completed.push(nodeId);
      },
    });

    expect(completed).toContain("w");
    expect(completed).toContain("c");
  });

  it("fails node with no registered executor", async () => {
    const engine = new OrchestrationEngine();

    const graph: OrchestrationGraph = {
      nodes: [
        { id: "unknown-1", type: "world", config: { type: "world", providerId: "d", prompt: "t" } },
      ],
      edges: [],
    };

    const result = await engine.run(graph, {
      providers: mockProviders,
      onProgress: () => {},
    });

    expect(result.nodeResults["unknown-1"]!.status).toBe("failed");
  });
});

describe("OrchestrationEngine — hooks", () => {
  const mockProviders = { getAdapterCapability: vi.fn(), listAll: vi.fn() } as any;

  function makeWorldEngine() {
    const engine = new OrchestrationEngine();
    engine.registerExecutor({
      nodeType: "world",
      inputResourceTypes: [],
      outputResourceType: "worldSetting",
      execute: async () => ({ ok: true, data: { name: "t", description: "", era: "", location: "", atmosphere: "" } }),
    });
    return engine;
  }

  function makeWorldGraph(): OrchestrationGraph {
    return {
      nodes: [
        { id: "w", type: "world", config: { type: "world", providerId: "d", prompt: "t" } },
      ],
      edges: [],
    };
  }

  it("executes a single hook after all nodes complete", async () => {
    const engine = makeWorldEngine();
    let hookRan = false;

    const result = await engine.run(makeWorldGraph(), {
      providers: mockProviders,
      onProgress: () => {},
    }, undefined, [{
      name: "test-hook",
      async execute(results, _ctx) {
        hookRan = true;
        expect(results["w"]!.status).toBe("completed");
      },
    }]);

    expect(hookRan).toBe(true);
    expect(result.hookErrors).toHaveLength(0);
    expect(result.status).toBe("completed");
  });

  it("skips hook when dependency fails", async () => {
    const engine = makeWorldEngine();
    const log: string[] = [];

    const hooks = [
      {
        name: "hook-a",
        async execute(_results, _ctx) { throw new Error("a failed"); },
      },
      {
        name: "hook-b",
        dependsOn: ["hook-a"],
        async execute(_results, _ctx) { log.push("b ran"); },
      },
      {
        name: "hook-c",
        async execute(_results, _ctx) { log.push("c ran"); },
      },
    ];

    const result = await engine.run(makeWorldGraph(), {
      providers: mockProviders,
      onProgress: () => {},
    }, undefined, hooks);

    expect(log).toEqual(["c ran"]);
    expect(result.hookErrors.length).toBeGreaterThanOrEqual(1);
    expect(result.hookErrors.some(e => e.hookName === "hook-a")).toBe(true);
  });

  it("isolates hook failure — subsequent hooks still run", async () => {
    const engine = makeWorldEngine();
    const log: string[] = [];

    const hooks = [
      {
        name: "hook-a",
        async execute(_results, _ctx) { throw new Error("a failed"); },
      },
      {
        name: "hook-b",
        async execute(_results, _ctx) { log.push("b ran"); },
      },
    ];

    const result = await engine.run(makeWorldGraph(), {
      providers: mockProviders,
      onProgress: () => {},
    }, undefined, hooks);

    expect(log).toContain("b ran");
    expect(result.hookErrors).toHaveLength(1);
    expect(result.hookErrors[0]!.hookName).toBe("hook-a");
  });

  it("works without hooks (backward compatible)", async () => {
    const engine = makeWorldEngine();

    const result = await engine.run(makeWorldGraph(), {
      providers: mockProviders,
      onProgress: () => {},
    });

    expect(result.status).toBe("completed");
    expect(result.hookErrors).toHaveLength(0);
    expect(result.nodeResults["w"]!.status).toBe("completed");
  });

  it("allows results mutation across hooks", async () => {
    const engine = makeWorldEngine();

    const hooks = [
      {
        name: "hook-a",
        async execute(results, _ctx) {
          (results["w"]!.output as any).hooked = true;
        },
      },
      {
        name: "hook-b",
        async execute(results, _ctx) {
          expect((results["w"]!.output as any).hooked).toBe(true);
        },
      },
    ];

    const result = await engine.run(makeWorldGraph(), {
      providers: mockProviders,
      onProgress: () => {},
    }, undefined, hooks);

    expect(result.hookErrors).toHaveLength(0);
  });

  it("hook is no-op when no compose nodes exist", async () => {
    const engine = makeWorldEngine();
    let visited = false;

    const hooks = [{
      name: "ffmpeg-compose",
      async execute(results, _ctx) {
        for (const r of Object.values(results)) {
          if (r.nodeType === "compose" && r.status === "completed") visited = true;
        }
      },
    }];

    const result = await engine.run(makeWorldGraph(), {
      providers: mockProviders,
      onProgress: () => {},
    }, undefined, hooks);

    expect(visited).toBe(false);
    expect(result.hookErrors).toHaveLength(0);
  });

  it("computes status correctly — failed node → status failed", async () => {
    const engine = new OrchestrationEngine();
    engine.registerExecutor({
      nodeType: "world",
      inputResourceTypes: [],
      outputResourceType: "worldSetting",
      execute: async () => ({ ok: false, error: new ProviderError("API down", { code: "PROVIDER", providerId: "test" }) }),
    });

    const result = await engine.run(makeWorldGraph(), {
      providers: mockProviders,
      onProgress: () => {},
    });

    expect(result.status).toBe("failed");
    expect(result.nodeResults["w"]!.status).toBe("failed");
  });

  it("rejects hooks with unknown dependency", async () => {
    const engine = makeWorldEngine();

    await expect(engine.run(makeWorldGraph(), {
      providers: mockProviders,
      onProgress: () => {},
    }, undefined, [{
      name: "hook-x",
      dependsOn: ["nonexistent"],
      async execute() {},
    }])).rejects.toThrow(/unknown hook/i);
  });
});
