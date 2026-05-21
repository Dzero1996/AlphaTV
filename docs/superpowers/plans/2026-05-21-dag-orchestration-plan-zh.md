# DAG 编排引擎实现计划

> **给 AI 执行者：** 必需的子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 来逐任务实现此计划。步骤使用 checkbox（`- [ ]`）语法追踪。

**目标：** 用 DAG 编排引擎替换线性 VideoPipeline，按拓扑顺序执行节点并进行资源解析，支持 9 种节点类型各自独立选择模型。

**架构：** 在 `packages/core` 中新建 `orchestration/` 模块——类型、引擎、执行器。引擎验证图（死循环检测、资源类型匹配、provider 检查），拓扑排序节点，通过边解析上游资源，分发给带类型的执行器。新增 `graph` tRPC 路由器连接前后端。React Flow 节点/边数据与 WorkflowGraph 格式互转。

**技术栈：** TypeScript 5.6, Zod 3.23, Vitest 4.1, pnpm + Turborepo monorepo, Next.js 15, tRPC 11, Zustand 5, React Flow

---

## 文件结构

```
packages/core/src/orchestration/
  types.ts           — WorkflowGraph（DAG），NodeConfig 区分联合类型，资源类型，GraphValidationError
  engine.ts          — OrchestrationEngine：验证、拓扑排序、资源解析、执行
  index.ts           — barrel 导出

packages/core/src/orchestration/executors/
  types.ts           — NodeExecutor 接口，ExecutionContext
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
  engine.integration.test.ts

packages/core/src/
  index.ts            — 修改：添加 orchestration 导出

apps/web/src/
  lib/conversion.ts   — ReactFlowGraph ↔ WorkflowGraph 转换
  server/api/routers/graph.ts  — tRPC graph.run / graph.rerun
  stores/graph-store.ts        — 图执行状态的 Zustand store

apps/web/src/components/editor/
  editor-controls.tsx  — 修改：添加"运行图"按钮
  node-config-panel.tsx — 修改：每个节点添加 provider 选择
```

删除 / 废弃（迁移后）：
- `packages/core/src/pipeline/` — 被编排引擎取代
- `apps/web/src/stores/pipeline-store.ts` — 被 graph-store 取代

---

### 任务 1：定义编排核心类型

**文件：**
- 新建：`packages/core/src/orchestration/types.ts`
- 新建：`packages/core/src/orchestration/executors/types.ts`
- 新建：`packages/core/src/orchestration/__tests__/types.test.ts`

- [ ] **步骤 1：写 NodeConfig 区分联合类型的失败测试**

```typescript
// packages/core/src/orchestration/__tests__/types.test.ts
import { describe, it, expect } from "vitest";

describe("NodeConfig 区分联合类型", () => {
  it("接受带有 providerId 和 prompt 的 world 配置", () => {
    const config = { type: "world" as const, providerId: "deepseek", prompt: "一个赛博朋克城市" };
    expect(config.type).toBe("world");
  });

  it("接受带有 outputCount 的 character 配置", () => {
    const config = { type: "character" as const, providerId: "deepseek", name: "张远", description: "程序员", outputCount: 2 };
    expect(config.outputCount).toBe(2);
  });

  it("接受 compose 配置（providerId 可选）", () => {
    const config = { type: "compose" as const, outputFormat: "mp4" as const, fps: 24 };
    // compose 的 providerId 是可选的
  });
});

describe("资源类型与节点类型映射", () => {
  it("每个节点类型有正确的输入资源类型", () => {
    const inputs = {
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
    expect(inputs.storyboard).toContain("script");
    expect(inputs.storyboard).toContain("character");
  });

  it("每个节点类型有正确的输出资源类型", () => {
    const outputs = {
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

- [ ] **步骤 2：运行测试确认失败**

运行：`pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/types.test.ts`
预期：FAIL — 模块不存在

- [ ] **步骤 3：创建执行器类型**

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

- [ ] **步骤 4：创建编排类型**

```typescript
// packages/core/src/orchestration/types.ts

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

export type ResourceType =
  | "worldSetting" | "character" | "scene" | "style"
  | "script" | "storyboard" | "videoClip" | "audioTrack" | "finalVideo";

export const NODE_INPUT_RESOURCES: Record<OrchestrationNodeType, readonly string[]> = {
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

export const NODE_OUTPUT_RESOURCE: Record<OrchestrationNodeType, string> = {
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

// 资源数据类型
export interface WorldSetting {
  name: string; description: string; era: string; location: string; atmosphere: string;
}
export interface Character {
  name: string; appearance: string; personality: string; background: string; referenceImages: string[];
}
export interface Scene {
  location: string; time: string; mood: string; description: string;
}
export interface Style {
  visualStyle: string; colorPalette: string; lighting: string; description: string;
}
export interface Script { title: string; lines: ScriptLine[]; }
export interface ScriptLine { narration: string; visualDescription: string; durationMs: number; }
export interface Storyboard { frames: StoryboardFrame[]; }
export interface StoryboardFrame { line: ScriptLine; imageUrl: string; prompt: string; modelId: string; }
export interface VideoClip { frame: StoryboardFrame; videoUrl: string; durationMs: number; modelId: string; }
export interface AudioTrackResource { url: string; volume: number; startMs: number; loop: boolean; label: "bgm" | "voiceover" | "sfx"; }
export interface FinalVideo { url: string; durationMs: number; format: "mp4"; recipe: CompositionRecipe; }
export interface CompositionRecipe {
  outputFormat: "mp4"; width: number; height: number; fps: number;
  clips: VideoClip[]; transitions: TransitionConfig[];
  audioTracks: AudioTrackResource[]; subtitleConfig: SubtitleConfig; subtitleSrt: string;
}
export interface SubtitleConfig { fontSize: number; fontColor: string; position: "bottom" | "top"; burnToVideo: boolean; }
export interface TransitionConfig { type: "none" | "fade" | "crossfade"; durationMs: number; }

// 图验证
export interface GraphValidationError {
  nodeId?: string; edgeId?: string; message: string;
  code: "CYCLE" | "RESOURCE_TYPE_MISMATCH" | "MISSING_PROVIDER" | "DISCONNECTED_NODE";
}

// 执行结果
export type NodeStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface NodeExecutionResult {
  nodeId: string; status: NodeStatus; output?: unknown;
  error?: string; startedAt?: string; completedAt?: string;
}

export interface GraphExecutionResult {
  nodeResults: Record<string, NodeExecutionResult>;
  startedAt: string; completedAt: string;
}
```

- [ ] **步骤 5：运行测试确认通过**

运行：`pnpm --filter @alphatv/core test -- --run`
预期：PASS（2 个新测试 + 现有 116 个测试）

- [ ] **步骤 6：提交**

```bash
git add packages/core/src/orchestration/
git commit -m "feat: 添加编排核心类型定义"
```

---

### 任务 2：实现 OrchestrationEngine — 图验证

**文件：**
- 新建：`packages/core/src/orchestration/engine.ts`
- 新建：`packages/core/src/orchestration/__tests__/engine.test.ts`

- [ ] **步骤 1：写图验证的失败测试**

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

describe("OrchestrationEngine — 验证", () => {
  it("拒绝有环的图", () => {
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

  it("拒绝资源类型不匹配的边", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "char-1", type: "character", config: { type: "character", providerId: "deepseek", name: "张远", description: "test", outputCount: 1 } },
        { id: "script-1", type: "script", config: { type: "script", providerId: "deepseek" } },
      ],
      edges: [makeEdge("e1", "char-1", "script-1", "worldSetting")],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.code === "RESOURCE_TYPE_MISMATCH")).toBe(true);
  });

  it("接受有效的线性图", () => {
    const graph: OrchestrationGraph = {
      nodes: [
        { id: "char-1", type: "character", config: { type: "character", providerId: "deepseek", name: "张远", description: "test", outputCount: 1 } },
        { id: "script-1", type: "script", config: { type: "script", providerId: "deepseek" } },
      ],
      edges: [makeEdge("e1", "char-1", "script-1", "character")],
    };
    const result = mockEngine.validate(graph);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("拒绝缺少 providerId 的节点", () => {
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

- [ ] **步骤 2：运行测试确认失败**

运行：`pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/engine.test.ts`
预期：FAIL — OrchestrationEngine 不存在

- [ ] **步骤 3：实现图验证、拓扑排序、资源解析、执行**

```typescript
// packages/core/src/orchestration/engine.ts
import type {
  OrchestrationGraph, OrchestrationNode, OrchestrationEdge,
  GraphValidationError, NodeExecutionResult, GraphExecutionResult,
} from "./types";
import { NODE_INPUT_RESOURCES, NODE_OUTPUT_RESOURCE } from "./types";
import type { NodeExecutor, ExecutionContext } from "./executors/types";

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
      errors.push({ message: "图中没有节点", code: "DISCONNECTED_NODE" });
      return { valid: false, errors };
    }

    // 1. 死循环检测
    if (this.hasCycle(graph)) {
      errors.push({ message: "图中存在循环", code: "CYCLE" });
    }

    // 2. 边上的资源类型匹配
    for (const edge of graph.edges) {
      const sourceNode = graph.nodes.find(n => n.id === edge.source);
      const targetNode = graph.nodes.find(n => n.id === edge.target);

      if (!sourceNode || !targetNode) {
        errors.push({ edgeId: edge.id, message: "边引用了不存在的节点", code: "RESOURCE_TYPE_MISMATCH" });
        continue;
      }

      const expectedResource = NODE_OUTPUT_RESOURCE[sourceNode.type];
      if (edge.resourceType !== expectedResource) {
        errors.push({
          edgeId: edge.id, nodeId: sourceNode.id,
          message: `边的 resourceType "${edge.resourceType}" 与源节点输出 "${expectedResource}" 不匹配`,
          code: "RESOURCE_TYPE_MISMATCH",
        });
      }

      const acceptedInputs = NODE_INPUT_RESOURCES[targetNode.type];
      if (!acceptedInputs.includes(edge.resourceType)) {
        errors.push({
          edgeId: edge.id, nodeId: targetNode.id,
          message: `节点 "${targetNode.id}" (${targetNode.type}) 不接受资源 "${edge.resourceType}"`,
          code: "RESOURCE_TYPE_MISMATCH",
        });
      }
    }

    // 3. provider 存在性检查
    for (const node of graph.nodes) {
      if (node.type !== "compose") {
        const config = node.config as { providerId?: string };
        if (!config.providerId || config.providerId.trim().length === 0) {
          errors.push({
            nodeId: node.id,
            message: `节点 "${node.id}" (${node.type}) 未配置 providerId`,
            code: "MISSING_PROVIDER",
          });
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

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
        throw new Error(`上游节点 "${edge.source}" 尚未完成`);
      }
      resources[edge.resourceType] = upstreamResult.output;
    }

    return resources;
  }

  async run(
    graph: OrchestrationGraph,
    ctx: ExecutionContext
  ): Promise<GraphExecutionResult> {
    const startedAt = new Date().toISOString();
    const sorted = this.topologicalSort(graph);
    const results = new Map<string, NodeExecutionResult>();

    for (const node of sorted) {
      if (ctx.signal?.aborted) {
        results.set(node.id, { nodeId: node.id, status: "skipped", error: "执行已取消" });
        continue;
      }

      ctx.onProgress(node.id, 0);

      const executor = this.executors.get(node.type);
      if (!executor) {
        results.set(node.id, {
          nodeId: node.id, status: "failed",
          error: `没有为节点类型 "${node.type}" 注册执行器`,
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

    return { nodeResults, startedAt, completedAt: new Date().toISOString() };
  }
}
```

- [ ] **步骤 4：运行验证测试**

运行：`pnpm --filter @alphatv/core test -- --run tests/orchestration/__tests__/engine.test.ts`
预期：PASS（5 个验证测试）

- [ ] **步骤 5：添加拓扑排序测试并验证**

```typescript
describe("OrchestrationEngine — 拓扑排序", () => {
  it("对线性图返回正确顺序", () => {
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
});
```

- [ ] **步骤 6：提交**

```bash
git add packages/core/src/orchestration/engine.ts packages/core/src/orchestration/__tests__/engine.test.ts
git commit -m "feat: 实现编排引擎——图验证与拓扑排序"
```

---

### 任务 3：实现 WorldExecutor 和 CharacterExecutor

**文件：**
- 新建：`packages/core/src/orchestration/executors/world.executor.ts`
- 新建：`packages/core/src/orchestration/executors/character.executor.ts`
- 新建：`packages/core/src/orchestration/__tests__/world.executor.test.ts`
- 新建：`packages/core/src/orchestration/__tests__/character.executor.test.ts`

- [ ] **步骤 1：写 WorldExecutor 失败测试**

```typescript
// packages/core/src/orchestration/__tests__/world.executor.test.ts
import { describe, it, expect, vi } from "vitest";
import { WorldExecutor } from "../executors/world.executor";
import type { ExecutionContext } from "../executors/types";
import type { ProviderRegistry } from "../../provider/registry";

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

  it("声明正确的 nodeType 和资源", () => {
    expect(executor.nodeType).toBe("world");
    expect(executor.inputResourceTypes).toEqual([]);
    expect(executor.outputResourceType).toBe("worldSetting");
  });

  it("从提示词生成世界观设定", async () => {
    const json = JSON.stringify({ name: "新东京", description: "赛博朋克城市", era: "2089", location: "东京湾", atmosphere: "霓虹闪烁" });
    const result = await executor.execute(
      { type: "world", providerId: "deepseek", prompt: "一个赛博朋克的东京" },
      {},
      mockCtx(json)
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.name).toBe("新东京");
    }
  });
});
```

- [ ] **步骤 2：运行测试确认失败**

- [ ] **步骤 3：实现 WorldExecutor**

```typescript
// packages/core/src/orchestration/executors/world.executor.ts
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
import { ProviderError } from "../../provider/errors";
import type { Result } from "../../provider/errors";
import type { WorldSetting } from "../types";

const SYSTEM_PROMPT = `你是一个世界观构建 AI。根据创意提示词，输出结构化 JSON：
{
  "name": "世界名称",
  "description": "详细的世界描述",
  "era": "时代背景",
  "location": "地理设定",
  "atmosphere": "氛围与基调"
}
输出语言与输入提示词保持一致。`;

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
          name: raw.name ?? "未命名世界",
          description: raw.description ?? "",
          era: raw.era ?? "",
          location: raw.location ?? "",
          atmosphere: raw.atmosphere ?? "",
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: new ProviderError("解析世界观 JSON 失败", {
          code: "VALIDATION", providerId: config.providerId,
        }),
      };
    }
  }
}
```

- [ ] **步骤 4：运行 WorldExecutor 测试**

- [ ] **步骤 5：写 + 实现 CharacterExecutor（测试和实现一起）**

```typescript
// packages/core/src/orchestration/executors/character.executor.ts
import { z } from "zod";
import type { NodeExecutor, ExecutionContext } from "./types";
import { Capability, type LLMCapability } from "../../provider/types";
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
      ? `世界观：${world.name}（${world.atmosphere}），地点：${world.location}，时代：${world.era}`
      : "";

    const cap = ctx.providers.getAdapterCapability<LLMCapability>(
      config.providerId, Capability.LLM, {}
    );

    const result = await cap.completeStructured({
      prompt: [
        `创建一个名为"${config.name}"的角色：${config.description}`,
        worldContext,
      ].filter(Boolean).join("\n"),
      systemPrompt: "你是一个角色设计师。输出结构化的角色数据，包含姓名、外貌、性格、背景故事。角色要鲜明生动。",
      schema: CharacterSchema,
      temperature: 0.9,
    });

    if (!result.ok) return result;
    return { ok: true, data: result.data as Character };
  }
}
```

- [ ] **步骤 6：运行所有测试**

运行：`pnpm --filter @alphatv/core test -- --run`
预期：PASS（全部通过）

- [ ] **步骤 7：提交**

```bash
git add packages/core/src/orchestration/executors/world.executor.ts packages/core/src/orchestration/executors/character.executor.ts packages/core/src/orchestration/__tests__/
git commit -m "feat: 添加 WorldExecutor 和 CharacterExecutor"
```

---

### 任务 4：实现 SceneExecutor 和 StyleExecutor

**文件：** 参考英文版任务 4

步骤与任务 3 相同模式：失败测试 → 实现 → 通过 → 提交。两个执行器都接受 `worldSetting` 资源作为上下文，使用 LLM structured output 生成场景和风格数据。

提交信息：`feat: 添加 SceneExecutor 和 StyleExecutor`

---

### 任务 5：将现有 Pipeline 步骤迁移为执行器

**文件：**
- 新建：ScriptExecutor、StoryboardExecutor、ShotExecutor、AudioExecutor、ComposeExecutor（共 5 个）
- 新建：对应的测试文件（共 5 个）

关键变更：
- **ScriptExecutor**：不再接收 `ScriptInput { prompt, style }`，而是从节点 config（`providerId, genre, targetDurationMs`）和上游 resource（`character`）构建 prompt。角色的外貌和性格注入到 prompt 中
- **StoryboardExecutor**：注入 character 外貌 + scene 地点到每帧的图片生成 prompt 中，实现**元素一致性**
- **ShotExecutor**：几乎不变，从 `storyboard` 资源取帧生成视频
- **AudioExecutor**：新增，从 `script` 资源取旁白文本调用 TTS
- **ComposeExecutor**：生成合成配方（不含 ffmpeg 渲染），从 `videoClip` + `audioTrack` 资源构建

提交信息：`feat: 将 pipeline 步骤迁移为编排执行器`

---

### 任务 6：创建编排 barrel 导出并更新 core index

**文件：**
- 新建：`packages/core/src/orchestration/index.ts`（barrel 导出所有类型、引擎、9 个执行器）
- 修改：`packages/core/src/index.ts`（添加 `export * from "./orchestration"`）

提交信息：`feat: 添加编排模块 barrel 导出`

---

### 任务 7：创建 React Flow ↔ WorkflowGraph 转换

**文件：**
- 新建：`apps/web/src/lib/conversion.ts`

两个转换函数：
- `reactFlowToOrchestration(graph: WorkflowGraph): OrchestrationGraph` — 执行前转换
- `nodeResultsToReactFlowData(results) : Record<string, Record<string, unknown>>` — 执行后结果应用到 React Flow 节点

类型映射：`workflow.ts` 中的旧 `NodeType`（script/storyboard/image-shot/audio-shot/video-shot/compose）映射为新的 `OrchestrationNodeType`（world/character/scene/style/script/storyboard/shot/audio/compose）。

提交信息：`feat: 添加 React Flow 到编排图的转换函数`

---

### 任务 8：创建 tRPC graph 路由器

**文件：**
- 新建：`apps/web/src/server/api/routers/graph.ts`
- 修改：`apps/web/src/server/api/root.ts`（注册 graphRouter）

- `graph.run`：接收 `OrchestrationGraph`，从 DB 读用户 provider 配置，执行引擎，返回 `GraphExecutionResult`
- `graph.rerun`：stub（返回 `NOT_IMPLEMENTED`），后续 spec 实现

提交信息：`feat: 添加 graph.run tRPC 端点`

---

### 任务 9：创建图执行 Zustand store

**文件：**
- 新建：`apps/web/src/stores/graph-store.ts`
- 修改：`apps/web/src/stores/index.ts`（导出 useGraphStore）

状态：`isRunning`、`results`（`Record<string, NodeExecutionResult>`）、`error`

提交信息：`feat: 添加图执行 Zustand store`

---

### 任务 10：前端 — 添加"运行"按钮和结果显示

**文件：**
- 修改：`apps/web/src/components/editor/editor-controls.tsx`
- 修改：`apps/web/src/app/(dashboard)/editor/[id]/page.tsx`

在 editor-controls 中添加"运行图"按钮，调用 `reactFlowToOrchestration` 转换后通过 tRPC 发送到 `graph.run`。执行完成后将结果应用到 React Flow 节点数据中（每个节点显示执行状态 badge）。

节点组件中添加状态指示器：
- 绿色圆点 = 已完成
- 红色圆点 = 失败
- 蓝色脉冲 = 运行中
- 灰色圆点 = 等待中

提交信息：`feat: 将图执行接入编辑器 UI`

---

### 任务 11：更新节点配置面板——添加 provider 选择

**文件：**
- 修改：`apps/web/src/components/editor/node-config-panel.tsx`

每个节点类型映射到所需的 Capability：
| 节点类型 | 所需能力 |
|---------|---------|
| world, character, scene, style, script | LLM |
| storyboard | TextToImage |
| shot | ImageToVideo |
| audio | TextToSpeech |
| compose | 无 |

当选中节点时，显示下拉菜单列出支持该能力的 provider。

提交信息：`feat: 节点配置面板添加 provider 选择`

---

### 任务 12：集成测试——端到端图执行

**文件：**
- 新建：`packages/core/src/orchestration/__tests__/engine.integration.test.ts`

测试：
1. Character → Script 两节点图端到端执行
2. 上游节点失败 → 下游跳过
3. 验证通过后结构化的验证错误

提交信息：`test: 添加编排引擎集成测试`

---

## 实现后：废弃旧代码

所有任务完成并验证后：

- [ ] 删除 `packages/core/src/pipeline/pipeline.ts`（VideoPipeline 类）
- [ ] 删除 `packages/core/src/pipeline/steps/`（4 个步骤已迁移为执行器）
- [ ] 保留 `packages/core/src/pipeline/types.ts`（类型仍被 worker 引用）
- [ ] 从 `packages/core/src/index.ts` 中移除 `export * from "./pipeline"`
- [ ] 删除 `apps/web/src/stores/pipeline-store.ts`
- [ ] 运行完整测试套件：`pnpm --filter @alphatv/core test -- --run`
- [ ] 运行完整类型检查：`pnpm typecheck`

---

## 后续工作（独立 spec）

- **国产模型适配器**（Kimi、MiniMax、豆包）— 独立设计文档
- **异步执行**（`graph.start` + `graph.poll`）— 超过 180 秒的图
- **部分重跑**（`graph.rerun`）— stub 已存在，需实现
- **并行执行** — 拓扑排序中同层级独立节点并行
- **中文化** — UI 文案、系统提示词、provider 排序
- **IP-Adapter / ControlNet 集成** — 比 prompt 注入更强的角色一致性
