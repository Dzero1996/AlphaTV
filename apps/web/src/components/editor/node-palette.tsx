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

const CATEGORY_LABELS: Record<CategoryKey, string> = {
  input: "Input",
  generation: "Generation",
  assembly: "Assembly",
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
      <h3 className="mb-3 text-sm font-semibold">{t("nodePalette")}</h3>
      {(Object.entries(CATEGORY_TYPES) as [CategoryKey, NodeType[]][]).map(([category, types]) => (
        <div key={category} className="mb-4">
          <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">
            {CATEGORY_LABELS[category]}
          </p>
          <div className="space-y-1">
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
                    "flex cursor-grab items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors hover:bg-accent active:cursor-grabbing"
                  )}
                >
                  <div
                    className="flex h-7 w-7 items-center justify-center rounded"
                    style={{ backgroundColor: `${def.color}20`, color: def.color }}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-medium">{t(`nodes.${key}`)}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {t(`nodes.${key}Desc`)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
