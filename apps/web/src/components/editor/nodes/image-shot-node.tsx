"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { getNodeDefinition, NodeType } from "@alphatv/core";
import { Image } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkflowNodeData } from "@alphatv/core";

const DEF = getNodeDefinition(NodeType.ImageShot);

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
        "min-w-[220px] rounded-xl border-2 bg-card/95 backdrop-blur-sm p-3.5 transition-all duration-200",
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
          <Image className="h-4 w-4" />
        </div>
        <div>
          <p className="text-sm font-medium leading-tight">{nodeData.label}</p>
          <p className="text-[11px] text-muted-foreground/60">Image Generation</p>
        </div>
      </div>

      {nodeData.status && (
        <div className="mt-2.5 flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5">
          <div
            className={cn("h-2 w-2 rounded-full", {
              "bg-yellow-500 animate-pulse": nodeData.status === "running",
              "bg-green-500": nodeData.status === "completed",
              "bg-red-500": nodeData.status === "failed",
            })}
          />
          <span className="text-[11px] text-muted-foreground">{nodeData.status}</span>
        </div>
      )}

      {nodeData.outputUrl && (
        <div className="mt-2.5 overflow-hidden rounded-lg border border-border/40">
          <img
            src={nodeData.outputUrl}
            alt="Generated"
            className="h-20 w-full object-cover"
          />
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
