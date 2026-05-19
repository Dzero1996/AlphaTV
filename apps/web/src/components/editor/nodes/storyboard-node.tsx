"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Layout } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

export const StoryboardNode = memo(function StoryboardNode({
  data,
  selected,
}: NodeProps) {
  const nodeData = data as unknown as WorkflowNodeData;
  return (
    <div
      className={cn(
        "min-w-[200px] rounded-lg border-2 bg-card p-3 shadow-sm transition-colors",
        selected ? "border-purple-500" : "border-purple-200 dark:border-purple-800"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-purple-500" />
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-purple-100 dark:bg-purple-900">
          <Layout className="h-4 w-4 text-purple-600 dark:text-purple-400" />
        </div>
        <div>
          <p className="text-sm font-medium">{nodeData.label}</p>
          <p className="text-xs text-muted-foreground">Storyboard</p>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-purple-500" />
    </div>
  );
});
