"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ReactFlow,
  MiniMap,
  Background,
  BackgroundVariant,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type OnConnect,
  type Node,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { trpc } from "@/lib/trpc";
import { useEditorStore, useWorkflowStore, useProviderStore, useUIStore, useGraphStore } from "@/stores";
import { nodeResultsToReactFlowData } from "@/lib/conversion";
import { NODE_TYPES, NodePalette, NodeConfigPanel, EditorControls } from "@/components/editor";
import { Button, Skeleton } from "@/components/ui";
import { Play, Save, ArrowLeft, PanelLeftOpen, PanelLeftClose } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import type { NodeType } from "@alphatv/core";

export default function EditorPage() {
  const t = useTranslations("editor");
  const { id } = useParams<{ id: string }>();
  const { data: workflow, isLoading } = trpc.workflow.getById.useQuery({ id });
  const saveWorkflow = trpc.workflow.update.useMutation();
  const executeWorkflow = trpc.execution.execute.useMutation({
    onSuccess: (data) => {
      toast.success(`${t("executeSuccess")}: ${data.executionId}`);
    },
    onError: (err) => {
      toast.error(`${t("executeError")}: ${err.message}`);
    },
  });

  const { data: builtIn } = trpc.provider.listBuiltIn.useQuery(undefined, {
    enabled: true,
  });
  const { data: userConfigs } = trpc.provider.listUserConfigs.useQuery();

  const { setBuiltInProviders, setUserConfigs } = useProviderStore();
  useEffect(() => {
    if (builtIn) setBuiltInProviders(builtIn as any);
  }, [builtIn, setBuiltInProviders]);
  useEffect(() => {
    if (userConfigs) setUserConfigs(userConfigs as any);
  }, [userConfigs, setUserConfigs]);

  const {
    setNodes: setStoreNodes,
    setEdges: setStoreEdges,
    selectNode,
    setViewport,
  } = useEditorStore();

  const { setWorkflowId, setWorkflowName, isRunning, setIsRunning } =
    useWorkflowStore();

  const { sidebarOpen, toggleSidebar, nodePanelOpen, openNodePanel } =
    useUIStore();

  const { results } = useGraphStore();

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<Node>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [reactFlowInstance, setReactFlowInstance] = useState<any>(null);

  useEffect(() => {
    if (workflow) {
      setWorkflowId(workflow.id);
      setWorkflowName(workflow.name);

      const graph = workflow.graphData as any;
      if (graph.nodes) {
        setStoreNodes(graph.nodes);
        setRfNodes(graph.nodes);
      }
      if (graph.edges) {
        setStoreEdges(graph.edges);
        setRfEdges(graph.edges);
      }
      if (graph.viewport && reactFlowInstance) {
        reactFlowInstance.setViewport(graph.viewport);
      }
    }
  }, [
    workflow,
    setWorkflowId,
    setWorkflowName,
    setStoreNodes,
    setStoreEdges,
    setRfNodes,
    setRfEdges,
    reactFlowInstance,
  ]);

  useEffect(() => {
    setStoreNodes(rfNodes as any);
  }, [rfNodes, setStoreNodes]);

  useEffect(() => {
    setStoreEdges(rfEdges as any);
  }, [rfEdges, setStoreEdges]);

  useEffect(() => {
    if (results) {
      const dataMap = nodeResultsToReactFlowData(results);
      setRfNodes((nodes) =>
        nodes.map((node) => {
          const resultData = dataMap[node.id];
          if (resultData) {
            return { ...node, data: { ...node.data, ...resultData } };
          }
          return node;
        }),
      );
    }
  }, [results, setRfNodes]);

  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      setRfEdges((eds) =>
        addEdge({ ...connection, id: `edge-${Date.now()}` }, eds)
      );
    },
    [setRfEdges]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData(
        "application/reactflow-type"
      ) as NodeType;
      if (!type) return;

      const position = reactFlowInstance?.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      }) ?? { x: 0, y: 0 };

      useEditorStore.getState().addNode(type, position);
      const { nodes: updatedNodes } = useEditorStore.getState();
      setRfNodes(updatedNodes as any);
    },
    [reactFlowInstance, setRfNodes]
  );

  const handleSave = async () => {
    const graph = useEditorStore.getState().getGraph();
    await saveWorkflow.mutateAsync({
      id,
      data: { graphData: graph as any },
    });
    toast.success(t("saveSuccess"));
  };

  const handleRun = async () => {
    await handleSave();
    executeWorkflow.mutate({ workflowId: id });
    setIsRunning(true);
  };

  const onNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      selectNode(node.id);
      openNodePanel(node.id);
    },
    [selectNode, openNodePanel]
  );

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <Skeleton className="h-96 w-full max-w-4xl rounded-xl" />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Toolbar */}
      <div className="flex h-12 items-center gap-2 border-b border-border/40 bg-card/80 backdrop-blur-xl px-3">
        <Link href={`/projects/${workflow?.projectId}`}>
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <span className="font-heading text-sm font-semibold tracking-tight">
          {workflow?.name ?? t("title")}
        </span>
        <div className="flex-1" />
        <Button variant="outline" size="sm" onClick={toggleSidebar}>
          {sidebarOpen ? (
            <PanelLeftClose className="mr-1 h-3.5 w-3.5" />
          ) : (
            <PanelLeftOpen className="mr-1 h-3.5 w-3.5" />
          )}
          {t("nodePalette")}
        </Button>
        <Button variant="outline" size="sm" onClick={handleSave}>
          <Save className="mr-1 h-3.5 w-3.5" />
          {t("save")}
        </Button>
        <Button size="sm" onClick={handleRun} disabled={isRunning}>
          <Play className="mr-1 h-3.5 w-3.5" />
          {isRunning ? t("status.running") : t("execute")}
        </Button>
      </div>

      {/* Canvas */}
      <div className="flex flex-1 overflow-hidden">
        {sidebarOpen && (
          <div className="w-56 shrink-0 border-r border-border/40 bg-card/80 backdrop-blur-xl">
            <NodePalette />
          </div>
        )}

        <div className="flex-1" ref={reactFlowWrapper}>
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onInit={setReactFlowInstance}
            onNodeClick={onNodeClick}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onMoveEnd={() => {
              if (reactFlowInstance) {
                setViewport(reactFlowInstance.getViewport());
              }
            }}
            nodeTypes={NODE_TYPES as any}
            fitView
            deleteKeyCode={["Backspace", "Delete"]}
          >
            <EditorControls />
            <MiniMap
              nodeColor={(node) => {
                switch (node.type) {
                  case "script":
                    return "#818cf8";
                  case "storyboard":
                    return "#a78bfa";
                  case "image-shot":
                    return "#22d3ee";
                  case "video-shot":
                    return "#fb7185";
                  case "compose":
                    return "#34d399";
                  case "audio-shot":
                    return "#fbbf24";
                  default:
                    return "#94a3b8";
                }
              }}
              maskColor="hsl(var(--background) / 0.85)"
              style={{ backgroundColor: "hsl(var(--card))" }}
              className="!rounded-lg !border !border-border/40 !shadow-none"
            />
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1}
              color="hsl(var(--muted-foreground) / 0.15)"
            />
          </ReactFlow>
        </div>

        {nodePanelOpen && (
          <div className="w-72 shrink-0 border-l border-border/40 bg-card/80 backdrop-blur-xl">
            <NodeConfigPanel />
          </div>
        )}
      </div>
    </div>
  );
}
