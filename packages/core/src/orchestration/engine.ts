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
        errors.push({
          edgeId: edge.id,
          message: `Edge references nonexistent node`,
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
        throw new Error(`Upstream node "${edge.source}" has not completed`);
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
        results.set(node.id, {
          nodeId: node.id, status: "skipped", error: "Execution aborted",
        });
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

    return { nodeResults, startedAt, completedAt: new Date().toISOString() };
  }
}
