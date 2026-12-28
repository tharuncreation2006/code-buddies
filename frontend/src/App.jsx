import { useCallback, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bot,
  Box,
  Code2,
  FolderTree,
  LayoutPanelLeft,
  TerminalSquare,
  X,
} from "lucide-react";
import { api, WS_URL } from "./api/client";
import { useWorkspaceStore } from "./store/workspaceStore";
import Workspace3D from "./components/Workspace3D";
import ProjectExplorer from "./components/ProjectExplorer";
import CodeEditor from "./components/CodeEditor";
import AiChat from "./components/AiChat";
import TerminalGitPanel from "./components/TerminalGitPanel";
import "./App.css";

export default function App() {
  const wsRef = useRef(null);

  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const activePanel = useWorkspaceStore((s) => s.activePanel);
  const setActivePanel = useWorkspaceStore((s) => s.setActivePanel);
  const focused3DOverlay = useWorkspaceStore((s) => s.focused3DOverlay);
  const setFocused3DOverlay = useWorkspaceStore((s) => s.setFocused3DOverlay);

  const backendOnline = useWorkspaceStore((s) => s.backendOnline);
  const ollamaConnected = useWorkspaceStore((s) => s.ollamaConnected);
  const wsConnected = useWorkspaceStore((s) => s.wsConnected);
  const agentStatus = useWorkspaceStore((s) => s.agentStatus);
  const tokenCount = useWorkspaceStore((s) => s.tokenCount);
  const selectedModel = useWorkspaceStore((s) => s.selectedModel);

  const setHealthState = useWorkspaceStore((s) => s.setHealthState);
  const setSelectedModel = useWorkspaceStore((s) => s.setSelectedModel);
  const setFileTree = useWorkspaceStore((s) => s.setFileTree);
  const setScene = useWorkspaceStore((s) => s.setScene);
  const setAgentStatus = useWorkspaceStore((s) => s.setAgentStatus);
  const setTokenCount = useWorkspaceStore((s) => s.setTokenCount);
  const setPendingApproval = useWorkspaceStore((s) => s.setPendingApproval);
  const addTaskEvent = useWorkspaceStore((s) => s.addTaskEvent);
  const appendMessage = useWorkspaceStore((s) => s.appendMessage);
  const appendTerminal = useWorkspaceStore((s) => s.appendTerminal);

  const refreshFiles = useCallback(async () => {
    try {
      const tree = await api.files();
      setFileTree(tree);
    } catch {
      // Backend might not be up yet
    }
  }, [setFileTree]);

  const checkHealth = useCallback(async () => {
    try {
      const [h, m] = await Promise.all([api.health(), api.models()]);
      const installed = m.models || [];
      setHealthState({
        backendOnline: true,
        ollamaConnected: Boolean(h.ollama_connected),
        models: installed,
      });
      if (installed.length > 0) {
        const current = useWorkspaceStore.getState().selectedModel;
        const exists = installed.some((item) => item.name === current);
        if (!exists) {
          setSelectedModel(installed[0].name);
        }
      }
    } catch {
      setHealthState({ backendOnline: false, ollamaConnected: false });
    }
  }, [setHealthState, setSelectedModel]);

  useEffect(() => {
    checkHealth();
    refreshFiles();
    const timer = setInterval(checkHealth, 12000);
    return () => clearInterval(timer);
  }, [checkHealth, refreshFiles]);

  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer = null;

    function connectWs() {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setHealthState({ wsConnected: true });
      };

      ws.onclose = () => {
        setHealthState({ wsConnected: false });
        if (!closedByCleanup) {
          reconnectTimer = setTimeout(connectWs, 3000);
        }
      };

      ws.onmessage = (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }

        if (data.type === "connected" && data.scene) {
          setScene(data.scene);
        } else if (data.type === "status") {
          setAgentStatus(data.status || "idle");
          if (typeof data.tokens === "number") setTokenCount(data.tokens);
        } else if (data.type === "tool_call") {
          addTaskEvent({
            phase: "call",
            step: data.step,
            tool: data.tool,
            args: data.args,
          });
        } else if (data.type === "tool_result") {
          addTaskEvent({
            phase: "result",
            step: data.step,
            tool: data.tool,
            result: data.result,
          });
        } else if (data.type === "scene_event" && data.scene) {
          setScene(data.scene);
        } else if (data.type === "files_changed") {
          refreshFiles();
        } else if (data.type === "terminal_output" && data.output) {
          const out = data.output;
          appendTerminal({ type: "cmd", text: `$ ${out.command}` });
          if (out.stdout) appendTerminal({ type: "stdout", text: out.stdout });
          if (out.stderr) appendTerminal({ type: "error", text: out.stderr });
        } else if (data.type === "approval_request") {
          setPendingApproval({ id: data.id, tool: data.tool, args: data.args });
        } else if (data.type === "reply") {
          setAgentStatus("idle");
          setPendingApproval(null);
          if (typeof data.tokens === "number") setTokenCount(data.tokens);
          if (data.scene) setScene(data.scene);
          appendMessage({ role: "assistant", content: data.reply });
          refreshFiles();
        } else if (data.type === "error") {
          setAgentStatus("error");
          setPendingApproval(null);
          appendMessage({
            role: "assistant",
            content: `Error: ${data.detail || "Agent request failed"}`,
          });
        }
      };
    }

    connectWs();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [
    addTaskEvent,
    appendMessage,
    appendTerminal,
    refreshFiles,
    setAgentStatus,
    setHealthState,
    setPendingApproval,
    setScene,
    setTokenCount,
  ]);

  function handleSendMessage(promptText) {
    const state = useWorkspaceStore.getState();
    const nextHistory = [...state.messages, { role: "user", content: promptText }];
    appendMessage({ role: "user", content: promptText });
    setAgentStatus("thinking");

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "chat",
          history: nextHistory,
          model: state.selectedModel,
          require_approval: state.requireApproval,
          scene_state: state.scene,
        })
      );
      return;
    }

    // Fallback HTTP if WebSocket isn't open
    fetch("http://127.0.0.1:8000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        history: nextHistory,
        model: state.selectedModel,
        scene_state: state.scene,
      }),
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) throw new Error(d.detail || "Chat error");
        if (d.scene) setScene(d.scene);
        appendMessage({ role: "assistant", content: d.reply });
        setAgentStatus("idle");
        refreshFiles();
      })
      .catch((err) => {
        setAgentStatus("error");
        appendMessage({ role: "assistant", content: `Error: ${err.message}` });
      });
  }

  function handleRespondApproval(id, approved) {
    setPendingApproval(null);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "approval_response", id, approved })
      );
    }
  }

  function handleMonitorOpen(panel) {
    setActivePanel(panel);
    if (viewMode === "immersive3d") {
      setFocused3DOverlay(panel);
    }
  }

  return (
    <div className="sb-app">
      <header className="sb-topbar">
        <div className="sb-brand">
          <div className="sb-logo">
            <Bot size={20} />
          </div>
          <div>
            <h1>Stormbreaker AI</h1>
            <p className="sb-subtitle">3D Local Coding Studio · Ollama</p>
          </div>
        </div>

        <nav className="sb-view-switch" aria-label="Workspace view mode">
          <button
            type="button"
            className={`mode-btn ${viewMode === "split" ? "active" : ""}`}
            onClick={() => {
              setViewMode("split");
              setFocused3DOverlay(null);
            }}
          >
            <LayoutPanelLeft size={14} /> Studio Split
          </button>
          <button
            type="button"
            className={`mode-btn ${viewMode === "immersive3d" ? "active" : ""}`}
            onClick={() => setViewMode("immersive3d")}
          >
            <Box size={14} /> Full 3D Space
          </button>
        </nav>

        <div className="sb-status-group" aria-live="polite">
          <span className="status-chip">
            <span className={`dot ${backendOnline ? "ok" : "bad"}`} />
            API {backendOnline ? "Up" : "Offline"}
          </span>
          <span className="status-chip">
            <span className={`dot ${ollamaConnected ? "ok" : "warn"}`} />
            Ollama {ollamaConnected ? selectedModel : "Disconnected"}
          </span>
          <span className="status-chip">
            <span className={`dot ${wsConnected ? "ok" : "warn"}`} />
            WS
          </span>
          <span className="status-chip">Tokens: {tokenCount}</span>
        </div>
      </header>

      {viewMode === "split" ? (
        <main className="sb-split-layout">
          <aside className="sb-left-col" aria-label="Project Explorer">
            <ProjectExplorer onRefreshFiles={refreshFiles} />
          </aside>

          <section className="sb-center-col" aria-label="3D Studio and Code Editor">
            <div className="sb-center-top">
              <div className="center-tabs">
                <button
                  type="button"
                  className={`center-tab ${activePanel === "editor" ? "active" : ""}`}
                  onClick={() => setActivePanel("editor")}
                >
                  <Code2 size={14} /> Code Studio
                </button>
                <button
                  type="button"
                  className={`center-tab ${activePanel === "3d" ? "active" : ""}`}
                  onClick={() => setActivePanel("3d")}
                >
                  <Box size={14} /> 3D Workspace
                </button>
              </div>
              <span className="agent-badge">{agentStatus}</span>
            </div>

            <div className="sb-center-stage">
              {activePanel === "3d" ? (
                <Workspace3D onPanelOpen={handleMonitorOpen} />
              ) : (
                <div className="split-editor-3d">
                  <div className="mini-3d-pane">
                    <Workspace3D onPanelOpen={handleMonitorOpen} />
                  </div>
                  <div className="main-editor-pane">
                    <CodeEditor />
                  </div>
                </div>
              )}
            </div>

            <div className="sb-bottom-dock">
              <TerminalGitPanel onRefreshFiles={refreshFiles} />
            </div>
          </section>

          <aside className="sb-right-col" aria-label="AI Coding Assistant">
            <AiChat
              onSendMessage={handleSendMessage}
              onRespondApproval={handleRespondApproval}
            />
          </aside>
        </main>
      ) : (
        <main className="sb-immersive-layout">
          <Workspace3D onPanelOpen={handleMonitorOpen} />

          <div className="immersive-dock" role="toolbar" aria-label="Quick open panels">
            <button
              type="button"
              className="dock-btn"
              onClick={() => setFocused3DOverlay("explorer")}
            >
              <FolderTree size={15} /> Explorer
            </button>
            <button
              type="button"
              className="dock-btn"
              onClick={() => setFocused3DOverlay("editor")}
            >
              <Code2 size={15} /> Code Studio
            </button>
            <button
              type="button"
              className="dock-btn"
              onClick={() => setFocused3DOverlay("chat")}
            >
              <Bot size={15} /> AI Agent
            </button>
            <button
              type="button"
              className="dock-btn"
              onClick={() => setFocused3DOverlay("terminal")}
            >
              <TerminalSquare size={15} /> Terminal & Git
            </button>
          </div>

          <AnimatePresence>
            {focused3DOverlay && (
              <motion.section
                className="immersive-drawer"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                transition={{ duration: 0.18 }}
                aria-label="Focused workspace panel"
              >
                <button
                  type="button"
                  className="drawer-close"
                  onClick={() => setFocused3DOverlay(null)}
                  aria-label="Close overlay panel"
                >
                  <X size={16} />
                </button>
                {focused3DOverlay === "explorer" && (
                  <ProjectExplorer onRefreshFiles={refreshFiles} />
                )}
                {focused3DOverlay === "editor" && <CodeEditor />}
                {focused3DOverlay === "chat" && (
                  <AiChat
                    onSendMessage={handleSendMessage}
                    onRespondApproval={handleRespondApproval}
                  />
                )}
                {focused3DOverlay === "terminal" && (
                  <TerminalGitPanel onRefreshFiles={refreshFiles} />
                )}
              </motion.section>
            )}
          </AnimatePresence>
        </main>
      )}
    </div>
  );
}
