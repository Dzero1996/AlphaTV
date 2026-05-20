import { create } from "zustand";
import { devtools } from "zustand/middleware";

interface UIState {
  sidebarOpen: boolean;
  nodePanelOpen: boolean;
  nodePanelNodeId: string | null;

  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  openNodePanel: (nodeId: string) => void;
  closeNodePanel: () => void;
}

export const useUIStore = create<UIState>()(
  devtools(
    (set) => ({
      sidebarOpen: true,
      nodePanelOpen: false,
      nodePanelNodeId: null,

      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen }), false, "toggleSidebar"),
      setSidebarOpen: (open) => set({ sidebarOpen: open }, false, "setSidebarOpen"),
      openNodePanel: (nodeId) =>
        set({ nodePanelOpen: true, nodePanelNodeId: nodeId }, false, "openNodePanel"),
      closeNodePanel: () =>
        set({ nodePanelOpen: false, nodePanelNodeId: null }, false, "closeNodePanel"),
    }),
    { name: "ui-store" }
  )
);
