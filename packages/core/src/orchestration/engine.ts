import type {
  OrchestrationGraph, OrchestrationNode, OrchestrationEdge,
  GraphValidationError, NodeExecutionResult, GraphExecutionResult,
} from "./types";
import { NODE_INPUT_RESOURCES, NODE_OUTPUT_RESOURCE } from "./types";
import type { NodeExecutor, ExecutionContext, PostExecutionHook, HookContext } from "./executors/types";
import { WorldExecutor } from "./executors/world.executor";
import { CharacterExecutor } from "./executors/character.executor";
import { SceneExecutor } from "./executors/scene.executor";
import { StyleExecutor } from "./executors/style.executor";
import { ScriptExecutor } from "./executors/script.executor";
import { StoryboardExecutor } from "./executors/storyboard.executor";
import { ShotExecutor } from "./executors/shot.executor";
import { AudioExecutor } from "./executors/audio.executor";
import { ComposeExecutor } from "./executors/compose.executor";

export interface ExecutionCallbacks {
  onNodeComplete?: (nodeId: string, result: NodeExecutionResult) => Promise<void>;
}

interface ValidationResult {
  valid: boolean;
  errors: GraphValidationError[];
}

export class OrchestrationEngine {
  private executors = new Map<string, NodeExecutor<any, any>>();

  static createWithDefaults(): OrchestrationEngine {
    const engine = new OrchestrationEngine();
    engine.registerExecutor(new WorldExecutor());
    engine.registerExecutor(new CharacterExecutor());
    engine.registerExecutor(new SceneExecutor());
    engine.registerExecutor(new StyleExecutor());
    engine.registerExecutor(new ScriptExecutor());
    engine.registerExecutor(new StoryboardExecutor());
    engine.registerExecutor(new ShotExecutor());
    engine.registerExecutor(new AudioExecutor());
    engine.registerExecutor(new ComposeExecutor());
    return engine;
  }

  registerExecutor<TConfig, TOutput>(executor: NodeExecutor<TConfig, TOutput>): void {
    this.executors.set(executor.nodeType, executor);
  }

  validate(graph: OrchestrationGraph): ValidationResult {
    const errors: GraphValidationError[] = [];

    if (graph.nodes.length === 0) {
      errors.push({ message: "Graph has no nodes", code: "DISCONNECTED_NODE" });
      return { valid: false, errors };
    }

    if (this.hasCycle(graph)) {
      errors.push({ message: "Graph contains a cycle", code: "CYCLE" });
    }

    for (const edge of graph.edges) {
      const sourceNode = graph.nodes.find(n => n.id === edge.source);
      const targetNode = graph.nodes.find(n => n.id === edge.target);

      if (!sourceNode || !targetNode) {
        errors.push({
          edgeId: edge.id,
          message: "Edge references nonexistent node",
          code: "RESOURCE_TYPE_MISMATCH",
        });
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

  /** @deprecated Use {@link getTopologicalLevels} for level-based parallel execution. */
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

  getTopologicalLevels(graph: OrchestrationGraph): OrchestrationNode[][] {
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

    const levels: OrchestrationNode[][] = [];
    let currentLevel: string[] = [];
    for (const [nodeId, degree] of inDegree) {
      if (degree === 0) currentLevel.push(nodeId);
    }

    const nodeMap = new Map(graph.nodes.map(n => [n.id, n]));
    const remaining = new Set(graph.nodes.map(n => n.id));

    while (currentLevel.length > 0) {
      const levelNodes = currentLevel.map(id => nodeMap.get(id)!);
      levels.push(levelNodes);
      for (const id of currentLevel) remaining.delete(id);

      const nextLevel: string[] = [];
      for (const nodeId of currentLevel) {
        for (const neighbor of adj.get(nodeId) ?? []) {
          const newDegree = (inDegree.get(neighbor) ?? 1) - 1;
          inDegree.set(neighbor, newDegree);
          if (newDegree === 0 && remaining.has(neighbor)) {
            nextLevel.push(neighbor);
          }
        }
      }
      currentLevel = nextLevel;
    }

    return levels;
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
        throw new Error(`Upstream node "${edge.source}" has not completed`);
      }
      resources[edge.resourceType] = upstreamResult.output;
    }

    return resources;
  }

  async run(
    graph: OrchestrationGraph,
    ctx: ExecutionContext,
    callbacks?: ExecutionCallbacks,
    hooks?: PostExecutionHook[],
  ): Promise<GraphExecutionResult> {
    const startedAt = new Date().toISOString();
    const levels = this.getTopologicalLevels(graph);
    const results = new Map<string, NodeExecutionResult>();
    const failedNodes = new Set<string>();

    for (const level of levels) {
      if (ctx.signal?.aborted) {
        for (const node of level) {
          if (!results.has(node.id)) {
            results.set(node.id, {
              nodeId: node.id, nodeType: node.type, status: "skipped", error: "Execution aborted",
            });
          }
        }
        continue;
      }

      const levelPromises = level.map(node =>
        this.executeNode(node, graph, results, failedNodes, ctx)
      );
      const levelResults = await Promise.all(levelPromises);

      for (const r of levelResults) {
        results.set(r.nodeId, r);
        if (r.status === "failed") {
          failedNodes.add(r.nodeId);
          this.markDownstreamSkipped(r.nodeId, graph, results);
        }
        await callbacks?.onNodeComplete?.(r.nodeId, r);
      }
    }

    const nodeResults: Record<string, NodeExecutionResult> = {};
    results.forEach((v, k) => { nodeResults[k] = v; });

    // Execute hooks sequentially after all nodes complete
    const hookErrors: { hookName: string; error: string }[] = [];
    if (hooks && hooks.length > 0) {
      const hookCtx: HookContext = {};
      this.validateHooks(hooks);
      await this.executeHooks(hooks, nodeResults, hookCtx, hookErrors);
    }

    const status = this.computeStatus(nodeResults);

    return { status, nodeResults, hookErrors, startedAt, completedAt: new Date().toISOString() };
  }

  private computeStatus(nodeResults: Record<string, NodeExecutionResult>): "completed" | "failed" {
    for (const r of Object.values(nodeResults)) {
      if (r.status === "failed") return "failed";
    }
    return "completed";
  }

  private validateHooks(hooks: PostExecutionHook[]): void {
    const hookNames = new Set(hooks.map(h => h.name));
    for (const hook of hooks) {
      if (hook.dependsOn) {
        for (const dep of hook.dependsOn) {
          if (!hookNames.has(dep)) {
            throw new Error(`Hook "${hook.name}" depends on unknown hook "${dep}"`);
          }
        }
      }
    }
  }

  private async executeHooks(
    hooks: PostExecutionHook[],
    nodeResults: Record<string, NodeExecutionResult>,
    ctx: HookContext,
    hookErrors: { hookName: string; error: string }[],
  ): Promise<void> {
    const failedHooks = new Set<string>();

    for (const hook of hooks) {
      if (hook.dependsOn) {
        const dependencyFailed = hook.dependsOn.some(dep => failedHooks.has(dep));
        if (dependencyFailed) {
          console.warn(`Hook "${hook.name}" skipped: dependency "${hook.dependsOn.find(d => failedHooks.has(d))}" failed`);
          failedHooks.add(hook.name);
          continue;
        }
      }

      console.log(`Executing hook: ${hook.name}`);
      try {
        await hook.execute(nodeResults, ctx);
        console.log(`Hook "${hook.name}" completed`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`Hook "${hook.name}" failed:`, message);
        hookErrors.push({ hookName: hook.name, error: message });
        failedHooks.add(hook.name);
      }
    }
  }

  private async executeNode(
    node: OrchestrationNode,
    graph: OrchestrationGraph,
    results: Map<string, NodeExecutionResult>,
    failedNodes: Set<string>,
    ctx: ExecutionContext
  ): Promise<NodeExecutionResult> {
    const incomingEdges = graph.edges.filter(e => e.target === node.id);
    for (const edge of incomingEdges) {
      if (failedNodes.has(edge.source)) {
        return {
          nodeId: node.id, nodeType: node.type, status: "skipped",
          error: `Upstream node "${edge.source}" failed`,
        };
      }
    }

    ctx.onProgress(node.id, 0);

    const executor = this.executors.get(node.type);
    if (!executor) {
      return {
        nodeId: node.id, nodeType: node.type, status: "failed",
        error: `No executor registered for node type "${node.type}"`,
      };
    }

    let resources: Record<string, unknown> = {};
    try {
      resources = this.resolveResources(node.id, graph.edges, results);
    } catch (err) {
      return {
        nodeId: node.id, nodeType: node.type, status: "failed",
        error: err instanceof Error ? err.message : String(err),
      };
    }

    const execResult = await executor.execute(node.config, resources, ctx);
    ctx.onProgress(node.id, 100);

    if (!execResult.ok) {
      return {
        nodeId: node.id, nodeType: node.type, status: "failed",
        error: execResult.error.message,
        completedAt: new Date().toISOString(),
      };
    }

    return {
      nodeId: node.id, nodeType: node.type, status: "completed",
      output: execResult.data,
      completedAt: new Date().toISOString(),
    };
  }

  private markDownstreamSkipped(
    failedNodeId: string,
    graph: OrchestrationGraph,
    results: Map<string, NodeExecutionResult>
  ): void {
    const downstream = new Set<string>();
    const nodeMap = new Map(graph.nodes.map(n => [n.id, n]));
    const queue = [failedNodeId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const edge of graph.edges) {
        if (edge.source === current && !downstream.has(edge.target)) {
          downstream.add(edge.target);
          queue.push(edge.target);
        }
      }
    }
    for (const nodeId of downstream) {
      if (!results.has(nodeId)) {
        const node = nodeMap.get(nodeId);
        results.set(nodeId, {
          nodeId, nodeType: node?.type ?? "compose", status: "skipped",
          error: `Upstream node "${failedNodeId}" failed`,
        });
      }
    }
  }
}
