import { db } from "@alphatv/db";
import {
  OrchestrationEngine,
  providerRegistry,
  type OrchestrationGraph,
  type NodeExecutionResult,
} from "@alphatv/core";
import { updateNodeResult } from "./utils/update-node-result";
import { createFfmpegHook } from "./hooks/ffmpeg-compose.hook";
import path from "path";

export interface ExecuteOrchGraphJobData {
  executionId: string;
  workflowId: string;
}

const engine = OrchestrationEngine.createWithDefaults();

const STORAGE_DIR =
  process.env.STORAGE_DIR ?? path.join(process.cwd(), "..", "..", "storage");

export async function executeOrchGraphJob(
  jobData: ExecuteOrchGraphJobData | undefined
) {
  if (!jobData) return { success: false, error: "No job data" };
  const { executionId, workflowId } = jobData;

  console.log(`Executing orch graph for workflow ${workflowId}, execution ${executionId}`);

  try {
    const workflow = await db.workflow.findUnique({
      where: { id: workflowId },
    });
    if (!workflow) throw new Error(`Workflow ${workflowId} not found`);

    const graph = workflow.graphData as unknown as OrchestrationGraph;

    const validation = engine.validate(graph);
    if (!validation.valid) {
      await db.execution.update({
        where: { id: executionId },
        data: {
          status: "failed",
          nodeResults: { error: JSON.stringify(validation.errors) } as any,
          completedAt: new Date(),
        },
      });
      return { success: false, error: `Validation failed: ${JSON.stringify(validation.errors)}` };
    }

    // Pre-fill nodeResults with pending status
    const nodeResultsInit: Record<string, any> = {};
    for (const node of graph.nodes) {
      nodeResultsInit[node.id] = { nodeId: node.id, status: "pending", progress: 0 };
    }
    await db.execution.update({
      where: { id: executionId },
      data: { status: "running", nodeResults: nodeResultsInit as any },
    });

    const hooks = [createFfmpegHook(STORAGE_DIR, executionId)];

    const result = await engine.run(graph, {
      providers: providerRegistry,
      onProgress: () => {},
    }, {
      onNodeComplete: async (nodeId, r: NodeExecutionResult) => {
        await updateNodeResult(executionId, nodeId, r);
      },
    }, hooks);

    const nodeResults = result.nodeResults;

    await db.execution.update({
      where: { id: executionId },
      data: {
        status: result.status,
        nodeResults: nodeResults as any,
        completedAt: new Date(),
      },
    });

    return { success: result.status === "completed", executionId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Execute-orch-graph failed for ${executionId}:`, message);

    await db.execution.update({
      where: { id: executionId },
      data: { status: "failed", error: message, completedAt: new Date() },
    }).catch(() => {});

    return { success: false, error: message };
  }
}

