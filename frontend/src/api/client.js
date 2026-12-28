const API_BASE = "http://127.0.0.1:8000";
const WS_URL = "ws://127.0.0.1:8000/ws/agent";

export { API_BASE, WS_URL };

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => request("/api/health"),
  models: () => request("/api/models"),
  files: (subpath = "") =>
    request(`/api/files?subpath=${encodeURIComponent(subpath)}`),
  readFile: (path) =>
    request(`/api/file?path=${encodeURIComponent(path)}`),
  saveFile: (path, content) =>
    request("/api/file", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, content }),
    }),
  mkdir: (path) =>
    request("/api/mkdir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    }),
  deleteFile: (path) =>
    request(`/api/file?path=${encodeURIComponent(path)}`, {
      method: "DELETE",
    }),
  search: (q) => request(`/api/search?q=${encodeURIComponent(q)}`),
  runTerminal: (command, cwd = "") =>
    request("/api/terminal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command, cwd }),
    }),
  gitStatus: (projectPath = "") =>
    request(`/api/git/status?project_path=${encodeURIComponent(projectPath)}`),
  gitDiff: (projectPath = "", filePath = "") =>
    request(
      `/api/git/diff?project_path=${encodeURIComponent(projectPath)}&file_path=${encodeURIComponent(filePath)}`
    ),
  gitInit: (path = "") =>
    request("/api/git/init", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    }),
  gitCommit: (project_path = "", message = "Update via Stormbreaker AI") =>
    request("/api/git/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_path, message }),
    }),
  getScene: () => request("/api/scene"),
  resetScene: () => request("/api/scene/reset", { method: "POST" }),
};
