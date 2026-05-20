"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { getNodeDefinition, NodeType } from "@alphatv/core";
import { Layout } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

const DEF = getNodeDefinition(NodeType.Storyboard);

export const StoryboardNode = memo(function StoryboardNode({
  data,
  selected,
}: NodeProps) {
  const nodeData = data as unknown as WorkflowNodeData;
  return (
    <div
      className={cn(
        "min-w-[200px] rounded-xl border-2 bg-card/95 backdrop-blur-sm p-3.5 transition-all duration-200",
        selected
          ? "shadow-md"
          : "shadow-sm"
      )}
      style={{
        borderColor: selected ? DEF.color : `${DEF.color}40`,
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-3 !w-3 !border-2 !border-background"
        style={{ backgroundColor: DEF.color }}
      />
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-lg"
          style={{ backgroundColor: `${DEF.color}18`, color: DEF.color }}
        >
          <Layout className="h-4 w-4" />
        </div>
        <div>
          <p className="text-sm font-medium leading-tight">{nodeData.label}</p>
          <p className="text-[11px] text-muted-foreground/60">Storyboard</p>
        </div>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-background"
        style={{ backgroundColor: DEF.color }}
      />
    </div>
  );
});
