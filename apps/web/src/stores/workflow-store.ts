import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";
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

export const useWorkflowStore = create<WorkflowState>()(
  devtools(
    persist(
      (set) => ({
        workflowId: null,
        workflowName: "Untitled Workflow",
        execution: null,
        isRunning: false,
        isDirty: false,

        setWorkflowId: (id) => set({ workflowId: id }, false, "setWorkflowId"),
        setWorkflowName: (name) => set({ workflowName: name }, false, "setWorkflowName"),
        setExecution: (execution) => set({ execution }, false, "setExecution"),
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
          }, false, "updateNodeResult"),
        setIsRunning: (running) => set({ isRunning: running }, false, "setIsRunning"),
        setIsDirty: (dirty) => set({ isDirty: dirty }, false, "setIsDirty"),
        reset: () =>
          set({
            workflowId: null,
            workflowName: "Untitled Workflow",
            execution: null,
            isRunning: false,
            isDirty: false,
          }, false, "reset"),
      }),
      { name: "workflow-store" }
    ),
    { name: "workflow-store" }
  )
);
