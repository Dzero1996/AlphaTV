import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type {
  WorkflowNode,
  WorkflowEdge,
  NodeType,
} from "@alphatv/core";

interface EditorState {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  selectedNodeId: string | null;
  viewport: { x: number; y: number; zoom: number };
  nodeCounter: number;

  setNodes: (nodes: WorkflowNode[]) => void;
  setEdges: (edges: WorkflowEdge[]) => void;
  addNode: (type: NodeType, position: { x: number; y: number }) => void;
  updateNodeData: (nodeId: string, data: Partial<WorkflowNode["data"]>) => void;
  removeNode: (nodeId: string) => void;
  addEdge: (edge: WorkflowEdge) => void;
  removeEdge: (edgeId: string) => void;
  selectNode: (nodeId: string | null) => void;
  setViewport: (viewport: { x: number; y: number; zoom: number }) => void;
  getGraph: () => { nodes: WorkflowNode[]; edges: WorkflowEdge[]; viewport: { x: number; y: number; zoom: number } };
}

export const useEditorStore = create<EditorState>()(
  devtools(
    (set, get) => ({
      nodes: [],
      edges: [],
      selectedNodeId: null,
      viewport: { x: 0, y: 0, zoom: 1 },
      nodeCounter: 0,

      setNodes: (nodes) => set({ nodes }, false, "setNodes"),
      setEdges: (edges) => set({ edges }, false, "setEdges"),

      addNode: (type, position) => {
        set((s) => {
          const next = s.nodeCounter + 1;
          const newNode: WorkflowNode = {
            id: `node-${next}-${Date.now()}`,
            type,
            position,
            data: {
              label: `${type} ${next}`,
              config: {},
            },
          };
          return { nodes: [...s.nodes, newNode], nodeCounter: next };
        }, false, "addNode");
      },

      updateNodeData: (nodeId, data) =>
        set((s) => ({
          nodes: s.nodes.map((n) =>
            n.id === nodeId
              ? { ...n, data: { ...n.data, ...data } }
              : n
          ),
        }), false, "updateNodeData"),

      removeNode: (nodeId) =>
        set((s) => ({
          nodes: s.nodes.filter((n) => n.id !== nodeId),
          edges: s.edges.filter(
            (e) => e.source !== nodeId && e.target !== nodeId
          ),
        }), false, "removeNode"),

      addEdge: (edge) =>
        set((s) => {
          if (s.edges.some((e) => e.source === edge.source && e.target === edge.target)) {
            return s;
          }
          return { edges: [...s.edges, edge] };
        }, false, "addEdge"),

      removeEdge: (edgeId) =>
        set((s) => ({ edges: s.edges.filter((e) => e.id !== edgeId) }), false, "removeEdge"),

      selectNode: (nodeId) => set({ selectedNodeId: nodeId }, false, "selectNode"),

      setViewport: (viewport) => set({ viewport }, false, "setViewport"),

      getGraph: () => {
        const { nodes, edges, viewport } = get();
        return { nodes, edges, viewport };
      },
    }),
    { name: "editor-store" }
  )
);
