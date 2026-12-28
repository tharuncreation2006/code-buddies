import { useEffect } from "react";
import Editor from "@monaco-editor/react";
import { FileCode2, Save, X } from "lucide-react";
import { api } from "../api/client";
import { useWorkspaceStore } from "../store/workspaceStore";

function detectLanguage(path) {
  const lower = (path || "").toLowerCase();
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".html")) return "html";
  if (lower.endsWith(".css")) return "css";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".md")) return "markdown";
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "typescript";
  if (lower.endsWith(".js") || lower.endsWith(".jsx")) return "javascript";
  if (lower.endsWith(".yml") || lower.endsWith(".yaml")) return "yaml";
  return "plaintext";
}

export default function CodeEditor() {
  const openTabs = useWorkspaceStore((s) => s.openTabs);
  const activeTabPath = useWorkspaceStore((s) => s.activeTabPath);
  const setActiveTabPath = useWorkspaceStore((s) => s.setActiveTabPath);
  const updateTabContent = useWorkspaceStore((s) => s.updateTabContent);
  const markTabSaved = useWorkspaceStore((s) => s.markTabSaved);
  const closeTab = useWorkspaceStore((s) => s.closeTab);
  const appendTerminal = useWorkspaceStore((s) => s.appendTerminal);

  const activeTab = openTabs.find((t) => t.path === activeTabPath) || null;
  const isDirty = activeTab ? activeTab.content !== activeTab.savedContent : false;

  async function handleSave() {
    if (!activeTab) return;
    try {
      await api.saveFile(activeTab.path, activeTab.content);
      markTabSaved(activeTab.path);
      appendTerminal({ type: "success", text: `Saved: ${activeTab.path}` });
    } catch (err) {
      appendTerminal({ type: "error", text: `Save failed: ${err.message}` });
    }
  }

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        if (activeTab) {
          e.preventDefault();
          handleSave();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="panel-container">
      <div className="editor-tabs-bar">
        <div className="tabs-scroll" role="tablist" aria-label="Open files">
          {openTabs.map((tab) => {
            const dirty = tab.content !== tab.savedContent;
            const selected = tab.path === activeTabPath;
            return (
              <div
                key={tab.path}
                className={`editor-tab ${selected ? "active" : ""}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className="editor-tab-btn"
                  onClick={() => setActiveTabPath(tab.path)}
                  title={tab.path}
                >
                  <FileCode2 size={13} />
                  <span>{tab.name}</span>
                  {dirty && <span className="dirty-dot" aria-label="Unsaved" />}
                </button>
                <button
                  type="button"
                  className="editor-tab-close"
                  onClick={() => closeTab(tab.path)}
                  aria-label={`Close ${tab.name}`}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="btn-save"
          onClick={handleSave}
          disabled={!activeTab || !isDirty}
        >
          <Save size={14} />
          <span>{isDirty ? "Save*" : "Saved"}</span>
        </button>
      </div>

      <div className="editor-body">
        {activeTab ? (
          <Editor
            height="100%"
            theme="vs-dark"
            path={activeTab.path}
            language={detectLanguage(activeTab.path)}
            value={activeTab.content}
            onChange={(val) => updateTabContent(activeTab.path, val ?? "")}
            options={{
              fontSize: 13.5,
              minimap: { enabled: false },
              automaticLayout: true,
              scrollBeyondLastLine: false,
              tabSize: 2,
            }}
          />
        ) : (
          <div className="empty-editor">
            <FileCode2 size={36} />
            <h3>Code Studio</h3>
            <p>
              Select a file from Project Explorer or ask Stormbreaker AI to
              create one.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
