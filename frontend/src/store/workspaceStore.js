import { create } from "zustand";

const DEFAULT_SCENE = {
  camera: {
    position: [0, 2.7, 9.6],
    target: [0, 0.2, -0.4],
  },
  objects: [
    {
      id: "center_monitor",
      type: "monitor",
      label: "Code Studio",
      panel: "editor",
      position: [0, 0.65, -0.6],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: "#22d3ee",
    },
    {
      id: "left_monitor",
      type: "monitor",
      label: "Project Explorer",
      panel: "explorer",
      position: [-3.75, 0.45, 0.15],
      rotation: [0, 0.38, 0],
      scale: [0.95, 0.95, 1],
      color: "#a78bfa",
    },
    {
      id: "right_monitor",
      type: "monitor",
      label: "AI Agent Chat",
      panel: "chat",
      position: [3.75, 0.45, 0.15],
      rotation: [0, -0.38, 0],
      scale: [0.95, 0.95, 1],
      color: "#34d399",
    },
    {
      id: "terminal_panel",
      type: "panel",
      label: "Terminal & Git",
      panel: "terminal",
      position: [0, -0.92, 0.85],
      rotation: [-0.35, 0, 0],
      scale: [1, 1, 1],
      color: "#38bdf8",
    },
    {
      id: "agent_avatar",
      type: "holo_orb",
      label: "Stormbreaker Core",
      panel: "chat",
      position: [2.25, 1.85, -0.45],
      rotation: [0, 0, 0],
      scale: [0.55, 0.55, 0.55],
      color: "#22d3ee",
    },
  ],
};

export const useWorkspaceStore = create((set, get) => ({
  // View mode: "split" (3D Studio + Interactive IDE panels) or "immersive3d" (full 3D canvas + overlay drawer)
  viewMode: "split",
  activePanel: "editor", // "explorer" | "editor" | "chat" | "terminal" | "git"
  focused3DOverlay: null, // null | "explorer" | "editor" | "chat" | "terminal"

  // Connection & Agent state
  backendOnline: false,
  ollamaConnected: false,
  wsConnected: false,
  models: [],
  selectedModel: "qwen3:8b",
  agentStatus: "idle", // "idle" | "thinking" | "waiting_approval" | "error"
  tokenCount: 0,
  requireApproval: true,
  pendingApproval: null, // { id, tool, args }
  agentTasks: [], // live tool call trace

  // Chat state
  messages: [],

  // Files & Editor tabs
  fileTree: [],
  openTabs: [], // [{ path, name, content, savedContent }]
  activeTabPath: "",

  // Terminal & Git state
  terminalLines: [
    { type: "info", text: "Stormbreaker AI Terminal ready. Scoped to Projects/." },
  ],
  terminalCwd: "",
  gitStatus: { initialized: false, branch: null, changes: [], raw: "" },
  gitDiff: "",

  // 3D Scene state
  scene: DEFAULT_SCENE,

  setViewMode: (viewMode) => set({ viewMode }),
  setActivePanel: (activePanel) => set({ activePanel }),
  setFocused3DOverlay: (focused3DOverlay) => set({ focused3DOverlay }),
  setHealthState: (patch) => set(patch),
  setSelectedModel: (selectedModel) => set({ selectedModel }),
  setRequireApproval: (requireApproval) => set({ requireApproval }),
  setAgentStatus: (agentStatus) => set({ agentStatus }),
  setTokenCount: (tokenCount) => set({ tokenCount }),
  setPendingApproval: (pendingApproval) => set({ pendingApproval }),

  addTaskEvent: (evt) =>
    set((state) => ({
      agentTasks: [...state.agentTasks.slice(-40), { ...evt, ts: Date.now() }],
    })),
  clearTasks: () => set({ agentTasks: [] }),

  setMessages: (messages) => set({ messages }),
  appendMessage: (msg) => set((state) => ({ messages: [...state.messages, msg] })),

  setFileTree: (fileTree) => set({ fileTree }),

  openFileTab: (path, content) =>
    set((state) => {
      const exists = state.openTabs.find((t) => t.path === path);
      const name = path.split("/").pop() || path;
      if (exists) {
        return {
          activeTabPath: path,
          activePanel: "editor",
          openTabs: state.openTabs.map((t) =>
            t.path === path ? { ...t, content, savedContent: content } : t
          ),
        };
      }
      return {
        openTabs: [...state.openTabs, { path, name, content, savedContent: content }],
        activeTabPath: path,
        activePanel: "editor",
      };
    }),

  updateTabContent: (path, content) =>
    set((state) => ({
      openTabs: state.openTabs.map((t) => (t.path === path ? { ...t, content } : t)),
    })),

  markTabSaved: (path) =>
    set((state) => ({
      openTabs: state.openTabs.map((t) =>
        t.path === path ? { ...t, savedContent: t.content } : t
      ),
    })),

  closeTab: (path) =>
    set((state) => {
      const remaining = state.openTabs.filter((t) => t.path !== path);
      let nextActive = state.activeTabPath;
      if (state.activeTabPath === path) {
        nextActive = remaining.length ? remaining[remaining.length - 1].path : "";
      }
      return { openTabs: remaining, activeTabPath: nextActive };
    }),

  setActiveTabPath: (activeTabPath) => set({ activeTabPath }),

  appendTerminal: (entry) =>
    set((state) => ({
      terminalLines: [...state.terminalLines.slice(-150), entry],
    })),
  clearTerminal: () => set({ terminalLines: [] }),
  setTerminalCwd: (terminalCwd) => set({ terminalCwd }),

  setGitState: (gitStatus, gitDiff) =>
    set((state) => ({
      gitStatus: gitStatus ?? state.gitStatus,
      gitDiff: gitDiff ?? state.gitDiff,
    })),

  setScene: (scene) => {
    if (scene && Array.isArray(scene.objects)) {
      set({ scene });
    }
  },

  focusMonitorIn3D: (objId) => {
    const { scene } = get();
    const targetObj = scene.objects.find((o) => o.id === objId);
    if (!targetObj) return;
    const [px, py, pz] = targetObj.position;
    set({
      scene: {
        ...scene,
        camera: {
          position: [px, py + 0.55, pz + 4.2],
          target: [px, py, pz],
        },
      },
    });
  },

  resetCamera: () =>
    set((state) => ({
      scene: {
        ...state,
        camera: { position: [0, 2.7, 9.6], target: [0, 0.2, -0.4] },
      },
    })),
}));
