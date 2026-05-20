"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { getNodeDefinition, NodeType } from "@alphatv/core";
import { Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

const DEF = getNodeDefinition(NodeType.AudioShot);

export const AudioShotNode = memo(function AudioShotNode({
  data,
  selected,
}: NodeProps) {
  const nodeData = data as unknown as WorkflowNodeData & {
    status?: string;
    progress?: number;
  };
  return (
    <div
      className={cn(
        "min-w-[180px] rounded-xl border-2 bg-card/95 backdrop-blur-sm p-3.5 transition-all duration-200",
        selected ? "shadow-md" : "shadow-sm"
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
          <Volume2 className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium leading-tight">
            {nodeData.label}
          </p>
          <p className="text-[11px] text-muted-foreground/60">Audio Generation</p>
        </div>
      </div>

      {nodeData.status && (
        <div className="mt-2.5 flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5">
          <div
            className={cn("h-2 w-2 rounded-full", {
              "bg-yellow-500 animate-pulse": nodeData.status === "running",
              "bg-green-500": nodeData.status === "completed",
              "bg-red-500": nodeData.status === "failed",
              "bg-muted-foreground/40":
                nodeData.status === "pending" || nodeData.status === "queued",
            })}
          />
          <span className="text-[11px] text-muted-foreground">
            {nodeData.status === "running" && nodeData.progress != null
              ? `${nodeData.progress}%`
              : nodeData.status}
          </span>
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-background"
        style={{ backgroundColor: DEF.color }}
      />
    </div>
  );
});
