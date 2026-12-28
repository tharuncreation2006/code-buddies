import { useState } from "react";
import {
  FileCode2,
  Folder,
  FolderOpen,
  FilePlus2,
  FolderPlus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api } from "../api/client";
import { useWorkspaceStore } from "../store/workspaceStore";

function TreeNode({ item, level, activeTabPath, onOpenFile, onDeletePath }) {
  const [expanded, setExpanded] = useState(level < 2);
  const isDir = item.type === "directory";
  const isActive = activeTabPath === item.path;

  return (
    <div>
      <div
        className={`tree-row ${isActive ? "active" : ""}`}
        style={{ paddingLeft: `${10 + level * 14}px` }}
      >
        <button
          type="button"
          className="tree-item-btn"
          onClick={() => (isDir ? setExpanded((v) => !v) : onOpenFile(item.path))}
        >
          {isDir ? (
            expanded ? (
              <FolderOpen size={15} className="icon-folder" />
            ) : (
              <Folder size={15} className="icon-folder" />
            )
          ) : (
            <FileCode2 size={15} className="icon-file" />
          )}
          <span className="tree-name">{item.name}</span>
        </button>
        <button
          type="button"
          className="tree-del-btn"
          onClick={() => onDeletePath(item.path)}
          aria-label={`Delete ${item.name}`}
          title={`Delete ${item.path}`}
        >
          <Trash2 size={13} />
        </button>
      </div>
      {isDir && expanded && item.children && (
        <div>
          {item.children.map((child) => (
            <TreeNode
              key={child.path}
              item={child}
              level={level + 1}
              activeTabPath={activeTabPath}
              onOpenFile={onOpenFile}
              onDeletePath={onDeletePath}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ProjectExplorer({ onRefreshFiles }) {
  const fileTree = useWorkspaceStore((s) => s.fileTree);
  const activeTabPath = useWorkspaceStore((s) => s.activeTabPath);
  const openFileTab = useWorkspaceStore((s) => s.openFileTab);
  const appendTerminal = useWorkspaceStore((s) => s.appendTerminal);

  const [newPath, setNewPath] = useState("");
  const [createMode, setCreateMode] = useState(null); // null | "file" | "folder"

  async function handleOpenFile(path) {
    try {
      const data = await api.readFile(path);
      openFileTab(data.path, data.content);
    } catch (err) {
      appendTerminal({ type: "error", text: `Open error: ${err.message}` });
    }
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    const trimmed = newPath.trim();
    if (!trimmed) return;
    try {
      if (createMode === "folder") {
        await api.mkdir(trimmed);
      } else {
        await api.saveFile(trimmed, "");
        openFileTab(trimmed, "");
      }
      setNewPath("");
      setCreateMode(null);
      await onRefreshFiles();
    } catch (err) {
      appendTerminal({ type: "error", text: `Create failed: ${err.message}` });
    }
  }

  async function handleDelete(path) {
    if (!window.confirm(`Delete '${path}' from Projects?`)) return;
    try {
      await api.deleteFile(path);
      await onRefreshFiles();
      appendTerminal({ type: "info", text: `Deleted: ${path}` });
    } catch (err) {
      appendTerminal({ type: "error", text: `Delete failed: ${err.message}` });
    }
  }

  return (
    <div className="panel-container">
      <div className="panel-header">
        <span className="panel-header-title">PROJECT EXPLORER</span>
        <div className="panel-header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setCreateMode(createMode === "file" ? null : "file")}
            aria-label="New file"
            title="New file"
          >
            <FilePlus2 size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setCreateMode(createMode === "folder" ? null : "folder")}
            aria-label="New folder"
            title="New folder"
          >
            <FolderPlus size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onRefreshFiles}
            aria-label="Refresh files"
            title="Refresh files"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {createMode && (
        <form className="inline-create-form" onSubmit={handleCreateSubmit}>
          <label htmlFor="new-path-input" className="visually-hidden">
            New {createMode} path
          </label>
          <input
            id="new-path-input"
            type="text"
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder={
              createMode === "folder" ? "my-app/src" : "my-app/app.py"
            }
            autoFocus
          />
          <button type="submit" className="btn-xs-primary">
            Create
          </button>
        </form>
      )}

      <div className="explorer-list">
        {fileTree.length === 0 ? (
          <div className="empty-state">
            No files in <code>Projects/</code> yet.
          </div>
        ) : (
          fileTree.map((item) => (
            <TreeNode
              key={item.path}
              item={item}
              level={0}
              activeTabPath={activeTabPath}
              onOpenFile={handleOpenFile}
              onDeletePath={handleDelete}
            />
          ))
        )}
      </div>
    </div>
  );
}
