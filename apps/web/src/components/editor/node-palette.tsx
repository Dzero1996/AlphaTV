"use client";

import { useCallback } from "react";
import type { DragEvent } from "react";
import { NodeType } from "@alphatv/core";
import { getNodeDefinition } from "@alphatv/core";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  FileText,
  Layout,
  Image,
  Volume2,
  Video,
  Clapperboard,
} from "lucide-react";

const NODE_ICONS: Record<NodeType, React.ComponentType<{ className?: string }>> = {
  [NodeType.Script]: FileText,
  [NodeType.Storyboard]: Layout,
  [NodeType.ImageShot]: Image,
  [NodeType.AudioShot]: Volume2,
  [NodeType.VideoShot]: Video,
  [NodeType.Compose]: Clapperboard,
};

const NODE_TRANSLATION_KEYS: Record<NodeType, string> = {
  [NodeType.Script]: "script",
  [NodeType.Storyboard]: "storyboard",
  [NodeType.ImageShot]: "imageShot",
  [NodeType.AudioShot]: "audioShot",
  [NodeType.VideoShot]: "videoShot",
  [NodeType.Compose]: "compose",
};

type CategoryKey = "input" | "generation" | "assembly";

const CATEGORY_TYPES: Record<CategoryKey, NodeType[]> = {
  input: [NodeType.Script, NodeType.Storyboard],
  generation: [NodeType.ImageShot, NodeType.AudioShot, NodeType.VideoShot],
  assembly: [NodeType.Compose],
};

export function NodePalette() {
  const t = useTranslations("editor");

  const onDragStart = useCallback(
    (event: DragEvent<HTMLDivElement>, nodeType: NodeType) => {
      event.dataTransfer.setData("application/reactflow-type", nodeType);
      event.dataTransfer.effectAllowed = "move";
    },
    []
  );

  return (
    <div className="h-full overflow-y-auto p-3">
      <h3 className="mb-3 font-heading text-sm font-semibold tracking-tight">
        {t("nodePalette")}
      </h3>
      {(Object.entries(CATEGORY_TYPES) as [CategoryKey, NodeType[]][]).map(
        ([category, types]) => (
          <div key={category} className="mb-4">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/60">
              {t(`categories.${category}`)}
            </p>
            <div className="space-y-0.5">
              {types.map((type) => {
                const def = getNodeDefinition(type);
                const Icon = NODE_ICONS[type];
                const key = NODE_TRANSLATION_KEYS[type];
                return (
                  <div
                    key={type}
                    draggable
                    onDragStart={(e) => onDragStart(e, type)}
                    className={cn(
                      "group flex cursor-grab items-center gap-2.5 rounded-lg border border-border/40 bg-card px-3 py-2.5 text-sm transition-all duration-200 hover:border-border hover:bg-secondary/30 active:cursor-grabbing"
                    )}
                  >
                    <div
                      className="flex h-8 w-8 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-110"
                      style={{
                        backgroundColor: `${def.color}18`,
                        color: def.color,
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-medium">{t(`nodes.${key}`)}</p>
                      <p className="text-[10px] text-muted-foreground/60 leading-tight">
                        {t(`nodes.${key}Desc`)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}
    </div>
  );
}
