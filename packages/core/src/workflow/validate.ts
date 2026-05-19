import { WorkflowGraph, WorkflowNode, NodeType } from "../types";

interface ValidationError {
  nodeId?: string;
  message: string;
}

interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

// Required input handles per node type
const REQUIRED_INPUTS: Partial<Record<NodeType, string[]>> = {
  [NodeType.Storyboard]: ["script"],
  [NodeType.ImageShot]: ["description"],
  [NodeType.AudioShot]: ["text"],
  [NodeType.VideoShot]: ["description"],
  [NodeType.Compose]: ["clips"],
};

export function validateWorkflow(graph: WorkflowGraph): ValidationResult {
  const errors: ValidationError[] = [];

  // Check for empty graph
  if (graph.nodes.length === 0) {
    errors.push({ message: "Workflow has no nodes" });
    return { valid: false, errors };
  }

  // Check for cycles
  if (hasCycle(graph)) {
    errors.push({ message: "Workflow contains a cycle" });
  }

  // Check each node
  for (const node of graph.nodes) {
    const requiredInputs = REQUIRED_INPUTS[node.type] ?? [];
    if (requiredInputs.length > 0) {
      const incomingEdges = graph.edges.filter((e) => e.target === node.id);
      const connectedSources = incomingEdges.map((e) => e.source);

      // Find source nodes that provide the required input
      const sourceNodes = graph.nodes.filter((n) =>
        connectedSources.includes(n.id)
      );

      if (sourceNodes.length === 0 && incomingEdges.length === 0) {
        // No connections at all, but check if node has default config
        const hasConfigValues =
          node.data.config &&
          Object.keys(node.data.config).length > 0;
        if (!hasConfigValues) {
          errors.push({
            nodeId: node.id,
            message: `Node "${node.data.label}" (${node.type}) has no input connections or config`,
          });
        }
      }
    }

    // Check provider config for generation nodes
    if (
      node.type !== NodeType.Compose &&
      node.type !== NodeType.Script
    ) {
      if (!node.data.providerId && !node.data.providerConfigId) {
        errors.push({
          nodeId: node.id,
          message: `Node "${node.data.label}" (${node.type}) has no provider configured`,
        });
      }
    }
  }

  // Check for disconnected nodes (no incoming and no outgoing edges)
  const connectedNodes = new Set<string>();
  for (const edge of graph.edges) {
    connectedNodes.add(edge.source);
    connectedNodes.add(edge.target);
  }
  const isolatedNodes = graph.nodes.filter(
    (n) => !connectedNodes.has(n.id)
  );
  if (isolatedNodes.length > 0) {
    for (const node of isolatedNodes) {
      errors.push({
        nodeId: node.id,
        message: `Node "${node.data.label}" is not connected to the workflow`,
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

function hasCycle(graph: WorkflowGraph): boolean {
  const adj = new Map<string, string[]>();
  for (const node of graph.nodes) {
    adj.set(node.id, []);
  }
  for (const edge of graph.edges) {
    adj.get(edge.source)?.push(edge.target);
  }

  const visited = new Set<string>();
  const recStack = new Set<string>();

  function dfs(nodeId: string): boolean {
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
  }

  for (const node of graph.nodes) {
    if (!visited.has(node.id)) {
      if (dfs(node.id)) return true;
    }
  }
  return false;
}

export function getTopologicalOrder(graph: WorkflowGraph): WorkflowNode[] {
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

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return order.map((id) => nodeMap.get(id)!);
}

export function getNodeInputs(
  nodeId: string,
  graph: WorkflowGraph,
  nodeResults?: Record<string, { outputData?: unknown }>
): Record<string, unknown> {
  const incomingEdges = graph.edges.filter((e) => e.target === nodeId);
  const inputs: Record<string, unknown> = {};

  for (const edge of incomingEdges) {
    const sourceNode = graph.nodes.find((n) => n.id === edge.source);
    if (!sourceNode) continue;

    // Prefer execution results over node config
    const result = nodeResults?.[edge.source];
    if (result?.outputData) {
      inputs[sourceNode.type] = result.outputData;
    } else {
      inputs[sourceNode.type] = sourceNode.data.config;
    }
  }

  return inputs;
}
