"use client";

import { useReactFlow } from "@xyflow/react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import { ZoomIn, ZoomOut, Maximize, Play } from "lucide-react";
import { useEditorStore } from "@/stores";
import { useGraphStore } from "@/stores";
import { trpc } from "@/lib/trpc";
import { reactFlowToOrchestration } from "@/lib/conversion";
import { toast } from "sonner";

export function EditorControls() {
  const t = useTranslations("editor.controls");
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { isRunning, setIsRunning, setResults, setError } = useGraphStore();
  const runGraph = trpc.graph.run.useMutation({
    onSuccess: (data) => {
      setResults(data.nodeResults as any);
      toast.success(t("executeSuccess"));
    },
    onError: (err) => {
      setError(err.message);
      toast.error(err.message);
    },
  });

  const handleRun = () => {
    const graph = useEditorStore.getState().getGraph();
    const orchGraph = reactFlowToOrchestration(graph);
    setIsRunning(true);
    runGraph.mutate({ graph: orchGraph as any });
  };

  return (
    <div className="absolute bottom-4 left-4 z-10 flex gap-2">
      <div className="flex flex-col gap-0.5 rounded-lg border border-border/40 bg-card/95 backdrop-blur-sm p-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={() => zoomIn()}
          title={t("zoomIn")}
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </Button>
        <div className="mx-2 h-px bg-border/40" />
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={() => zoomOut()}
          title={t("zoomOut")}
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </Button>
        <div className="mx-2 h-px bg-border/40" />
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={() => fitView()}
          title={t("fitView")}
        >
          <Maximize className="h-3.5 w-3.5" />
        </Button>
      </div>
      <Button
        size="sm"
        onClick={handleRun}
        disabled={isRunning}
        className="rounded-lg shadow-sm"
      >
        <Play className="mr-1 h-3.5 w-3.5" />
        {isRunning ? t("running") : t("run")}
      </Button>
    </div>
  );
}
