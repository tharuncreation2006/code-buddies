import { useState } from "react";
import {
  GitBranch,
  GitCommit,
  ListChecks,
  Play,
  RefreshCw,
  Terminal as TerminalIcon,
  Trash2,
} from "lucide-react";
import { api } from "../api/client";
import { useWorkspaceStore } from "../store/workspaceStore";

export default function TerminalGitPanel({ onRefreshFiles }) {
  const [subTab, setSubTab] = useState("terminal"); // "terminal" | "tasks" | "git"
  const [command, setCommand] = useState("");
  const [commitMsg, setCommitMsg] = useState("Update via Stormbreaker AI");
  const [gitProject, setGitProject] = useState("demo-app");
  const [running, setRunning] = useState(false);

  const terminalLines = useWorkspaceStore((s) => s.terminalLines);
  const terminalCwd = useWorkspaceStore((s) => s.terminalCwd);
  const setTerminalCwd = useWorkspaceStore((s) => s.setTerminalCwd);
  const appendTerminal = useWorkspaceStore((s) => s.appendTerminal);
  const clearTerminal = useWorkspaceStore((s) => s.clearTerminal);
  const agentTasks = useWorkspaceStore((s) => s.agentTasks);
  const gitStatus = useWorkspaceStore((s) => s.gitStatus);
  const gitDiff = useWorkspaceStore((s) => s.gitDiff);
  const setGitState = useWorkspaceStore((s) => s.setGitState);

  async function handleRunCommand(e) {
    e.preventDefault();
    const cmd = command.trim();
    if (!cmd || running) return;
    setCommand("");
    setRunning(true);
    appendTerminal({ type: "cmd", text: `$ (${terminalCwd || "Projects"}) ${cmd}` });
    try {
      const res = await api.runTerminal(cmd, terminalCwd);
      if (res.stdout) appendTerminal({ type: "stdout", text: res.stdout });
      if (res.stderr) appendTerminal({ type: "error", text: res.stderr });
      appendTerminal({
        type: res.exit_code === 0 ? "success" : "error",
        text: `Process exited with code ${res.exit_code}`,
      });
      await onRefreshFiles();
    } catch (err) {
      appendTerminal({ type: "error", text: err.message });
    } finally {
      setRunning(false);
    }
  }

  async function refreshGit() {
    try {
      const [statusData, diffData] = await Promise.all([
        api.gitStatus(gitProject),
        api.gitDiff(gitProject),
      ]);
      setGitState(statusData, diffData.diff || "");
    } catch (err) {
      setGitState(
        { initialized: false, branch: null, changes: [], raw: err.message },
        ""
      );
    }
  }

  async function handleGitInit() {
    try {
      await api.gitInit(gitProject);
      await refreshGit();
    } catch (err) {
      appendTerminal({ type: "error", text: `Git init failed: ${err.message}` });
    }
  }

  async function handleGitCommit(e) {
    e.preventDefault();
    try {
      const res = await api.gitCommit(gitProject, commitMsg);
      appendTerminal({
        type: res.ok ? "success" : "error",
        text: res.stdout || res.stderr || "Commit executed",
      });
      await refreshGit();
    } catch (err) {
      appendTerminal({ type: "error", text: `Git commit failed: ${err.message}` });
    }
  }

  return (
    <div className="panel-container">
      <div className="panel-header">
        <div className="subtab-row" role="tablist" aria-label="Bottom workspace tools">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "terminal"}
            className={`subtab-btn ${subTab === "terminal" ? "active" : ""}`}
            onClick={() => setSubTab("terminal")}
          >
            <TerminalIcon size={14} /> Terminal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "tasks"}
            className={`subtab-btn ${subTab === "tasks" ? "active" : ""}`}
            onClick={() => setSubTab("tasks")}
          >
            <ListChecks size={14} /> Agent Tasks ({agentTasks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "git"}
            className={`subtab-btn ${subTab === "git" ? "active" : ""}`}
            onClick={() => {
              setSubTab("git");
              refreshGit();
            }}
          >
            <GitBranch size={14} /> Git
          </button>
        </div>
        {subTab === "terminal" && (
          <button
            type="button"
            className="icon-btn"
            onClick={clearTerminal}
            aria-label="Clear terminal"
            title="Clear terminal"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>

      {subTab === "terminal" && (
        <div className="terminal-view">
          <div className="terminal-output" aria-live="polite">
            {terminalLines.map((ln, idx) => (
              <pre key={idx} className={`term-line term-${ln.type}`}>
                {ln.text}
              </pre>
            ))}
          </div>
          <form className="terminal-input-row" onSubmit={handleRunCommand}>
            <label htmlFor="term-cwd-input" className="visually-hidden">
              Working directory inside Projects
            </label>
            <input
              id="term-cwd-input"
              className="cwd-input"
              value={terminalCwd}
              onChange={(e) => setTerminalCwd(e.target.value)}
              placeholder="cwd (e.g. demo-app)"
              title="Subfolder inside Projects/"
            />
            <label htmlFor="term-cmd-input" className="visually-hidden">
              Terminal command
            </label>
            <input
              id="term-cmd-input"
              className="cmd-input"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="Run allowlisted command (python main.py, pytest, git status)..."
            />
            <button type="submit" className="btn-xs-primary" disabled={running}>
              <Play size={13} /> Run
            </button>
          </form>
        </div>
      )}

      {subTab === "tasks" && (
        <div className="tasks-view">
          {agentTasks.length === 0 ? (
            <div className="empty-state">
              No agent tool executions yet in this session.
            </div>
          ) : (
            agentTasks.map((t, idx) => (
              <div key={idx} className="task-item">
                <div className="task-item-head">
                  <span className="task-badge">Step {t.step || idx + 1}</span>
                  <strong>{t.tool}</strong>
                  <span className="task-phase">{t.phase}</span>
                </div>
                <pre className="task-payload">
                  {JSON.stringify(t.result ?? t.args ?? {}, null, 2).slice(0, 420)}
                </pre>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === "git" && (
        <div className="git-view">
          <div className="git-controls">
            <label htmlFor="git-project-input" className="visually-hidden">
              Project folder for Git
            </label>
            <input
              id="git-project-input"
              className="cwd-input"
              value={gitProject}
              onChange={(e) => setGitProject(e.target.value)}
              placeholder="Project folder (e.g. demo-app)"
            />
            <button type="button" className="btn-xs-secondary" onClick={refreshGit}>
              <RefreshCw size={13} /> Refresh
            </button>
            {!gitStatus.initialized && (
              <button type="button" className="btn-xs-primary" onClick={handleGitInit}>
                git init
              </button>
            )}
          </div>

          <div className="git-status-box">
            <div>
              <strong>Branch:</strong>{" "}
              <span>{gitStatus.initialized ? gitStatus.branch : "Not initialized"}</span>
            </div>
            {gitStatus.changes?.length > 0 ? (
              <ul className="git-change-list">
                {gitStatus.changes.map((c, i) => (
                  <li key={i}>
                    <code>{c.status}</code> {c.path}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="git-clean">
                {gitStatus.initialized ? "Working tree clean." : gitStatus.raw}
              </div>
            )}
          </div>

          {gitDiff && <pre className="git-diff-box">{gitDiff}</pre>}

          {gitStatus.initialized && (
            <form className="git-commit-row" onSubmit={handleGitCommit}>
              <label htmlFor="git-commit-msg" className="visually-hidden">
                Commit message
              </label>
              <input
                id="git-commit-msg"
                className="cmd-input"
                value={commitMsg}
                onChange={(e) => setCommitMsg(e.target.value)}
                placeholder="Commit message..."
              />
              <button type="submit" className="btn-xs-primary">
                <GitCommit size={13} /> Commit All
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
