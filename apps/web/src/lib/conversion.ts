import type {
  WorkflowNode,
  WorkflowEdge,
  WorkflowGraph,
  OrchestrationNode,
  OrchestrationEdge,
  OrchestrationGraph,
  NodeConfig,
  OrchestrationNodeType,
  ResourceType,
  NODE_OUTPUT_RESOURCE,
} from "@alphatv/core";
import { NODE_INPUT_RESOURCES, NODE_OUTPUT_RESOURCE as OUTPUT } from "@alphatv/core";

// React Flow → Orchestration Graph (for execution)
export function reactFlowToOrchestration(graph: WorkflowGraph): OrchestrationGraph {
  const nodes: OrchestrationNode[] = graph.nodes.map((rfNode) => {
    const type = mapNodeType(rfNode.type as string);
    const config = buildNodeConfig(
      type,
      rfNode.data.config as Record<string, unknown>,
      rfNode.data.providerId,
    );
    return { id: rfNode.id, type, config };
  });

  const edges: OrchestrationEdge[] = graph.edges.map((rfEdge) => {
    const sourceNode = nodes.find((n) => n.id === rfEdge.source);
    const resourceType = sourceNode
      ? (OUTPUT[sourceNode.type] as ResourceType)
      : ("script" as ResourceType);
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
  nodeResults: Record<
    string,
    { status: string; output?: unknown; error?: string }
  >,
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
  if (rfType in mapping) {
    return mapping[rfType]!;
  }
  return rfType as OrchestrationNodeType;
}

function buildNodeConfig(
  type: OrchestrationNodeType,
  dataConfig: Record<string, unknown>,
  providerId?: string,
): NodeConfig {
  const pid = ((providerId ?? dataConfig.providerId ?? "") as string);
  switch (type) {
    case "world":
      return {
        type: "world",
        providerId: pid,
        prompt: (dataConfig.prompt as string) ?? "",
      };
    case "character":
      return {
        type: "character",
        providerId: pid,
        name: (dataConfig.name as string) ?? "",
        description: (dataConfig.description as string) ?? "",
        outputCount: (dataConfig.outputCount as number) ?? 1,
      };
    case "scene":
      return {
        type: "scene",
        providerId: pid,
        location: (dataConfig.location as string) ?? "",
        mood: (dataConfig.mood as string) ?? "",
      };
    case "style":
      return {
        type: "style",
        providerId: pid,
        stylePrompt: (dataConfig.stylePrompt as string) ?? "",
      };
    case "script":
      return {
        type: "script",
        providerId: pid,
        genre: dataConfig.genre as string | undefined,
        targetDurationMs: dataConfig.targetDurationMs as number | undefined,
      };
    case "storyboard":
      return {
        type: "storyboard",
        providerId: pid,
        width: dataConfig.width as number | undefined,
        height: dataConfig.height as number | undefined,
        shotsPerMinute: dataConfig.shotsPerMinute as number | undefined,
      };
    case "shot":
      return {
        type: "shot",
        providerId: pid,
        width: dataConfig.width as number | undefined,
        height: dataConfig.height as number | undefined,
        duration: dataConfig.duration as number | undefined,
        fps: dataConfig.fps as number | undefined,
      };
    case "audio":
      return {
        type: "audio",
        providerId: pid,
        voice: dataConfig.voice as string | undefined,
        speed: dataConfig.speed as number | undefined,
      };
    case "compose":
      return {
        type: "compose",
        providerId: pid || undefined,
        outputFormat: (dataConfig.outputFormat as "mp4") ?? "mp4",
        fps: dataConfig.fps as number | undefined,
        burnSubtitles: dataConfig.burnSubtitles as boolean | undefined,
      };
  }
}
