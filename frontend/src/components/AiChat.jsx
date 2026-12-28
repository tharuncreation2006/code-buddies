import { useRef, useState } from "react";
import {
  Bot,
  Check,
  Cpu,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { useWorkspaceStore } from "../store/workspaceStore";

const STARTER_PROMPTS = [
  "Inspect demo-app and explain how it works without modifying files.",
  "Create a Python StudentManagement project with main.py, student.py, and tests.",
  "Spawn a glowing cyan telemetry node above the desk and focus on it.",
];

export default function AiChat({ onSendMessage, onRespondApproval }) {
  const [prompt, setPrompt] = useState("");
  const messagesEndRef = useRef(null);

  const messages = useWorkspaceStore((s) => s.messages);
  const setMessages = useWorkspaceStore((s) => s.setMessages);
  const clearTasks = useWorkspaceStore((s) => s.clearTasks);
  const agentStatus = useWorkspaceStore((s) => s.agentStatus);
  const models = useWorkspaceStore((s) => s.models);
  const selectedModel = useWorkspaceStore((s) => s.selectedModel);
  const setSelectedModel = useWorkspaceStore((s) => s.setSelectedModel);
  const requireApproval = useWorkspaceStore((s) => s.requireApproval);
  const setRequireApproval = useWorkspaceStore((s) => s.setRequireApproval);
  const pendingApproval = useWorkspaceStore((s) => s.pendingApproval);
  const agentTasks = useWorkspaceStore((s) => s.agentTasks);

  const isBusy = agentStatus === "thinking" || agentStatus === "waiting_approval";

  function submitPrompt(text = prompt) {
    const clean = text.trim();
    if (!clean || isBusy) return;
    setPrompt("");
    onSendMessage(clean);
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 60);
  }

  function handleNewChat() {
    setMessages([]);
    clearTasks();
  }

  return (
    <div className="panel-container chat-root">
      <div className="panel-header">
        <div className="panel-header-left">
          <Sparkles size={15} className="accent-cyan" />
          <span className="panel-header-title">AI CODING ASSISTANT</span>
        </div>
        <div className="panel-header-actions">
          <label htmlFor="model-select" className="visually-hidden">
            Ollama Model
          </label>
          <select
            id="model-select"
            className="model-select"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            disabled={isBusy}
          >
            {models.length > 0 ? (
              models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))
            ) : (
              <>
                <option value="qwen3:8b">qwen3:8b</option>
                <option value="qwen2.5-coder:7b">qwen2.5-coder:7b</option>
                <option value="llama3.2:3b">llama3.2:3b</option>
              </>
            )}
          </select>
          <button
            type="button"
            className="icon-btn"
            onClick={handleNewChat}
            title="New conversation"
            aria-label="New conversation"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      <div className="chat-toolbar">
        <label className="approval-toggle" htmlFor="require-approval-cb">
          <input
            id="require-approval-cb"
            type="checkbox"
            checked={requireApproval}
            onChange={(e) => setRequireApproval(e.target.checked)}
          />
          <span>Approve risky tools (terminal / delete / git commit)</span>
        </label>
      </div>

      <div className="chat-messages">
        {messages.length === 0 ? (
          <div className="chat-welcome">
            <div className="welcome-orb">
              <Bot size={32} />
            </div>
            <h3>What are we building today?</h3>
            <p>
              Stormbreaker AI can inspect files, edit code, run tests, manage
              Git, and arrange your 3D studio.
            </p>
            <div className="starter-list">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="starter-btn"
                  onClick={() => submitPrompt(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={idx} className={`chat-bubble ${msg.role}`}>
              <div className="chat-bubble-meta">
                <span>{msg.role === "user" ? "You" : "Stormbreaker AI"}</span>
              </div>
              <pre className="chat-bubble-text">{msg.content}</pre>
            </div>
          ))
        )}

        {agentTasks.length > 0 && isBusy && (
          <div className="live-tool-feed" aria-live="polite">
            <div className="live-tool-head">
              <Wrench size={13} />
              <span>Latest Agent Action</span>
            </div>
            <code>
              {agentTasks[agentTasks.length - 1].tool}(
              {JSON.stringify(agentTasks[agentTasks.length - 1].args || {})})
            </code>
          </div>
        )}

        {pendingApproval && (
          <div className="approval-card" role="alert">
            <div className="approval-card-head">
              <ShieldAlert size={16} />
              <span>Approval Required: {pendingApproval.tool}</span>
            </div>
            <pre className="approval-args">
              {JSON.stringify(pendingApproval.args, null, 2)}
            </pre>
            <div className="approval-actions">
              <button
                type="button"
                className="btn-approve"
                onClick={() => onRespondApproval(pendingApproval.id, true)}
              >
                <Check size={14} /> Approve
              </button>
              <button
                type="button"
                className="btn-reject"
                onClick={() => onRespondApproval(pendingApproval.id, false)}
              >
                <X size={14} /> Reject
              </button>
            </div>
          </div>
        )}

        {agentStatus === "thinking" && !pendingApproval && (
          <div className="thinking-row" aria-live="polite">
            <Cpu size={14} />
            <span>Running local model & tool calls...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="chat-composer-wrap">
        <div className="chat-composer">
          <label htmlFor="chat-prompt-input" className="visually-hidden">
            Ask Stormbreaker AI
          </label>
          <textarea
            id="chat-prompt-input"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submitPrompt();
              }
            }}
            placeholder="Ask Stormbreaker AI to code, debug, or update the 3D scene..."
          />
          <button
            type="button"
            className="btn-send"
            onClick={() => submitPrompt()}
            disabled={isBusy || !prompt.trim()}
            aria-label="Send prompt"
          >
            <Send size={16} />
          </button>
        </div>
        <div className="composer-hint">
          Local Ollama · Enter to send · Shift + Enter for newline
        </div>
      </div>
    </div>
  );
}
