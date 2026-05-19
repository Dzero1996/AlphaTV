export interface ExecuteWorkflowJob {
  executionId: string;
  workflowId: string;
}

export const QUEUE_NAMES = {
  EXECUTE_WORKFLOW: "execute-workflow",
  PROCESS_NODE: "process-node",
  COMPOSE_VIDEO: "compose-video",
} as const;
