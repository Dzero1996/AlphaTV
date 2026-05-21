import { db } from "@alphatv/db";
import {
  OrchestrationEngine,
  WorldExecutor,
  CharacterExecutor,
  SceneExecutor,
  StyleExecutor,
  ScriptExecutor,
  StoryboardExecutor,
  ShotExecutor,
  AudioExecutor,
  ComposeExecutor,
  providerRegistry,
  type OrchestrationGraph,
  type NodeExecutionResult,
} from "@alphatv/core";

export interface ExecuteOrchGraphJobData {
  executionId: string;
  workflowId: string;
}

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

    const result = await engine.run(graph, {
      providers: providerRegistry,
      onProgress: () => {},
    }, {
      onNodeComplete: async (nodeId, r: NodeExecutionResult) => {
        await updateNodeResult(executionId, nodeId, r);
      },
    });

    const nodeResults = result.nodeResults;
    const allDone = Object.values(nodeResults).every(
      r => r.status === "completed" || r.status === "skipped"
    );
    const hasFailed = Object.values(nodeResults).some(
      r => r.status === "failed"
    );

    await db.execution.update({
      where: { id: executionId },
      data: {
        status: hasFailed ? "failed" : "completed",
        nodeResults: nodeResults as any,
        completedAt: new Date(),
      },
    });

    return { success: !hasFailed, executionId };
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

async function updateNodeResult(
  executionId: string,
  nodeId: string,
  result: NodeExecutionResult
) {
  const execution = await db.execution.findUnique({
    where: { id: executionId },
  });
  if (!execution) return;

  const nodeResults = (execution.nodeResults as Record<string, any>) ?? {};
  nodeResults[nodeId] = {
    nodeId,
    status: result.status,
    progress: result.status === "completed" || result.status === "failed" ? 100 : 0,
    ...(result.output ? { outputData: result.output } : {}),
    ...(result.error ? { error: result.error } : {}),
    ...(result.startedAt ? { startedAt: result.startedAt } : {}),
    ...(result.completedAt ? { completedAt: result.completedAt } : {}),
  };

  await db.execution.update({
    where: { id: executionId },
    data: { nodeResults },
  });
}
