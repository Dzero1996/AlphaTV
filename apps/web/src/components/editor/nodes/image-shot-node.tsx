"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Image } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

export const ImageShotNode = memo(function ImageShotNode({
  data,
  selected,
}: NodeProps) {
  const nodeData = data as unknown as WorkflowNodeData & {
    outputUrl?: string;
    status?: string;
  };
  return (
    <div
      className={cn(
        "min-w-[220px] rounded-lg border-2 bg-card p-3 shadow-sm transition-colors",
        selected ? "border-cyan-500" : "border-cyan-200 dark:border-cyan-800"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-cyan-500" />
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-cyan-100 dark:bg-cyan-900">
          <Image className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
        </div>
        <div>
          <p className="text-sm font-medium">{nodeData.label}</p>
          <p className="text-xs text-muted-foreground">Image Generation</p>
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
      {nodeData.outputUrl && (
        <div className="mt-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={nodeData.outputUrl}
            alt="Generated"
            className="h-20 w-full rounded-md object-cover"
          />
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!bg-cyan-500" />
    </div>
  );
});
