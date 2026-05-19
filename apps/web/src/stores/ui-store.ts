import { create } from "zustand";

interface UIState {
  sidebarOpen: boolean;
  nodePanelOpen: boolean;
  nodePanelNodeId: string | null;

  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  openNodePanel: (nodeId: string) => void;
  closeNodePanel: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarOpen: true,
  nodePanelOpen: false,
  nodePanelNodeId: null,

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  openNodePanel: (nodeId) =>
    set({ nodePanelOpen: true, nodePanelNodeId: nodeId }),
  closeNodePanel: () =>
    set({ nodePanelOpen: false, nodePanelNodeId: null }),
}));
