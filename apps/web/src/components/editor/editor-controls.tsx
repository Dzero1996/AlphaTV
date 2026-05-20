"use client";

import { useReactFlow } from "@xyflow/react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import { ZoomIn, ZoomOut, Maximize } from "lucide-react";

export function EditorControls() {
  const t = useTranslations("editor.controls");
  const { zoomIn, zoomOut, fitView } = useReactFlow();

  return (
    <div className="absolute bottom-4 left-4 z-10 flex flex-col gap-0.5 rounded-lg border border-border/40 bg-card/95 backdrop-blur-sm p-1">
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
  );
}
