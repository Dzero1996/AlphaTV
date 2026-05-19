"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Video } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

export const VideoShotNode = memo(function VideoShotNode({
  data,
  selected,
}: NodeProps) {
  const nodeData = data as unknown as WorkflowNodeData & {
    status?: string;
  };
  return (
    <div
      className={cn(
        "min-w-[220px] rounded-lg border-2 bg-card p-3 shadow-sm transition-colors",
        selected ? "border-rose-500" : "border-rose-200 dark:border-rose-800"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-rose-500" />
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-rose-100 dark:bg-rose-900">
          <Video className="h-4 w-4 text-rose-600 dark:text-rose-400" />
        </div>
        <div>
          <p className="text-sm font-medium">{nodeData.label}</p>
          <p className="text-xs text-muted-foreground">Video Generation</p>
        </div>
      </div>
      {nodeData.status && (
        <div className="mt-2">
          <div className="flex items-center gap-1">
            <div
              className={cn("h-2 w-2 rounded-full", {
                "bg-yellow-500 animate-pulse": nodeData.status === "running",
                "bg-green-500": nodeData.status === "completed",
                "bg-red-500": nodeData.status === "failed",
              })}
            />
            <span className="text-xs text-muted-foreground">{nodeData.status}</span>
          </div>
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!bg-rose-500" />
    </div>
  );
});
