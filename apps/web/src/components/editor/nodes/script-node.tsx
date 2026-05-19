"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

export const ScriptNode = memo(function ScriptNode({
  data,
  selected,
}: NodeProps) {
  const nodeData = data as unknown as WorkflowNodeData;
  return (
    <div
      className={cn(
        "min-w-[200px] rounded-lg border-2 bg-card p-3 shadow-sm transition-colors",
        selected ? "border-indigo-500" : "border-indigo-200 dark:border-indigo-800"
      )}
    >
      <Handle type="target" position={Position.Left} className="!bg-indigo-500" />
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-100 dark:bg-indigo-900">
          <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        </div>
        <div>
          <p className="text-sm font-medium">{nodeData.label}</p>
          <p className="text-xs text-muted-foreground">Script Generator</p>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-indigo-500" />
    </div>
  );
});
