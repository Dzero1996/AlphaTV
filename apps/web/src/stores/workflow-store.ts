import { create } from "zustand";
import type { ExecutionProgress, NodeResult } from "@alphatv/core";

interface WorkflowState {
  workflowId: string | null;
  workflowName: string;
  execution: ExecutionProgress | null;
  isRunning: boolean;
  isDirty: boolean;

  setWorkflowId: (id: string) => void;
  setWorkflowName: (name: string) => void;
  setExecution: (execution: ExecutionProgress | null) => void;
  updateNodeResult: (nodeId: string, result: Partial<NodeResult>) => void;
  setIsRunning: (running: boolean) => void;
  setIsDirty: (dirty: boolean) => void;
  reset: () => void;
}

export const useWorkflowStore = create<WorkflowState>((set) => ({
  workflowId: null,
  workflowName: "Untitled Workflow",
  execution: null,
  isRunning: false,
  isDirty: false,

  setWorkflowId: (id) => set({ workflowId: id }),
  setWorkflowName: (name) => set({ workflowName: name }),
  setExecution: (execution) => set({ execution }),
  updateNodeResult: (nodeId, result) =>
    set((s) => {
      if (!s.execution) return { execution: null };
      const existing = s.execution.nodeResults[nodeId] ?? {
        nodeId,
        status: "pending" as const,
        progress: 0,
      };
      return {
        execution: {
          ...s.execution,
          nodeResults: {
            ...s.execution.nodeResults,
            [nodeId]: { ...existing, ...result } as NodeResult,
          },
        },
      };
    }),
  setIsRunning: (running) => set({ isRunning: running }),
  setIsDirty: (dirty) => set({ isDirty: dirty }),
  reset: () =>
    set({
      workflowId: null,
      workflowName: "Untitled Workflow",
      execution: null,
      isRunning: false,
      isDirty: false,
    }),
}));
