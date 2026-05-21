import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { NodeExecutionResult } from "@alphatv/core";

interface GraphState {
  isRunning: boolean;
  results: Record<string, NodeExecutionResult> | null;
  error: string | null;

  setIsRunning: (running: boolean) => void;
  setResults: (results: Record<string, NodeExecutionResult> | null) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useGraphStore = create<GraphState>()(
  devtools(
    (set) => ({
      isRunning: false,
      results: null,
      error: null,

      setIsRunning: (running) =>
        set({ isRunning: running }, false, "setIsRunning"),
      setResults: (results) =>
        set({ results, isRunning: false, error: null }, false, "setResults"),
      setError: (error) =>
        set({ error, isRunning: false }, false, "setError"),
      reset: () =>
        set(
          { isRunning: false, results: null, error: null },
          false,
          "reset",
        ),
    }),
    { name: "graph-store" },
  ),
);
