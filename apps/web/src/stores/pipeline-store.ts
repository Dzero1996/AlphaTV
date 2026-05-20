import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { PipelineProgress, ScriptInput, FinalVideo } from "@alphatv/core";

interface PipelineState {
  scriptInput: ScriptInput | null;
  progress: PipelineProgress | null;
  isRunning: boolean;
  error: string | null;
  finalVideo: FinalVideo | null;

  setScriptInput: (input: ScriptInput) => void;
  setProgress: (progress: PipelineProgress | null) => void;
  setIsRunning: (running: boolean) => void;
  setError: (error: string | null) => void;
  setFinalVideo: (video: FinalVideo | null) => void;
  reset: () => void;
}

export const usePipelineStore = create<PipelineState>()(
  devtools(
    (set) => ({
      scriptInput: null,
      progress: null,
      isRunning: false,
      error: null,
      finalVideo: null,

      setScriptInput: (input) => set({ scriptInput: input }, false, "setScriptInput"),
      setProgress: (progress) => set({ progress }, false, "setProgress"),
      setIsRunning: (running) => set({ isRunning: running }, false, "setIsRunning"),
      setError: (error) => set({ error, isRunning: false }, false, "setError"),
      setFinalVideo: (video) => set({ finalVideo: video, isRunning: false }, false, "setFinalVideo"),
      reset: () =>
        set(
          {
            scriptInput: null, progress: null,
            isRunning: false, error: null, finalVideo: null,
          },
          false, "reset"
        ),
    }),
    { name: "pipeline-store" }
  )
);
