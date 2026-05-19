"use client";

import { useCallback } from "react";
import type { DragEvent } from "react";
import { NodeType } from "@alphatv/core";
import { getNodeDefinition } from "@alphatv/core";
import { cn } from "@/lib/utils";
import {
  FileText,
  Layout,
  Image,
  Video,
  Clapperboard,
} from "lucide-react";

const NODE_ICONS: Record<NodeType, React.ComponentType<{ className?: string }>> = {
  [NodeType.Script]: FileText,
  [NodeType.Storyboard]: Layout,
  [NodeType.ImageShot]: Image,
  [NodeType.VideoShot]: Video,
  [NodeType.Compose]: Clapperboard,
};

const NODE_CATEGORIES: Array<{
  label: string;
  types: NodeType[];
}> = [
  {
    label: "Input",
    types: [NodeType.Script, NodeType.Storyboard],
  },
  {
    label: "Generation",
    types: [NodeType.ImageShot, NodeType.VideoShot],
  },
  {
    label: "Assembly",
    types: [NodeType.Compose],
  },
];

export function NodePalette() {
  const onDragStart = useCallback(
    (event: DragEvent<HTMLDivElement>, nodeType: NodeType) => {
      event.dataTransfer.setData("application/reactflow-type", nodeType);
      event.dataTransfer.effectAllowed = "move";
    },
    []
  );

  return (
    <div className="h-full overflow-y-auto p-3">
      <h3 className="mb-3 text-sm font-semibold">Nodes</h3>
      {NODE_CATEGORIES.map((category) => (
        <div key={category.label} className="mb-4">
          <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">
            {category.label}
          </p>
          <div className="space-y-1">
            {category.types.map((type) => {
              const def = getNodeDefinition(type);
              const Icon = NODE_ICONS[type];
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
                    <p className="text-xs font-medium">{def.label}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {def.description}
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
