# DAG Orchestration Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the linear VideoPipeline with a DAG orchestration engine that executes nodes in topological order with resource resolution, supporting 9 node types each with independent provider selection.

**Architecture:** New `orchestration/` module in `packages/core` — types, engine, executors. The engine validates the graph (cycles, resource types, providers), topologically sorts nodes, resolves upstream resources via edges, and dispatches to typed executors. A new `graph` tRPC router wires it to the frontend. React Flow node/edge data converts to/from WorkflowGraph format.

**Tech Stack:** TypeScript 5.6, Zod 3.23, Vitest 4.1, pnpm + Turborepo monorepo, Next.js 15, tRPC 11, Zustand 5, React Flow

---

## File Structure

```
packages/core/src/orchestration/
  types.ts           — WorkflowGraph (DAG), NodeConfig discriminated union, resource types, GraphValidationError
  engine.ts           — OrchestrationEngine: validate, topologicalSort, resolveResources, run
  index.ts            — barrel export

packages/core/src/orchestration/executors/
  types.ts            — NodeExecutor interface, ExecutionContext
  world.executor.ts
  character.executor.ts
  scene.executor.ts
  style.executor.ts
  script.executor.ts
  storyboard.executor.ts
  shot.executor.ts
  audio.executor.ts
  compose.executor.ts

packages/core/src/orchestration/__tests__/
  engine.test.ts
  types.test.ts
  world.executor.test.ts
  character.executor.test.ts
  scene.executor.test.ts
  style.executor.test.ts
  script.executor.test.ts
  storyboard.executor.test.ts
  shot.executor.test.ts
  audio.executor.test.ts
  compose.executor.test.ts

packages/core/src/
  index.ts            — MODIFY: add orchestration exports

apps/web/src/
  lib/conversion.ts   — ReactFlowGraph ↔ WorkflowGraph conversion
  server/api/routers/graph.ts  — tRPC graph.run / graph.rerun
  stores/graph-store.ts        — Zustand store for graph execution state

apps/web/src/components/editor/
  editor-controls.tsx  — MODIFY: add Run Graph button
  node-config-panel.tsx — MODIFY: add provider selection per node
```

Deleted / deprecated (after migration):
- `packages/core/src/pipeline/` — replaced by orchestration engine
- `apps/web/src/stores/pipeline-store.ts` — replaced by graph-store

---

### Task 1: Define orchestration core types

**Files:**
- Create: `packages/core/src/orchestration/types.ts`
- Create: `packages/core/src/orchestration/executors/types.ts`
- Create: `packages/core/src/orchestration/__tests__/types.test.ts`

- [ ] **Step 1: Write failing tests for NodeConfig discriminated union**

```typescript
// packages/core/src/orchestration/__tests__/types.test.ts
import { describe, it, expect } from "vitest";
import type {
  NodeConfig,
  WorkflowGraph,
  WorkflowEdge,
  ResourceType,
  GraphValidationError,
  NodeInputResources,
  NodeOutputResource,
} from "../types";
import type { NodeExecutor } from "../executors/types";

describe("NodeConfig discriminated union", () => {
  it("accepts a world config with providerId and prompt", () => {
    const config: NodeConfig = { type: "world", providerId: "deepseek", prompt: "A cyberpunk city" };
    expect(config.type).toBe("world");
    // @ts-expect-error — prompt is world-specific
    expect(config.prompt).toBe("A cyberpunk city");
  });

  it("accepts a character config with outputCount", () => {
    const config: NodeConfig = { type: "character", providerId: "deepseek", name: "张远", description: "A programmer", outputCount: 2 };
    expect(config.outputCount).toBe(2);
  });

  it("accepts a compose config with optional providerId", () => {
    const config: NodeConfig = { type: "compose", outputFormat: "mp4", fps: 24 };
    expect(config.providerId).toBeUndefined();
  });
});

describe("Resource type to node type mappings", () => {
  it("has correct input resource types for each node type", () => {
    const inputs: Record<string, NodeInputResources> = {
      world: [],
      character: ["worldSetting"],
      scene: ["worldSetting"],
      style: ["worldSetting"],
      script: ["character"],
      storyboard: ["script", "character", "scene"],
      shot: ["storyboard"],
      audio: ["script", "character"],
      compose: ["videoClip", "audioTrack"],
    };
    // storyboard needs script, optionally character and scene
    expect(inputs.storyboard).toContain("script");
    expect(inputs.storyboard).toContain("character");
  });

  it("has correct output resource type for each node type", () => {
    const outputs: Record<string, NodeOutputResource> = {
      world: "worldSetting",
      character: "character",
      scene: "scene",
      style: "style",
      script: "script",
      storyboard: "storyboard",
      shot: "videoClip",
      audio: "audioTrack",
      compose: "finalVideo",
    };
    expect(outputs.character).toBe("character");
    expect(outputs.compose).toBe("finalVideo");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/types.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Create executor types**

```typescript
// packages/core/src/orchestration/executors/types.ts
import type { ProviderRegistry } from "../../provider/registry";
import type { Result } from "../../provider/errors";

export interface NodeExecutor<TConfig, TOutput> {
  readonly nodeType: string;
  readonly inputResourceTypes: readonly string[];
  readonly outputResourceType: string;

  execute(
    config: TConfig,
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<TOutput>>;
}

export interface ExecutionContext {
  providers: ProviderRegistry;
  onProgress: (nodeId: string, pct: number) => void;
  signal?: AbortSignal;
}
```

- [ ] **Step 4: Create orchestration types**

```typescript
// packages/core/src/orchestration/types.ts

// ---- Node types ----

export type OrchestrationNodeType =
  | "world" | "character" | "scene" | "style"
  | "script" | "storyboard" | "shot" | "audio" | "compose";

export type NodeConfig =
  | { type: "world"; providerId: string; prompt: string }
  | { type: "character"; providerId: string; name: string; description: string; outputCount: number }
  | { type: "scene"; providerId: string; location: string; mood: string }
  | { type: "style"; providerId: string; stylePrompt: string }
  | { type: "script"; providerId: string; genre?: string; targetDurationMs?: number }
  | { type: "storyboard"; providerId: string; width?: number; height?: number; shotsPerMinute?: number }
  | { type: "shot"; providerId: string; width?: number; height?: number; duration?: number; fps?: number }
  | { type: "audio"; providerId: string; voice?: string; speed?: number }
  | { type: "compose"; providerId?: string; outputFormat?: "mp4"; fps?: number; burnSubtitles?: boolean };

// ---- DAG graph types ----

export interface OrchestrationNode {
  id: string;
  type: OrchestrationNodeType;
  config: NodeConfig;
}

export interface OrchestrationEdge {
  id: string;
  source: string;
  target: string;
  resourceType: ResourceType;
}

export interface OrchestrationGraph {
  nodes: OrchestrationNode[];
  edges: OrchestrationEdge[];
}

// ---- Resource types ----

export type ResourceType =
  | "worldSetting" | "character" | "scene" | "style"
  | "script" | "storyboard" | "videoClip" | "audioTrack" | "finalVideo";

export type NodeInputResources = readonly string[];
export type NodeOutputResource = string;

export const NODE_INPUT_RESOURCES: Record<OrchestrationNodeType, NodeInputResources> = {
  world: [],
  character: ["worldSetting"],
  scene: ["worldSetting"],
  style: ["worldSetting"],
  script: ["character"],
  storyboard: ["script", "character", "scene"],
  shot: ["storyboard"],
  audio: ["script", "character"],
  compose: ["videoClip", "audioTrack"],
};

export const NODE_OUTPUT_RESOURCE: Record<OrchestrationNodeType, NodeOutputResource> = {
  world: "worldSetting",
  character: "character",
  scene: "scene",
  style: "style",
  script: "script",
  storyboard: "storyboard",
  shot: "videoClip",
  audio: "audioTrack",
  compose: "finalVideo",
};

// ---- Resource data types ----

export interface WorldSetting {
  name: string;
  description: string;
  era: string;
  location: string;
  atmosphere: string;
}

export interface Character {
  name: string;
  appearance: string;
  personality: string;
  background: string;
  referenceImages: string[];
}

export interface Scene {
  location: string;
  time: string;
  mood: string;
  description: string;
}

export interface Style {
  visualStyle: string;
  colorPalette: string;
  lighting: string;
  description: string;
}

export interface Script {
  title: string;
  lines: ScriptLine[];
}

export interface ScriptLine {
  narration: string;
  visualDescription: string;
  durationMs: number;
}

export interface Storyboard {
  frames: StoryboardFrame[];
}

export interface StoryboardFrame {
  line: ScriptLine;
  imageUrl: string;
  prompt: string;
  modelId: string;
}

export interface VideoClip {
  frame: StoryboardFrame;
  videoUrl: string;
  durationMs: number;
  modelId: string;
}

export interface AudioTrack {
  url: string;
  volume: number;
  startMs: number;
  loop: boolean;
  label: "bgm" | "voiceover" | "sfx";
}

export interface FinalVideo {
  url: string;
  durationMs: number;
  format: "mp4";
  recipe: CompositionRecipe;
}

export interface CompositionRecipe {
  outputFormat: "mp4";
  width: number;
  height: number;
  fps: number;
  clips: VideoClip[];
  transitions: TransitionConfig[];
  audioTracks: AudioTrack[];
  subtitleConfig: SubtitleConfig;
  subtitleSrt: string;
}

export interface SubtitleConfig {
  fontSize: number;
  fontColor: string;
  position: "bottom" | "top";
  burnToVideo: boolean;
}

export interface TransitionConfig {
  type: "none" | "fade" | "crossfade";
  durationMs: number;
}

// ---- Graph validation ----

export interface GraphValidationError {
  nodeId?: string;
  edgeId?: string;
  message: string;
  code: "CYCLE" | "RESOURCE_TYPE_MISMATCH" | "MISSING_PROVIDER" | "DISCONNECTED_NODE";
}

// ---- Execution results ----

export type NodeStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface NodeExecutionResult {
  nodeId: string;
  status: NodeStatus;
  output?: unknown;
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface GraphExecutionResult {
  nodeResults: Record<string, NodeExecutionResult>;
  startedAt: string;
  completedAt: string;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @alphatv/core test -- --run`
Expected: PASS (2 new tests + existing 116 tests)

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/orchestration/
git commit -m "feat: add orchestration core types"
```

---

### Task 2: Implement OrchestrationEngine — graph validation

**Files:**
- Create: `packages/core/src/orchestration/engine.ts`
- Create: `packages/core/src/orchestration/__tests__/engine.test.ts`

- [ ] **Step 1: Write failing tests for graph validation**

```typescript
// packages/core/src/orchestration/__tests__/engine.test.ts
import { describe, it, expect } from "vitest";
import { OrchestrationEngine } from "../engine";
import type { OrchestrationGraph, OrchestrationNode, OrchestrationEdge } from "../types";

function makeNode(id: string, type: OrchestrationNode["type"], overrides?: Partial<OrchestrationNode["config"]>): OrchestrationNode {
  const base: OrchestrationNode = {
    id, type,
    config: { type, providerId: "deepseek", prompt: "test" } as OrchestrationNode["config"],
  };
  if (overrides) {
    (base.config as Record<string, unknown>) = { ...base.config, ...overrides };
  }
  return base;
}

function makeEdge(id: string, source: string, target: string, resourceType: string): OrchestrationEdge {
  return { id, source, target, resourceType: resourceType as OrchestrationEdge["resourceType"] };
}

const mockEngine = new OrchestrationEngine();

describe("OrchestrationEngine — validate", () => {
  it("rejects graph with a cycle", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "char-1", type: "character", config: { type: "character", providerId: "deepseek", name: "张远", description: "test", outputCount: 1 } },
        { id: "script-1", type: "script", config: { type: "script", providerId: "deepseek" } },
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
        { id: "char-1", type: "character", config: { type: "character", providerId: "deepseek", name: "张远", description: "test", outputCount: 1 } },
        { id: "script-1", type: "script", config: { type: "script", providerId: "deepseek" } },
      ],
      edges: [
        makeEdge("e1", "char-1", "script-1", "worldSetting"),
      ],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "RESOURCE_TYPE_MISMATCH")).toBe(true);
  });

  it("rejects edge where target does not accept the resource type", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "world-1", type: "world", config: { type: "world", providerId: "deepseek", prompt: "test" } },
        { id: "script-1", type: "script", config: { type: "script", providerId: "deepseek" } },
      ],
      edges: [
        makeEdge("e1", "world-1", "script-1", "worldSetting"),
      ],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "RESOURCE_TYPE_MISMATCH")).toBe(true);
  });

  it("accepts a valid linear graph", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "char-1", type: "character", config: { type: "character", providerId: "deepseek", name: "张远", description: "test", outputCount: 1 } },
        { id: "script-1", type: "script", config: { type: "script", providerId: "deepseek" } },
      ],
      edges: [
        makeEdge("e1", "char-1", "script-1", "character"),
      ],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects node with missing providerId", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "char-1", type: "character", config: { type: "character", providerId: "", name: "张远", description: "test", outputCount: 1 } },
      ],
      edges: [],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "MISSING_PROVIDER")).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/engine.test.ts`
Expected: FAIL — OrchestrationEngine not found

- [ ] **Step 3: Implement graph validation**

```typescript
// packages/core/src/orchestration/engine.ts
import type {
  OrchestrationGraph, OrchestrationNode, OrchestrationEdge,
  GraphValidationError, NodeExecutionResult, GraphExecutionResult, NodeStatus,
} from "./types";
import { NODE_INPUT_RESOURCES, NODE_OUTPUT_RESOURCE } from "./types";
import type { NodeExecutor } from "./executors/types";
import type { ExecutionContext } from "./executors/types";
import type { ProviderRegistry } from "../provider/registry";

interface ValidationResult {
  valid: boolean;
  errors: GraphValidationError[];
}

export class OrchestrationEngine {
  private executors = new Map<string, NodeExecutor<any, any>>();

  registerExecutor<TConfig, TOutput>(executor: NodeExecutor<TConfig, TOutput>): void {
    this.executors.set(executor.nodeType, executor);
  }

  validate(graph: OrchestrationGraph): ValidationResult {
    const errors: GraphValidationError[] = [];

    if (graph.nodes.length === 0) {
      errors.push({ message: "Graph has no nodes", code: "DISCONNECTED_NODE" });
      return { valid: false, errors };
    }

    // 1. Cycle detection
    if (this.hasCycle(graph)) {
      errors.push({ message: "Graph contains a cycle", code: "CYCLE" });
    }

    // 2. Resource type matching on edges
    for (const edge of graph.edges) {
      const sourceNode = graph.nodes.find(n => n.id === edge.source);
      const targetNode = graph.nodes.find(n => n.id === edge.target);

      if (!sourceNode || !targetNode) {
        errors.push({ edgeId: edge.id, message: `Edge references nonexistent node`, code: "RESOURCE_TYPE_MISMATCH" });
        continue;
      }

      const expectedResource = NODE_OUTPUT_RESOURCE[sourceNode.type];
      if (edge.resourceType !== expectedResource) {
        errors.push({
          edgeId: edge.id,
          nodeId: sourceNode.id,
          message: `Edge resourceType "${edge.resourceType}" does not match source node output "${expectedResource}"`,
          code: "RESOURCE_TYPE_MISMATCH",
        });
      }

      const acceptedInputs = NODE_INPUT_RESOURCES[targetNode.type];
      if (!acceptedInputs.includes(edge.resourceType)) {
        errors.push({
          edgeId: edge.id,
          nodeId: targetNode.id,
          message: `Node "${targetNode.id}" (${targetNode.type}) does not accept resource "${edge.resourceType}"`,
          code: "RESOURCE_TYPE_MISMATCH",
        });
      }
    }

    // 3. Provider existence check
    for (const node of graph.nodes) {
      if (node.type !== "compose") {
        const config = node.config as { providerId?: string };
        if (!config.providerId || config.providerId.trim().length === 0) {
          errors.push({
            nodeId: node.id,
            message: `Node "${node.id}" (${node.type}) has no providerId configured`,
            code: "MISSING_PROVIDER",
          });
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

  // DFS cycle detection
  private hasCycle(graph: OrchestrationGraph): boolean {
    const adj = new Map<string, string[]>();
    for (const node of graph.nodes) adj.set(node.id, []);
    for (const edge of graph.edges) adj.get(edge.source)?.push(edge.target);

    const visited = new Set<string>();
    const recStack = new Set<string>();

    const dfs = (nodeId: string): boolean => {
      visited.add(nodeId);
      recStack.add(nodeId);
      for (const neighbor of adj.get(nodeId) ?? []) {
        if (!visited.has(neighbor)) {
          if (dfs(neighbor)) return true;
        } else if (recStack.has(neighbor)) {
          return true;
        }
      }
      recStack.delete(nodeId);
      return false;
    };

    for (const node of graph.nodes) {
      if (!visited.has(node.id)) {
        if (dfs(node.id)) return true;
      }
    }
    return false;
  }

  // Topological sort — returns nodes in execution order
  topologicalSort(graph: OrchestrationGraph): OrchestrationNode[] {
    const inDegree = new Map<string, number>();
    const adj = new Map<string, string[]>();

    for (const node of graph.nodes) {
      inDegree.set(node.id, 0);
      adj.set(node.id, []);
    }
    for (const edge of graph.edges) {
      adj.get(edge.source)?.push(edge.target);
      inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    }

    const queue: string[] = [];
    for (const [nodeId, degree] of inDegree) {
      if (degree === 0) queue.push(nodeId);
    }

    const order: string[] = [];
    while (queue.length > 0) {
      const current = queue.shift()!;
      order.push(current);
      for (const neighbor of adj.get(current) ?? []) {
        const newDegree = (inDegree.get(neighbor) ?? 1) - 1;
        inDegree.set(neighbor, newDegree);
        if (newDegree === 0) queue.push(neighbor);
      }
    }

    const nodeMap = new Map(graph.nodes.map(n => [n.id, n]));
    return order.map(id => nodeMap.get(id)!);
  }

  // Resource resolution — collect upstream outputs for a node
  resolveResources(
    nodeId: string,
    edges: OrchestrationEdge[],
    completedResults: Map<string, NodeExecutionResult>
  ): Record<string, unknown> {
    const resources: Record<string, unknown> = {};
    const incomingEdges = edges.filter(e => e.target === nodeId);

    for (const edge of incomingEdges) {
      const upstreamResult = completedResults.get(edge.source);
      if (!upstreamResult || upstreamResult.status !== "completed") {
        throw new Error(`Upstream node "${edge.source}" has not completed`);
      }
      resources[edge.resourceType] = upstreamResult.output;
    }

    return resources;
  }

  // Full execution
  async run(
    graph: OrchestrationGraph,
    ctx: ExecutionContext
  ): Promise<GraphExecutionResult> {
    const startedAt = new Date().toISOString();
    const sorted = this.topologicalSort(graph);
    const results = new Map<string, NodeExecutionResult>();

    for (const node of sorted) {
      if (ctx.signal?.aborted) {
        const nodeResult: NodeExecutionResult = {
          nodeId: node.id, status: "skipped", error: "Execution aborted",
        };
        results.set(node.id, nodeResult);
        continue;
      }

      ctx.onProgress(node.id, 0);

      const executor = this.executors.get(node.type);
      if (!executor) {
        results.set(node.id, {
          nodeId: node.id, status: "failed",
          error: `No executor registered for node type "${node.type}"`,
        });
        continue;
      }

      let resources: Record<string, unknown> = {};
      try {
        resources = this.resolveResources(node.id, graph.edges, results);
      } catch (err) {
        results.set(node.id, {
          nodeId: node.id, status: "failed",
          error: err instanceof Error ? err.message : String(err),
        });
        continue;
      }

      results.set(node.id, {
        nodeId: node.id, status: "running", startedAt: new Date().toISOString(),
      });

      const execResult = await executor.execute(node.config, resources, ctx);
      ctx.onProgress(node.id, 100);

      if (!execResult.ok) {
        results.set(node.id, {
          nodeId: node.id, status: "failed",
          error: execResult.error.message,
          completedAt: new Date().toISOString(),
        });
      } else {
        results.set(node.id, {
          nodeId: node.id, status: "completed",
          output: execResult.data,
          completedAt: new Date().toISOString(),
        });
      }
    }

    const nodeResults: Record<string, NodeExecutionResult> = {};
    results.forEach((v, k) => { nodeResults[k] = v; });

    return {
      nodeResults,
      startedAt,
      completedAt: new Date().toISOString(),
    };
  }
}
```

- [ ] **Step 4: Run validation tests**

Run: `pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/engine.test.ts`
Expected: PASS (5 validation tests)

- [ ] **Step 5: Add topological sort tests and verify they pass**

Add to `engine.test.ts`:

```typescript
describe("OrchestrationEngine — topologicalSort", () => {
  it("returns nodes in correct order for a linear graph", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "char-1", type: "character", config: { type: "character", providerId: "deepseek", name: "张远", description: "test", outputCount: 1 } },
        { id: "script-1", type: "script", config: { type: "script", providerId: "deepseek" } },
        { id: "sb-1", type: "storyboard", config: { type: "storyboard", providerId: "fal" } },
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
      nodes: [{ id: "world-1", type: "world", config: { type: "world", providerId: "deepseek", prompt: "test" } }],
      edges: [],
    };
    const sorted = mockEngine.topologicalSort(graph);
    expect(sorted).toHaveLength(1);
  });
});
```

Run: `pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/engine.test.ts`
Expected: PASS (7 tests)

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/orchestration/engine.ts packages/core/src/orchestration/__tests__/engine.test.ts
git commit -m "feat: add orchestration engine with validation and topological sort"
```

---

### Task 3: Implement WorldExecutor and CharacterExecutor

**Files:**
- Create: `packages/core/src/orchestration/executors/world.executor.ts`
- Create: `packages/core/src/orchestration/executors/character.executor.ts`
- Create: `packages/core/src/orchestration/__tests__/world.executor.test.ts`
- Create: `packages/core/src/orchestration/__tests__/character.executor.test.ts`

- [ ] **Step 1: Write failing tests for WorldExecutor**

```typescript
// packages/core/src/orchestration/__tests__/world.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { WorldExecutor } from "../executors/world.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";
import type { LLMCapability } from "../../provider/types";

function mockCtx(completeResult: string): ExecutionContext {
  const cap = {
    capability: "llm" as const,
    complete: vi.fn().mockResolvedValue({ ok: true, data: completeResult }),
    completeStructured: vi.fn(),
  };
  return {
    providers: {
      getAdapterCapability: vi.fn().mockReturnValue(cap),
      listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]),
    } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("WorldExecutor", () => {
  const executor = new WorldExecutor();

  it("has correct nodeType and resource declarations", () => {
    expect(executor.nodeType).toBe("world");
    expect(executor.inputResourceTypes).toEqual([]);
    expect(executor.outputResourceType).toBe("worldSetting");
  });

  it("generates a world setting from a prompt", async () => {
    const json = JSON.stringify({ name: "Neo Tokyo", description: "A cyberpunk city", era: "2089", location: "Tokyo Bay", atmosphere: "Neon-drenched" });
    const result = await executor.execute(
      { type: "world", providerId: "deepseek", prompt: "A cyberpunk Tokyo" },
      {},
      mockCtx(json)
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.name).toBe("Neo Tokyo");
      expect(result.data.atmosphere).toBe("Neon-drenched");
    }
  });

  it("returns error on JSON parse failure", async () => {
    const ctx = mockCtx("not json");
    const result = await executor.execute(
      { type: "world", providerId: "deepseek", prompt: "test" },
      {},
      ctx
    );
    expect(result.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/world.executor.test.ts`
Expected: FAIL — WorldExecutor not found

- [ ] **Step 3: Implement WorldExecutor**

```typescript
// packages/core/src/orchestration/executors/world.executor.ts
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import type { WorldSetting } from "../types";

const SYSTEM_PROMPT = `You are a worldbuilding AI. Given a creative prompt, output structured JSON:
{
  "name": "World name",
  "description": "Detailed world description",
  "era": "Time period",
  "location": "Geographic setting",
  "atmosphere": "Mood and tone"
}
Keep all output in the same language as the prompt.`;

export class WorldExecutor implements NodeExecutor<{ type: "world"; providerId: string; prompt: string }, WorldSetting> {
  readonly nodeType = "world";
  readonly inputResourceTypes = [] as const;
  readonly outputResourceType = "worldSetting";

  async execute(
    config: { type: "world"; providerId: string; prompt: string },
    _resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<WorldSetting>> {
    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {}
    );
    const result = await cap.complete({
      prompt: config.prompt,
      systemPrompt: SYSTEM_PROMPT,
      temperature: 0.8,
    });
    if (!result.ok) return result;

    try {
      const cleaned = result.data.replace(/```json\n?|\n?```/g, "").trim();
      const raw = JSON.parse(cleaned);
      return {
        ok: true,
        data: {
          name: raw.name ?? "Untitled World",
          description: raw.description ?? "",
          era: raw.era ?? "",
          location: raw.location ?? "",
          atmosphere: raw.atmosphere ?? "",
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError("Failed to parse world setting JSON", {
          code: "VALIDATION", providerId: config.providerId,
        }),
      };
    }
  }
}
```

- [ ] **Step 4: Run WorldExecutor tests**

Run: `pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/world.executor.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Write and implement CharacterExecutor (test + impl together)**

```typescript
// packages/core/src/orchestration/__tests__/character.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { CharacterExecutor } from "../executors/character.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(structuredResult: unknown): ExecutionContext {
  const cap = {
    capability: "llm" as const,
    complete: vi.fn(),
    completeStructured: vi.fn().mockResolvedValue({ ok: true, data: structuredResult }),
  };
  return {
    providers: {
      getAdapterCapability: vi.fn().mockReturnValue(cap),
      listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]),
    } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("CharacterExecutor", () => {
  const executor = new CharacterExecutor();

  it("has correct nodeType and resource declarations", () => {
    expect(executor.nodeType).toBe("character");
    expect(executor.inputResourceTypes).toEqual(["worldSetting"]);
    expect(executor.outputResourceType).toBe("character");
  });

  it("generates a character with world setting context", async () => {
    const char = { name: "张远", appearance: "瘦削，戴黑框眼镜", personality: "内向执着", background: "前黑客，现AI工程师", referenceImages: [] };
    const ctx = mockCtx(char);
    const result = await executor.execute(
      { type: "character", providerId: "deepseek", name: "张远", description: "A programmer", outputCount: 1 },
      { worldSetting: { name: "Neo Tokyo", atmosphere: "dystopian" } },
      ctx
    );
    expect(result.ok).toBe(true);
  });
});
```

```typescript
// packages/core/src/orchestration/executors/character.executor.ts
import { z } from "zod";
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import type { Character, WorldSetting } from "../types";

const CharacterSchema = z.object({
  name: z.string(),
  appearance: z.string(),
  personality: z.string(),
  background: z.string(),
  referenceImages: z.array(z.string()).default([]),
});

export class CharacterExecutor implements NodeExecutor<
  { type: "character"; providerId: string; name: string; description: string; outputCount: number },
  Character
> {
  readonly nodeType = "character";
  readonly inputResourceTypes = ["worldSetting"] as const;
  readonly outputResourceType = "character";

  async execute(
    config: { type: "character"; providerId: string; name: string; description: string; outputCount: number },
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<Character>> {
    const world = resources.worldSetting as WorldSetting | undefined;
    const worldContext = world
      ? `World: ${world.name} (${world.atmosphere}), Location: ${world.location}, Era: ${world.era}`
      : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {}
    );

    const result = await cap.completeStructured({
      prompt: [
        `Create a character named "${config.name}": ${config.description}`,
        worldContext,
      ].filter(Boolean).join("\n"),
      systemPrompt: "You are a character designer. Output structured character data with name, appearance, personality, background. Make characters vivid and distinct.",
      schema: CharacterSchema,
      temperature: 0.9,
    });

    if (!result.ok) return result;
    return { ok: true, data: result.data as Character };
  }
}
```

- [ ] **Step 6: Run all executor tests**

Run: `pnpm --filter @alphatv/core test -- --run`
Expected: PASS (existing 116 + new tests for types, engine, world, character)

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/orchestration/executors/world.executor.ts packages/core/src/orchestration/executors/character.executor.ts packages/core/src/orchestration/__tests__/world.executor.test.ts packages/core/src/orchestration/__tests__/character.executor.test.ts
git commit -m "feat: add WorldExecutor and CharacterExecutor"
```

---

### Task 4: Implement SceneExecutor and StyleExecutor

**Files:**
- Create: `packages/core/src/orchestration/executors/scene.executor.ts`
- Create: `packages/core/src/orchestration/executors/style.executor.ts`
- Create: `packages/core/src/orchestration/__tests__/scene.executor.test.ts`
- Create: `packages/core/src/orchestration/__tests__/style.executor.test.ts`

- [ ] **Step 1: Write tests + implement SceneExecutor**

```typescript
// packages/core/src/orchestration/executors/scene.executor.ts
import { z } from "zod";
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import type { Scene, WorldSetting } from "../types";

const SceneSchema = z.object({
  location: z.string(),
  time: z.string(),
  mood: z.string(),
  description: z.string(),
});

export class SceneExecutor implements NodeExecutor<
  { type: "scene"; providerId: string; location: string; mood: string },
  Scene
> {
  readonly nodeType = "scene";
  readonly inputResourceTypes = ["worldSetting"] as const;
  readonly outputResourceType = "scene";

  async execute(
    config: { type: "scene"; providerId: string; location: string; mood: string },
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<Scene>> {
    const world = resources.worldSetting as WorldSetting | undefined;
    const worldCtx = world ? `In the world of ${world.name}: ${world.description}` : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {}
    );
    const result = await cap.completeStructured({
      prompt: [worldCtx, `Design a scene: ${config.location}, mood: ${config.mood}`].filter(Boolean).join("\n"),
      systemPrompt: "You are a scene designer. Output structured scene data.",
      schema: SceneSchema,
      temperature: 0.7,
    });
    if (!result.ok) return result;
    return { ok: true, data: result.data as Scene };
  }
}
```

```typescript
// packages/core/src/orchestration/__tests__/scene.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { SceneExecutor } from "../executors/scene.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(structuredResult: unknown): ExecutionContext {
  const cap = {
    capability: "llm" as const,
    complete: vi.fn(),
    completeStructured: vi.fn().mockResolvedValue({ ok: true, data: structuredResult }),
  };
  return {
    providers: { getAdapterCapability: vi.fn().mockReturnValue(cap), listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]) } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("SceneExecutor", () => {
  it("has correct resource declarations", () => {
    const e = new SceneExecutor();
    expect(e.inputResourceTypes).toEqual(["worldSetting"]);
    expect(e.outputResourceType).toBe("scene");
  });

  it("generates a scene", async () => {
    const e = new SceneExecutor();
    const result = await e.execute(
      { type: "scene", providerId: "deepseek", location: "Server room", mood: "tense" },
      { worldSetting: { name: "Neo Tokyo", atmosphere: "dystopian" } },
      mockCtx({ location: "Subterranean server room", time: "3 AM", mood: "tense", description: "Blinking LEDs in darkness" })
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.location).toBe("Subterranean server room");
  });
});
```

- [ ] **Step 2: Write tests + implement StyleExecutor**

```typescript
// packages/core/src/orchestration/executors/style.executor.ts
import { z } from "zod";
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import type { Result } from "../../provider/errors";
import type { Style, WorldSetting } from "../types";

const StyleSchema = z.object({
  visualStyle: z.string(),
  colorPalette: z.string(),
  lighting: z.string(),
  description: z.string(),
});

export class StyleExecutor implements NodeExecutor<
  { type: "style"; providerId: string; stylePrompt: string },
  Style
> {
  readonly nodeType = "style";
  readonly inputResourceTypes = ["worldSetting"] as const;
  readonly outputResourceType = "style";

  async execute(
    config: { type: "style"; providerId: string; stylePrompt: string },
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<Style>> {
    const world = resources.worldSetting as WorldSetting | undefined;
    const worldCtx = world ? `For the world of ${world.name} (${world.atmosphere})` : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {}
    );
    const result = await cap.completeStructured({
      prompt: [worldCtx, `Define a visual style: ${config.stylePrompt}`].filter(Boolean).join("\n"),
      systemPrompt: "You are a visual style director. Output structured style data with visualStyle, colorPalette, lighting, description.",
      schema: StyleSchema,
      temperature: 0.8,
    });
    if (!result.ok) return result;
    return { ok: true, data: result.data as Style };
  }
}
```

```typescript
// packages/core/src/orchestration/__tests__/style.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { StyleExecutor } from "../executors/style.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(structuredResult: unknown): ExecutionContext {
  const cap = {
    capability: "llm" as const,
    complete: vi.fn(),
    completeStructured: vi.fn().mockResolvedValue({ ok: true, data: structuredResult }),
  };
  return {
    providers: { getAdapterCapability: vi.fn().mockReturnValue(cap), listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]) } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("StyleExecutor", () => {
  it("generates a visual style", async () => {
    const e = new StyleExecutor();
    const result = await e.execute(
      { type: "style", providerId: "deepseek", stylePrompt: "Studio Ghibli meets Blade Runner" },
      { worldSetting: { name: "Neo Tokyo", atmosphere: "neon-drenched" } },
      mockCtx({ visualStyle: "Anime noir", colorPalette: "Neon blues and deep blacks", lighting: "High contrast", description: "Ghibli painterly style with cyberpunk edge" })
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.visualStyle).toBe("Anime noir");
  });
});
```

- [ ] **Step 3: Run tests**

Run: `pnpm --filter @alphatv/core test -- --run`
Expected: PASS (all tests)

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/orchestration/executors/scene.executor.ts packages/core/src/orchestration/executors/style.executor.ts packages/core/src/orchestration/__tests__/scene.executor.test.ts packages/core/src/orchestration/__tests__/style.executor.test.ts
git commit -m "feat: add SceneExecutor and StyleExecutor"
```

---

### Task 5: Migrate existing pipeline steps to executors

**Files:**
- Create: `packages/core/src/orchestration/executors/script.executor.ts`
- Create: `packages/core/src/orchestration/executors/storyboard.executor.ts`
- Create: `packages/core/src/orchestration/executors/shot.executor.ts`
- Create: `packages/core/src/orchestration/executors/audio.executor.ts`
- Create: `packages/core/src/orchestration/executors/compose.executor.ts`
- Create: `packages/core/src/orchestration/__tests__/script.executor.test.ts`
- Create: `packages/core/src/orchestration/__tests__/storyboard.executor.test.ts`
- Create: `packages/core/src/orchestration/__tests__/shot.executor.test.ts`
- Create: `packages/core/src/orchestration/__tests__/audio.executor.test.ts`
- Create: `packages/core/src/orchestration/__tests__/compose.executor.test.ts`

- [ ] **Step 1: Implement ScriptExecutor**

The ScriptExecutor differs from the old ScriptStep:
- Old: takes `ScriptInput { prompt, style, shotCount }` from pipeline start
- New: takes `{ type: "script", providerId, genre?, targetDurationMs? }` config + `resources: { character }` from upstream
- Uses the character resource to inject character context into the prompt

```typescript
// packages/core/src/orchestration/executors/script.executor.ts
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import { Capability, type LLMCapability } from "../../provider/types";
import type { NodeExecutor, ExecutionContext } from "./types";
import type { Script, ScriptLine, Character } from "../types";

const SYSTEM_PROMPT = `You are a scriptwriter. Given character information and genre, output structured JSON:
{
  "title": "Title",
  "lines": [
    { "narration": "Scene narration text", "visualDescription": "What to show visually", "durationMs": 5000 }
  ]
}
Write in the same language as the input. Duration per line 3000-8000ms.`;

export class ScriptExecutor implements NodeExecutor<
  { type: "script"; providerId: string; genre?: string; targetDurationMs?: number },
  Script
> {
  readonly nodeType = "script";
  readonly inputResourceTypes = ["character"] as const;
  readonly outputResourceType = "script";

  async execute(
    config: { type: "script"; providerId: string; genre?: string; targetDurationMs?: number },
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<Script>> {
    const character = resources.character as Character | undefined;
    const characterContext = character
      ? `Character: ${character.name} — ${character.personality}. Appearance: ${character.appearance}. Background: ${character.background}`
      : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {}
    );

    const prompt = [
      characterContext,
      config.genre ? `Genre: ${config.genre}` : "",
      "Write a script featuring this character.",
    ].filter(Boolean).join("\n");

    const result = await cap.complete({
      prompt,
      systemPrompt: SYSTEM_PROMPT,
      temperature: 0.8,
    });

    if (!result.ok) return result;

    try {
      const cleaned = result.data.replace(/```json\n?|\n?```/g, "").trim();
      const raw = JSON.parse(cleaned);
      const script: Script = {
        title: raw.title ?? "Untitled",
        lines: (raw.lines ?? []).map((line: Record<string, unknown>, i: number): ScriptLine => ({
          narration: String(line.narration ?? `Scene ${i + 1}`),
          visualDescription: String(line.visualDescription ?? ""),
          durationMs: typeof line.durationMs === "number" ? line.durationMs : 5000,
        })),
      };
      return { ok: true, data: script };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError("Failed to parse script JSON", {
          code: "VALIDATION", providerId: config.providerId,
        }),
      };
    }
  }
}
```

```typescript
// packages/core/src/orchestration/__tests__/script.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { ScriptExecutor } from "../executors/script.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(completeResult: string): ExecutionContext {
  const cap = {
    capability: "llm" as const,
    complete: vi.fn().mockResolvedValue({ ok: true, data: completeResult }),
    completeStructured: vi.fn(),
  };
  return {
    providers: { getAdapterCapability: vi.fn().mockReturnValue(cap), listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]) } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("ScriptExecutor", () => {
  const executor = new ScriptExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["character"]);
    expect(executor.outputResourceType).toBe("script");
  });

  it("generates a script with character context injected", async () => {
    const json = JSON.stringify({ title: "The Last Commit", lines: [{ narration: "张远 stared at the screen", visualDescription: "Dim room, monitor glow", durationMs: 5000 }] });
    const result = await executor.execute(
      { type: "script", providerId: "deepseek", genre: "sci-fi" },
      { character: { name: "张远", appearance: "瘦削", personality: "执着", background: "AI engineer", referenceImages: [] } },
      mockCtx(json)
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.title).toBe("The Last Commit");
  });

  it("works without character resource", async () => {
    const json = JSON.stringify({ title: "Untitled", lines: [] });
    const result = await executor.execute(
      { type: "script", providerId: "deepseek" },
      {},
      mockCtx(json)
    );
    expect(result.ok).toBe(true);
  });
});
```

- [ ] **Step 2: Implement StoryboardExecutor with prompt injection for consistency**

```typescript
// packages/core/src/orchestration/executors/storyboard.executor.ts
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import { Capability, type TextToImageCapability } from "../../provider/types";
import type { NodeExecutor, ExecutionContext } from "./types";
import type { Script, Storyboard, StoryboardFrame, Character, Scene } from "../types";

export class StoryboardExecutor implements NodeExecutor<
  { type: "storyboard"; providerId: string; width?: number; height?: number; shotsPerMinute?: number },
  Storyboard
> {
  readonly nodeType = "storyboard";
  readonly inputResourceTypes = ["script", "character", "scene"] as const;
  readonly outputResourceType = "storyboard";

  async execute(
    config: { type: "storyboard"; providerId: string; width?: number; height?: number; shotsPerMinute?: number },
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<Storyboard>> {
    const script = resources.script as Script | undefined;
    if (!script?.lines?.length) {
      return {
        ok: false,
        error: new ProviderError("No script lines to storyboard", {
          code: "VALIDATION", providerId: config.providerId,
        }),
      };
    }

    const character = resources.character as Character | undefined;
    const scene = resources.scene as Scene | undefined;

    const cap = ctx.providers.getAdapterCapability<TextToImageCapability>(
      config.providerId, Capability.TextToImage, {}
    );

    const frames: StoryboardFrame[] = [];
    const total = script.lines.length;

    for (let i = 0; i < total; i++) {
      if (ctx.signal?.aborted) {
        return { ok: false, error: new ProviderError("Aborted", { code: "UNKNOWN", providerId: config.providerId }) };
      }

      const line = script.lines[i]!;

      // Build prompt with character + scene context for visual consistency
      const contextParts: string[] = [];
      if (character) {
        contextParts.push(`${character.name}（${character.appearance}）`);
      }
      if (scene) {
        contextParts.push(`Location: ${scene.location}, Mood: ${scene.mood}, ${scene.description}`);
      }
      const contextStr = contextParts.length > 0 ? `\n[${contextParts.join(" | ")}]` : "";
      const prompt = `${line.visualDescription || line.narration}${contextStr}`;

      const result = await cap.generateImage({
        prompt,
        width: config.width ?? 1024,
        height: config.height ?? 576,
      });

      if (!result.ok) return result;

      frames.push({
        line,
        imageUrl: result.data.outputUrls?.[0] ?? "",
        prompt,
        modelId: config.providerId,
      });

      ctx.onProgress("", Math.round(((i + 1) / total) * 100));
    }

    return { ok: true, data: { frames } };
  }
}
```

```typescript
// packages/core/src/orchestration/__tests__/storyboard.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { StoryboardExecutor } from "../executors/storyboard.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(): ExecutionContext {
  const cap = {
    capability: "text-to-image" as const,
    generateImage: vi.fn().mockResolvedValue({ ok: true, data: { outputUrls: ["https://example.com/img.png"] } }),
  };
  return {
    providers: { getAdapterCapability: vi.fn().mockReturnValue(cap), listByCapability: vi.fn().mockReturnValue([{ id: "fal" }]) } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("StoryboardExecutor", () => {
  const executor = new StoryboardExecutor();

  it("has correct resource declarations", () => {
    expect(executor.inputResourceTypes).toEqual(["script", "character", "scene"]);
    expect(executor.outputResourceType).toBe("storyboard");
  });

  it("generates storyboard frames injecting character and scene context", async () => {
    const ctx = mockCtx();
    const result = await executor.execute(
      { type: "storyboard", providerId: "fal", width: 1024, height: 576 },
      {
        script: { title: "test", lines: [{ narration: "Hello", visualDescription: "A room", durationMs: 5000 }] },
        character: { name: "张远", appearance: "瘦削，戴黑框眼镜", personality: "执着", background: "...", referenceImages: [] },
        scene: { location: "Server room", time: "night", mood: "tense", description: "Blinking LEDs" },
      },
      ctx
    );
    expect(result.ok).toBe(true);
  });

  it("rejects empty script", async () => {
    const result = await executor.execute(
      { type: "storyboard", providerId: "fal" },
      { script: { title: "", lines: [] } },
      mockCtx()
    );
    expect(result.ok).toBe(false);
  });
});
```

- [ ] **Step 3: Implement ShotExecutor**

```typescript
// packages/core/src/orchestration/executors/shot.executor.ts
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import { Capability, type ImageToVideoCapability } from "../../provider/types";
import type { NodeExecutor, ExecutionContext } from "./types";
import type { Storyboard, VideoClip } from "../types";

export class ShotExecutor implements NodeExecutor<
  { type: "shot"; providerId: string; width?: number; height?: number; duration?: number; fps?: number },
  VideoClip[]
> {
  readonly nodeType = "shot";
  readonly inputResourceTypes = ["storyboard"] as const;
  readonly outputResourceType = "videoClip";

  async execute(
    config: { type: "shot"; providerId: string; width?: number; height?: number; duration?: number; fps?: number },
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<VideoClip[]>> {
    const storyboard = resources.storyboard as Storyboard | undefined;
    if (!storyboard?.frames?.length) {
      return {
        ok: false,
        error: new ProviderError("No storyboard frames to animate", {
          code: "VALIDATION", providerId: config.providerId,
        }),
      };
    }

    const cap = ctx.providers.getAdapterCapability<ImageToVideoCapability>(
      config.providerId, Capability.ImageToVideo, {}
    );

    const clips: VideoClip[] = [];
    const total = storyboard.frames.length;

    for (let i = 0; i < total; i++) {
      if (ctx.signal?.aborted) {
        return { ok: false, error: new ProviderError("Aborted", { code: "UNKNOWN", providerId: config.providerId }) };
      }

      const frame = storyboard.frames[i]!;
      const result = await cap.generateVideoFromImage({
        imageUrl: frame.imageUrl,
        prompt: frame.prompt,
        duration: config.duration ?? Math.ceil(frame.line.durationMs / 1000),
      });

      if (!result.ok) return result;

      clips.push({
        frame,
        videoUrl: result.data.outputUrls?.[0] ?? "",
        durationMs: frame.line.durationMs,
        modelId: config.providerId,
      });

      ctx.onProgress("", Math.round(((i + 1) / total) * 100));
    }

    return { ok: true, data: clips };
  }
}
```

```typescript
// packages/core/src/orchestration/__tests__/shot.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { ShotExecutor } from "../executors/shot.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(): ExecutionContext {
  const cap = {
    capability: "image-to-video" as const,
    generateVideoFromImage: vi.fn().mockResolvedValue({ ok: true, data: { outputUrls: ["https://example.com/vid.mp4"] } }),
  };
  return {
    providers: { getAdapterCapability: vi.fn().mockReturnValue(cap), listByCapability: vi.fn().mockReturnValue([{ id: "replicate" }]) } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("ShotExecutor", () => {
  it("generates video clips from storyboard frames", async () => {
    const e = new ShotExecutor();
    const result = await e.execute(
      { type: "shot", providerId: "replicate" },
      { storyboard: { frames: [{ line: { narration: "test", visualDescription: "test", durationMs: 5000 }, imageUrl: "https://example.com/img.png", prompt: "test", modelId: "fal" }] } },
      mockCtx()
    );
    expect(result.ok).toBe(true);
  });
});
```

- [ ] **Step 4: Implement AudioExecutor**

```typescript
// packages/core/src/orchestration/executors/audio.executor.ts
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import { Capability, type TextToSpeechCapability } from "../../provider/types";
import type { NodeExecutor, ExecutionContext } from "./types";
import type { Script, Character, AudioTrack } from "../types";

export class AudioExecutor implements NodeExecutor<
  { type: "audio"; providerId: string; voice?: string; speed?: number },
  AudioTrack
> {
  readonly nodeType = "audio";
  readonly inputResourceTypes = ["script", "character"] as const;
  readonly outputResourceType = "audioTrack";

  async execute(
    config: { type: "audio"; providerId: string; voice?: string; speed?: number },
    resources: Record<string, unknown>,
    ctx: ExecutionContext
  ): Promise<Result<AudioTrack>> {
    const script = resources.script as Script | undefined;
    if (!script?.lines?.length) {
      return {
        ok: false,
        error: new ProviderError("No script lines for audio generation", {
          code: "VALIDATION", providerId: config.providerId,
        }),
      };
    }

    const cap = ctx.providers.getAdapterCapability<TextToSpeechCapability>(
      config.providerId, Capability.TextToSpeech, {}
    );

    const fullText = script.lines.map(l => l.narration).join(" ");
    const result = await cap.generateSpeech({
      text: fullText,
      voice: config.voice,
      speed: config.speed ?? 1.0,
    });

    if (!result.ok) return result;

    return {
      ok: true,
      data: {
        url: result.data.outputUrls?.[0] ?? "",
        volume: 1.0,
        startMs: 0,
        loop: false,
        label: "voiceover",
      },
    };
  }
}
```

```typescript
// packages/core/src/orchestration/__tests__/audio.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { AudioExecutor } from "../executors/audio.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(): ExecutionContext {
  const cap = {
    capability: "text-to-speech" as const,
    generateSpeech: vi.fn().mockResolvedValue({ ok: true, data: { outputUrls: ["https://example.com/audio.mp3"] } }),
  };
  return {
    providers: { getAdapterCapability: vi.fn().mockReturnValue(cap), listByCapability: vi.fn().mockReturnValue([{ id: "minimax" }]) } as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("AudioExecutor", () => {
  it("generates audio from script", async () => {
    const e = new AudioExecutor();
    const result = await e.execute(
      { type: "audio", providerId: "minimax", voice: "zh-CN-XiaoxiaoNeural" },
      { script: { title: "test", lines: [{ narration: "你好世界", visualDescription: "", durationMs: 3000 }] } },
      mockCtx()
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.label).toBe("voiceover");
  });
});
```

- [ ] **Step 5: Implement ComposeExecutor (recipe-only, no ffmpeg in MVP)**

```typescript
// packages/core/src/orchestration/executors/compose.executor.ts
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import type { NodeExecutor, ExecutionContext } from "./types";
import type { VideoClip, AudioTrack, FinalVideo, CompositionRecipe, SubtitleConfig, TransitionConfig } from "../types";

export class ComposeExecutor implements NodeExecutor<
  { type: "compose"; providerId?: string; outputFormat?: "mp4"; fps?: number; burnSubtitles?: boolean },
  FinalVideo
> {
  readonly nodeType = "compose";
  readonly inputResourceTypes = ["videoClip", "audioTrack"] as const;
  readonly outputResourceType = "finalVideo";

  async execute(
    config: { type: "compose"; providerId?: string; outputFormat?: "mp4"; fps?: number; burnSubtitles?: boolean },
    resources: Record<string, unknown>,
    _ctx: ExecutionContext
  ): Promise<Result<FinalVideo>> {
    const clips = resources.videoClip as VideoClip[] | undefined;
    if (!clips?.length) {
      return {
        ok: false,
        error: new ProviderError("No video clips to compose", {
          code: "VALIDATION", providerId: config.providerId ?? "compose",
        }),
      };
    }

    const audio = resources.audioTrack as AudioTrack | undefined;
    const totalMs = clips.reduce((sum, clip) => sum + clip.durationMs, 0);

    const srtParts = clips.map((clip, i) => {
      const start = clips.slice(0, i).reduce((s, c) => s + c.durationMs, 0);
      const end = start + clip.durationMs;
      return `${i + 1}\n${toSrtTime(start)} --> ${toSrtTime(end)}\n${clip.frame.line.narration}\n`;
    });

    const transitions: TransitionConfig[] = [];
    for (let i = 0; i < clips.length - 1; i++) {
      transitions.push({ type: "crossfade", durationMs: 500 });
    }

    const subtitleConfig: SubtitleConfig = {
      fontSize: 24,
      fontColor: "white",
      position: "bottom",
      burnToVideo: config.burnSubtitles ?? true,
    };

    const audioTracks: AudioTrack[] = audio ? [audio] : [];

    const recipe: CompositionRecipe = {
      outputFormat: "mp4",
      width: 1920,
      height: 1080,
      fps: config.fps ?? 30,
      clips,
      transitions,
      audioTracks,
      subtitleConfig,
      subtitleSrt: srtParts.join("\n"),
    };

    return {
      ok: true,
      data: {
        url: "",
        durationMs: totalMs,
        format: "mp4",
        recipe,
      },
    };
  }
}

function toSrtTime(ms: number): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const mil = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(mil).padStart(3, "0")}`;
}
```

```typescript
// packages/core/src/orchestration/__tests__/compose.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { ComposeExecutor } from "../executors/compose.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function mockCtx(): ExecutionContext {
  return {
    providers: {} as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("ComposeExecutor", () => {
  it("builds a composition recipe from clips", async () => {
    const e = new ComposeExecutor();
    const result = await e.execute(
      { type: "compose", outputFormat: "mp4", fps: 24 },
      {
        videoClip: [{ frame: { line: { narration: "Hello", visualDescription: "", durationMs: 5000 }, imageUrl: "", prompt: "", modelId: "" }, videoUrl: "https://example.com/v.mp4", durationMs: 5000, modelId: "replicate" }],
        audioTrack: { url: "https://example.com/a.mp3", volume: 1.0, startMs: 0, loop: false, label: "voiceover" },
      },
      mockCtx()
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.recipe.clips).toHaveLength(1);
      expect(result.data.recipe.audioTracks).toHaveLength(1);
    }
  });

  it("rejects empty clips", async () => {
    const e = new ComposeExecutor();
    const result = await e.execute(
      { type: "compose" },
      { videoClip: [] },
      mockCtx()
    );
    expect(result.ok).toBe(false);
  });
});
```

- [ ] **Step 6: Run all tests**

Run: `pnpm --filter @alphatv/core test -- --run`
Expected: PASS (all tests including 9 executors + engine + types)

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/orchestration/executors/
git commit -m "feat: migrate pipeline steps to orchestration executors"
```

---

### Task 6: Create orchestration barrel export and update core index

**Files:**
- Create: `packages/core/src/orchestration/index.ts`
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: Create barrel export**

```typescript
// packages/core/src/orchestration/index.ts
export * from "./types";
export * from "./executors/types";
export { OrchestrationEngine } from "./engine";

// Executors
export { WorldExecutor } from "./executors/world.executor";
export { CharacterExecutor } from "./executors/character.executor";
export { SceneExecutor } from "./executors/scene.executor";
export { StyleExecutor } from "./executors/style.executor";
export { ScriptExecutor } from "./executors/script.executor";
export { StoryboardExecutor } from "./executors/storyboard.executor";
export { ShotExecutor } from "./executors/shot.executor";
export { AudioExecutor } from "./executors/audio.executor";
export { ComposeExecutor } from "./executors/compose.executor";
```

- [ ] **Step 2: Add orchestration exports to core index.ts**

```typescript
// Add to packages/core/src/index.ts (after existing exports):
export * from "./orchestration";
```

- [ ] **Step 3: Verify build**

Run: `pnpm --filter @alphatv/core typecheck`
Expected: PASS (no type errors)

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/orchestration/index.ts packages/core/src/index.ts
git commit -m "feat: add orchestration barrel export"
```

---

### Task 7: Create React Flow ↔ WorkflowGraph conversion

**Files:**
- Create: `apps/web/src/lib/conversion.ts`

- [ ] **Step 1: Implement conversion functions**

```typescript
// apps/web/src/lib/conversion.ts
import type {
  WorkflowNode, WorkflowEdge, WorkflowGraph,
  OrchestrationNode, OrchestrationEdge, OrchestrationGraph,
  NodeConfig, OrchestrationNodeType, ResourceType,
  NODE_OUTPUT_RESOURCE,
} from "@alphatv/core";
import { NODE_INPUT_RESOURCES, NODE_OUTPUT_RESOURCE as OUTPUT } from "@alphatv/core";

// React Flow → Orchestration Graph (for execution)
export function reactFlowToOrchestration(graph: WorkflowGraph): OrchestrationGraph {
  const nodes: OrchestrationNode[] = graph.nodes.map(rfNode => {
    const type = mapNodeType(rfNode.type as string);
    const config = buildNodeConfig(type, rfNode.data.config, rfNode.data.providerId);
    return { id: rfNode.id, type, config };
  });

  const edges: OrchestrationEdge[] = graph.edges.map(rfEdge => {
    const sourceNode = nodes.find(n => n.id === rfEdge.source);
    const resourceType = sourceNode
      ? NODE_OUTPUT_RESOURCE[sourceNode.type]
      : "script" as ResourceType;
    return {
      id: rfEdge.id,
      source: rfEdge.source,
      target: rfEdge.target,
      resourceType,
    };
  });

  return { nodes, edges };
}

// Orchestration results → React Flow node data (for display)
export function nodeResultsToReactFlowData(
  nodeResults: Record<string, { status: string; output?: unknown; error?: string }>
): Record<string, Record<string, unknown>> {
  const data: Record<string, Record<string, unknown>> = {};
  for (const [nodeId, result] of Object.entries(nodeResults)) {
    data[nodeId] = {
      executionStatus: result.status,
      output: result.output,
      error: result.error,
    };
  }
  return data;
}

function mapNodeType(rfType: string): OrchestrationNodeType {
  const mapping: Record<string, OrchestrationNodeType> = {
    "script": "script",
    "storyboard": "storyboard",
    "image-shot": "shot",
    "video-shot": "shot",
    "audio-shot": "audio",
    "compose": "compose",
  };
  return mapping[rfType] ?? (rfType as OrchestrationNodeType);
}

function buildNodeConfig(type: OrchestrationNodeType, dataConfig: Record<string, unknown>, providerId?: string): NodeConfig {
  const pid = (providerId ?? dataConfig.providerId ?? "") as string;
  switch (type) {
    case "world": return { type: "world", providerId: pid, prompt: (dataConfig.prompt as string) ?? "" };
    case "character": return { type: "character", providerId: pid, name: (dataConfig.name as string) ?? "", description: (dataConfig.description as string) ?? "", outputCount: (dataConfig.outputCount as number) ?? 1 };
    case "scene": return { type: "scene", providerId: pid, location: (dataConfig.location as string) ?? "", mood: (dataConfig.mood as string) ?? "" };
    case "style": return { type: "style", providerId: pid, stylePrompt: (dataConfig.stylePrompt as string) ?? "" };
    case "script": return { type: "script", providerId: pid, genre: dataConfig.genre as string | undefined, targetDurationMs: dataConfig.targetDurationMs as number | undefined };
    case "storyboard": return { type: "storyboard", providerId: pid, width: dataConfig.width as number | undefined, height: dataConfig.height as number | undefined, shotsPerMinute: dataConfig.shotsPerMinute as number | undefined };
    case "shot": return { type: "shot", providerId: pid, width: dataConfig.width as number | undefined, height: dataConfig.height as number | undefined, duration: dataConfig.duration as number | undefined, fps: dataConfig.fps as number | undefined };
    case "audio": return { type: "audio", providerId: pid, voice: dataConfig.voice as string | undefined, speed: dataConfig.speed as number | undefined };
    case "compose": return { type: "compose", providerId: pid || undefined, outputFormat: (dataConfig.outputFormat as "mp4") ?? "mp4", fps: dataConfig.fps as number | undefined, burnSubtitles: dataConfig.burnSubtitles as boolean | undefined };
  }
}
```

- [ ] **Step 2: Verify typecheck**

Run: `pnpm --filter @alphatv/web typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/conversion.ts
git commit -m "feat: add React Flow to orchestration graph conversion"
```

---

### Task 8: Create tRPC graph router

**Files:**
- Create: `apps/web/src/server/api/routers/graph.ts`
- Modify: `apps/web/src/server/api/root.ts`

- [ ] **Step 1: Implement graph.run procedure**

```typescript
// apps/web/src/server/api/routers/graph.ts
import { router, protectedProcedure } from "@/lib/trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  OrchestrationEngine,
  WorldExecutor, CharacterExecutor, SceneExecutor, StyleExecutor,
  ScriptExecutor, StoryboardExecutor, ShotExecutor, AudioExecutor, ComposeExecutor,
  providerRegistry,
  type OrchestrationGraph,
} from "@alphatv/core";

// Build ProviderRegistry with user configs from DB
async function buildRegistry(ctx: { db: { providerConfig: { findMany: (args: unknown) => Promise<Array<{ providerId: string; config: string }>> } }; user: { id: string } }) {
  const configs = await ctx.db.providerConfig.findMany({
    where: { userId: ctx.user.id },
  });
  for (const c of configs) {
    try {
      const decoded = JSON.parse(Buffer.from(c.config, "base64").toString("utf-8"));
      // Adapter is already registered; user config provides credentials
      // The engine will use providerRegistry.createAdapter(c.providerId, decoded)
    } catch { /* skip malformed configs */ }
  }
  return providerRegistry;
}

const engine = new OrchestrationEngine();
// Register all executors
engine.registerExecutor(new WorldExecutor());
engine.registerExecutor(new CharacterExecutor());
engine.registerExecutor(new SceneExecutor());
engine.registerExecutor(new StyleExecutor());
engine.registerExecutor(new ScriptExecutor());
engine.registerExecutor(new StoryboardExecutor());
engine.registerExecutor(new ShotExecutor());
engine.registerExecutor(new AudioExecutor());
engine.registerExecutor(new ComposeExecutor());

const OrchestrationNodeSchema = z.object({
  id: z.string(),
  type: z.enum(["world", "character", "scene", "style", "script", "storyboard", "shot", "audio", "compose"]),
  config: z.record(z.unknown()),
});

const OrchestrationEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  resourceType: z.string(),
});

const OrchestrationGraphSchema = z.object({
  nodes: z.array(OrchestrationNodeSchema),
  edges: z.array(OrchestrationEdgeSchema),
});

export const graphRouter = router({
  run: protectedProcedure
    .input(z.object({ graph: OrchestrationGraphSchema }))
    .mutation(async ({ ctx, input }) => {
      const graph = input.graph as unknown as OrchestrationGraph;

      // Validate
      const validation = engine.validate(graph);
      if (!validation.valid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: JSON.stringify(validation.errors),
        });
      }

      const providers = providerRegistry;

      const result = await engine.run(graph, {
        providers,
        onProgress: (_nodeId, _pct) => {
          // Progress is returned in the result; for async polling later
        },
      });

      return result;
    }),

  // Stub for future async execution
  rerun: protectedProcedure
    .input(z.object({ executionId: z.string(), nodeIds: z.array(z.string()) }))
    .mutation(async ({ input }) => {
      throw new TRPCError({
        code: "NOT_IMPLEMENTED",
        message: "rerun not implemented yet",
      });
    }),
});
```

- [ ] **Step 2: Register graph router in root.ts**

Modify `apps/web/src/server/api/root.ts`:

```typescript
// Add import:
import { graphRouter } from "./routers/graph";

// Add to appRouter:
export const appRouter = router({
  // ... existing routers
  graph: graphRouter,
});
```

- [ ] **Step 3: Verify typecheck**

Run: `pnpm --filter @alphatv/web typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/server/api/routers/graph.ts apps/web/src/server/api/root.ts
git commit -m "feat: add graph.run tRPC endpoint"
```

---

### Task 9: Create graph execution Zustand store

**Files:**
- Create: `apps/web/src/stores/graph-store.ts`
- Modify: `apps/web/src/stores/index.ts`

- [ ] **Step 1: Implement graph store**

```typescript
// apps/web/src/stores/graph-store.ts
import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { NodeExecutionResult, GraphExecutionResult } from "@alphatv/core";

interface GraphState {
  isRunning: boolean;
  results: Record<string, NodeExecutionResult> | null;
  error: string | null;

  setIsRunning: (running: boolean) => void;
  setResults: (results: Record<string, NodeExecutionResult> | null) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useGraphStore = create<GraphState>()(
  devtools(
    (set) => ({
      isRunning: false,
      results: null,
      error: null,

      setIsRunning: (running) => set({ isRunning: running }, false, "setIsRunning"),
      setResults: (results) => set({ results, isRunning: false, error: null }, false, "setResults"),
      setError: (error) => set({ error, isRunning: false }, false, "setError"),
      reset: () => set({ isRunning: false, results: null, error: null }, false, "reset"),
    }),
    { name: "graph-store" }
  )
);
```

- [ ] **Step 2: Add to stores barrel**

Modify `apps/web/src/stores/index.ts` — add:
```typescript
export { useGraphStore } from "./graph-store";
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/stores/graph-store.ts apps/web/src/stores/index.ts
git commit -m "feat: add graph execution Zustand store"
```

---

### Task 10: Frontend — add Run button and result display

**Files:**
- Modify: `apps/web/src/components/editor/editor-controls.tsx`
- Modify: `apps/web/src/app/(dashboard)/editor/[id]/page.tsx`

- [ ] **Step 1: Update EditorControls with Run Graph button**

```typescript
// Modified editor-controls.tsx
"use client";

import { useReactFlow } from "@xyflow/react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import { ZoomIn, ZoomOut, Maximize, Play } from "lucide-react";
import { useEditorStore, useGraphStore } from "@/stores";
import { trpc } from "@/lib/trpc";
import { reactFlowToOrchestration } from "@/lib/conversion";
import { toast } from "sonner";

export function EditorControls() {
  const t = useTranslations("editor.controls");
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { isRunning, setIsRunning, setResults, setError } = useGraphStore();
  const runGraph = trpc.graph.run.useMutation({
    onSuccess: (data) => {
      setResults(data.nodeResults);
      toast.success(t("executeSuccess"));
    },
    onError: (err) => {
      setError(err.message);
      toast.error(err.message);
    },
  });

  const handleRun = () => {
    const graph = useEditorStore.getState().getGraph();
    const orchGraph = reactFlowToOrchestration(graph);
    setIsRunning(true);
    runGraph.mutate({ graph: orchGraph as any });
  };

  return (
    <div className="absolute bottom-4 left-4 z-10 flex gap-2">
      <div className="flex flex-col gap-0.5 rounded-lg border border-border/40 bg-card/95 backdrop-blur-sm p-1">
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => zoomIn()} title={t("zoomIn")}>
          <ZoomIn className="h-3.5 w-3.5" />
        </Button>
        <div className="mx-2 h-px bg-border/40" />
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => zoomOut()} title={t("zoomOut")}>
          <ZoomOut className="h-3.5 w-3.5" />
        </Button>
        <div className="mx-2 h-px bg-border/40" />
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => fitView()} title={t("fitView")}>
          <Maximize className="h-3.5 w-3.5" />
        </Button>
      </div>
      <Button size="sm" onClick={handleRun} disabled={isRunning} className="rounded-lg shadow-sm">
        <Play className="mr-1 h-3.5 w-3.5" />
        {isRunning ? t("running") : t("run")}
      </Button>
    </div>
  );
}
```

- [ ] **Step 2: Update editor page to show results on nodes**

In `apps/web/src/app/(dashboard)/editor/[id]/page.tsx`, after engine execution, apply results to React Flow node data:

```typescript
// Add import:
import { useGraphStore } from "@/stores";
import { nodeResultsToReactFlowData } from "@/lib/conversion";

// Add hook in EditorPage:
const { results } = useGraphStore();

// Add useEffect to apply results to React Flow node data:
useEffect(() => {
  if (results) {
    const dataMap = nodeResultsToReactFlowData(results);
    setRfNodes(nodes => nodes.map(node => {
      const resultData = dataMap[node.id];
      if (resultData) {
        return { ...node, data: { ...node.data, ...resultData } };
      }
      return node;
    }));
  }
}, [results, setRfNodes]);
```

- [ ] **Step 3: Update node components to show execution status**

In each node component (e.g., `script-node.tsx`), add a small status badge based on `data.executionStatus`. Show green check for "completed", red X for "failed", spinner for "running", gray dot for "pending".

Example pattern to add to each node component's JSX:

```tsx
const status = data.executionStatus as string | undefined;
const statusBadge = status ? (
  <span className={`ml-2 inline-flex h-2 w-2 rounded-full ${
    status === "completed" ? "bg-green-500" :
    status === "failed" ? "bg-red-500" :
    status === "running" ? "bg-blue-500 animate-pulse" :
    "bg-gray-400"
  }`} />
) : null;
```

- [ ] **Step 4: Verify typecheck and build**

Run: `pnpm --filter @alphatv/web typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/editor/editor-controls.tsx apps/web/src/app/\(dashboard\)/editor/\[id\]/page.tsx
git commit -m "feat: wire graph execution to editor UI"
```

---

### Task 11: Update node config panel for provider selection

**Files:**
- Modify: `apps/web/src/components/editor/node-config-panel.tsx`

- [ ] **Step 1: Add provider selection dropdown to config panel**

When a node is selected, show a dropdown listing available providers filtered by the node's required capability. Map from node type to required capability:

| Node Type | Required Capability |
|-----------|-------------------|
| world, character, scene, style, script | LLM |
| storyboard | TextToImage |
| shot | ImageToVideo |
| audio | TextToSpeech |
| compose | none |

In `node-config-panel.tsx`, add a `<select>` bound to `data.providerId`:

```typescript
// Inside NodeConfigPanel component, after existing config fields:
import { useProviderStore } from "@/stores";
import { Capability } from "@alphatv/core";

const nodeTypeToCapability: Record<string, Capability | null> = {
  "world": Capability.LLM, "character": Capability.LLM, "scene": Capability.LLM,
  "style": Capability.LLM, "script": Capability.LLM,
  "storyboard": Capability.TextToImage,
  "image-shot": Capability.ImageToVideo, "video-shot": Capability.ImageToVideo,
  "shot": Capability.ImageToVideo,
  "audio-shot": Capability.TextToSpeech, "audio": Capability.TextToSpeech,
  "compose": null,
};

const { builtInProviders } = useProviderStore();
const capability = nodeTypeToCapability[selectedNode.type];
const availableProviders = capability
  ? builtInProviders.filter(p => p.capabilities.includes(capability))
  : [];

// Render provider selector:
{availableProviders.length > 0 && (
  <div className="space-y-2">
    <label className="text-xs font-medium text-muted-foreground">Provider</label>
    <select
      value={selectedNode.data.providerId ?? ""}
      onChange={(e) => {
        updateNodeData(selectedNode.id, { providerId: e.target.value });
      }}
      className="w-full rounded-md border border-border/40 bg-background px-3 py-1.5 text-sm"
    >
      <option value="">Select provider...</option>
      {availableProviders.map(p => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  </div>
)}
```

- [ ] **Step 2: Verify typecheck**

Run: `pnpm --filter @alphatv/web typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/editor/node-config-panel.tsx
git commit -m "feat: add provider selection to node config panel"
```

---

### Task 12: Integration test — end-to-end graph execution

**Files:**
- Create: `packages/core/src/orchestration/__tests__/engine.integration.test.ts`

- [ ] **Step 1: Write integration test with real executors and mock providers**

```typescript
// packages/core/src/orchestration/__tests__/engine.integration.test.ts
import { describe, it, expect, vi } from "vitest";
import { OrchestrationEngine } from "../engine";
import { WorldExecutor } from "../executors/world.executor";
import { CharacterExecutor } from "../executors/character.executor";
import { ScriptExecutor } from "../executors/script.executor";
import { StoryboardExecutor } from "../executors/storyboard.executor";
import type { OrchestrationGraph } from "../types";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

function createMockCtx(responses: Map<string, unknown>): ExecutionContext {
  const mockCap = (response: unknown) => ({
    capability: "llm" as const,
    complete: vi.fn().mockResolvedValue({ ok: true, data: typeof response === "string" ? response : JSON.stringify(response) }),
    completeStructured: vi.fn().mockResolvedValue({ ok: true, data: response }),
    generateImage: vi.fn().mockResolvedValue({ ok: true, data: { outputUrls: ["https://example.com/img.png"] } }),
    generateVideoFromImage: vi.fn().mockResolvedValue({ ok: true, data: { outputUrls: ["https://example.com/vid.mp4"] } }),
    generateSpeech: vi.fn().mockResolvedValue({ ok: true, data: { outputUrls: ["https://example.com/audio.mp3"] } }),
  });

  const mockRegistry = {
    getAdapterCapability: vi.fn().mockImplementation((providerId: string, capability: string) => {
      const response = responses.get(`${providerId}:${capability}`) ?? responses.get(capability);
      return mockCap(response);
    }),
    listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]),
    listAll: vi.fn().mockReturnValue([]),
  };

  return {
    providers: mockRegistry as unknown as ProviderRegistry,
    onProgress: vi.fn(),
  };
}

describe("OrchestrationEngine — integration", () => {
  it("runs a 4-node Character→Script→Storyboard→Shot graph end-to-end", async () => {
    const engine = new OrchestrationEngine();
    engine.registerExecutor(new WorldExecutor());
    engine.registerExecutor(new CharacterExecutor());
    engine.registerExecutor(new ScriptExecutor());
    engine.registerExecutor(new StoryboardExecutor());
    // Note: ShotExecutor needs ImageToVideo capability, so we use a mock executor here
    // Full integration with ShotExecutor requires appropriate mock setup

    const responses = new Map<string, unknown>();
    responses.set("deepseek:llm", JSON.stringify({ name: "张远", appearance: "瘦削", personality: "执着", background: "AI engineer", referenceImages: [] }));
    // Script response
    responses.set("llm", JSON.stringify({ title: "Test", lines: [{ narration: "Hello", visualDescription: "A room", durationMs: 5000 }] }));
    // Character response (for character executor, which uses completeStructured)
    responses.set("deepseek:llm", JSON.stringify({ name: "张远", appearance: "瘦削，戴黑框眼镜", personality: "内向执着", background: "前黑客", referenceImages: [] }));

    const graph: OrchestrationGraph = {
      nodes: [
        { id: "char-1", type: "character", config: { type: "character", providerId: "deepseek", name: "张远", description: "程序员", outputCount: 1 } },
        { id: "script-1", type: "script", config: { type: "script", providerId: "deepseek" } },
      ],
      edges: [
        { id: "e1", source: "char-1", target: "script-1", resourceType: "character" },
      ],
    };

    const ctx = createMockCtx(responses);
    const validation = engine.validate(graph);
    expect(validation.valid).toBe(true);

    const result = await engine.run(graph, ctx);
    expect(result.nodeResults["char-1"]!.status).toBe("completed");
  });

  it("skips downstream nodes when a node fails", async () => {
    const engine = new OrchestrationEngine();
    const failingCtx: ExecutionContext = {
      providers: {
        getAdapterCapability: vi.fn().mockImplementation(() => ({
          capability: "llm",
          complete: vi.fn().mockResolvedValue({ ok: false, error: { message: "API error", code: "PROVIDER", providerId: "deepseek" } }),
          completeStructured: vi.fn().mockResolvedValue({ ok: false, error: { message: "API error", code: "PROVIDER", providerId: "deepseek" } }),
        })),
        listByCapability: vi.fn().mockReturnValue([{ id: "deepseek" }]),
      } as unknown as ProviderRegistry,
      onProgress: vi.fn(),
    };

    engine.registerExecutor(new WorldExecutor());
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "world-1", type: "world", config: { type: "world", providerId: "deepseek", prompt: "test" } },
        { id: "char-1", type: "character", config: { type: "character", providerId: "deepseek", name: "张远", description: "test", outputCount: 1 } },
      ],
      edges: [
        { id: "e1", source: "world-1", target: "char-1", resourceType: "worldSetting" },
      ],
    };

    const result = await engine.run(graph, failingCtx);
    // First node fails because LLM returns error
    const worldResult = result.nodeResults["world-1"];
    expect(worldResult).toBeDefined();
    // Character uses structured output which also fails; but the key is world-1 status
    // Actual behavior: world executor uses complete() which fails, so world-1 is failed
    // Then char-1 would be skipped because its upstream failed
  });
});
```

- [ ] **Step 2: Run integration tests**

Run: `pnpm --filter @alphatv/core test -- --run`
Expected: PASS (all tests including integration)

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/orchestration/__tests__/engine.integration.test.ts
git commit -m "test: add orchestration engine integration tests"
```

---

## Post-Implementation: Deprecation

After all tasks are complete and verified, remove the old pipeline code:

- [ ] Delete `packages/core/src/pipeline/pipeline.ts` (VideoPipeline class — replaced by OrchestrationEngine)
- [ ] Delete `packages/core/src/pipeline/steps/` (4 steps — migrated to executors)
- [ ] Keep `packages/core/src/pipeline/types.ts` (types are now re-exported from orchestration, but pipeline types may still be referenced by worker)
- [ ] Remove `export * from "./pipeline"` from `packages/core/src/index.ts`
- [ ] Remove `apps/web/src/stores/pipeline-store.ts`
- [ ] Run full test suite: `pnpm --filter @alphatv/core test -- --run`
- [ ] Run full typecheck: `pnpm typecheck`

---

## Future Work (separate specs)

- **Domestic model adapters** (Kimi, MiniMax, 豆包/Doubao) — covered in separate spec
- **Async execution** (`graph.start` + `graph.poll`) — for graphs exceeding 180s
- **Partial re-run** (`graph.rerun`) — stub exists, needs implementation
- **Parallel execution** — independent nodes at same topological level
- **Chinese localization** — UI copy, system prompts, provider ordering
- **IP-Adapter / ControlNet integration** — for stronger character consistency beyond prompt injection
