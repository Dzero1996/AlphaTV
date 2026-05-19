"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Clapperboard } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

export const ComposeNode = memo(function ComposeNode({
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
        selected ? "border-green-500" : "border-green-200 dark:border-green-800"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-green-500" />
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-green-100 dark:bg-green-900">
          <Clapperboard className="h-4 w-4 text-green-600 dark:text-green-400" />
        </div>
        <div>
          <p className="text-sm font-medium">{nodeData.label}</p>
          <p className="text-xs text-muted-foreground">Video Compose</p>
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
      <Handle type="source" position={Position.Right} className="!bg-green-500" />
    </div>
  );
});
