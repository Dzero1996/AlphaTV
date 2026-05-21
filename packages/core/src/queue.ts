export interface ExecuteWorkflowJob {
  executionId: string;
  workflowId: string;
}

export const QUEUE_NAMES = {
  EXECUTE_WORKFLOW: "execute-workflow",
  PROCESS_NODE: "process-node",
  COMPOSE_VIDEO: "compose-video",
  EXECUTE_ORCH_GRAPH: "execute-orch-graph",
} as const;
