"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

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
        "min-w-[180px] rounded-lg border-2 bg-card px-4 py-3 shadow-sm transition-shadow",
        selected ? "border-amber-500 shadow-md" : "border-amber-200",
      )}
    >
      <Handle type="target" position={Position.Left} id="text" className="!bg-amber-500" />
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded bg-amber-100 text-amber-600">
          <Volume2 className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{nodeData.label}</p>
          <p className="text-xs text-muted-foreground">Audio Generation</p>
        </div>
      </div>

      {nodeData.status && (
        <div className="mt-2 flex items-center gap-2">
          <div
            className={cn("h-2 w-2 rounded-full", {
              "bg-yellow-500 animate-pulse": nodeData.status === "running",
              "bg-green-500": nodeData.status === "completed",
              "bg-red-500": nodeData.status === "failed",
              "bg-gray-300": nodeData.status === "pending" || nodeData.status === "queued",
            })}
          />
          <span className="text-[10px] text-muted-foreground">
            {nodeData.status === "running" && nodeData.progress != null
              ? `${nodeData.progress}%`
              : nodeData.status}
          </span>
        </div>
      )}

      <Handle type="source" position={Position.Right} id="audio" className="!bg-amber-500" />
    </div>
  );
});
