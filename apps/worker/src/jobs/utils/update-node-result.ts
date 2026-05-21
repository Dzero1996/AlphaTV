import { db } from "@alphatv/db";
import type { NodeExecutionResult } from "@alphatv/core";

export async function updateNodeResult(
  executionId: string,
  nodeId: string,
  result: Partial<NodeExecutionResult> & { progress?: number; outputUrls?: string[] },
): Promise<Record<string, unknown>> {
  const execution = await db.execution.findUnique({
    where: { id: executionId },
  });
  if (!execution) return {};

  const nodeResults = (execution.nodeResults as Record<string, any>) ?? {};
  nodeResults[nodeId] = {
    nodeId,
    status: result.status ?? "pending",
    nodeType: result.nodeType,
    ...(result.output != null ? { outputData: result.output } : {}),
    ...(result.error ? { error: result.error } : {}),
    ...(result.startedAt ? { startedAt: result.startedAt } : {}),
    ...(result.completedAt ? { completedAt: result.completedAt } : {}),
    ...(result.progress != null ? { progress: result.progress } : {}),
    ...(result.outputUrls ? { outputUrls: result.outputUrls } : {}),
  };

  await db.execution.update({
    where: { id: executionId },
    data: { nodeResults },
  });

  return nodeResults;
}
