"""Workspace-scoped filesystem, search, git, and restricted command tools."""

from __future__ import annotations

import os
import shlex
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parents[2]
WORKSPACE = (ROOT_DIR / "Projects").resolve()
BACKUPS_DIR = (ROOT_DIR / "Backups").resolve()

WORKSPACE.mkdir(parents=True, exist_ok=True)
BACKUPS_DIR.mkdir(parents=True, exist_ok=True)

IGNORED_DIRS = {
    ".git",
    "node_modules",
    "venv",
    ".venv",
    "__pycache__",
    "dist",
    "build",
    ".pytest_cache",
}

ALLOWED_COMMANDS = {
    "python",
    "py",
    "pytest",
    "pip",
    "node",
    "npm",
    "npx",
    "git",
    "ruff",
    "black",
    "tsc",
    "vite",
}

DISALLOWED_TOKENS = {"&", "&&", "|", "||", ";", ">", ">>", "<", "$(", "`"}


def safe_path(relative_path: str = "") -> Path:
    """Resolve a relative path strictly inside WORKSPACE."""
    cleaned = (relative_path or "").strip().lstrip("/\\")
    target = (WORKSPACE / cleaned).resolve()
    if target != WORKSPACE and WORKSPACE not in target.parents:
        raise ValueError(f"Access denied: path '{relative_path}' escapes the Projects workspace.")
    return target


def to_workspace_rel(target: Path) -> str:
    """Convert an absolute path inside WORKSPACE to a forward-slash relative path."""
    if target == WORKSPACE:
        return ""
    return target.relative_to(WORKSPACE).as_posix()


def list_files_tree(subpath: str = "", max_depth: int = 5) -> list[dict[str, Any]]:
    """Return a nested tree of files and folders under WORKSPACE/subpath."""
    base = safe_path(subpath)
    if not base.exists():
        return []

    def walk(directory: Path, depth: int) -> list[dict[str, Any]]:
        if depth > max_depth:
            return []
        entries: list[dict[str, Any]] = []
        try:
            children = sorted(
                directory.iterdir(),
                key=lambda p: (not p.is_dir(), p.name.lower()),
            )
        except OSError:
            return entries

        for item in children:
            if item.name in IGNORED_DIRS:
                continue
            rel = to_workspace_rel(item)
            if item.is_dir():
                entries.append(
                    {
                        "name": item.name,
                        "path": rel,
                        "type": "directory",
                        "children": walk(item, depth + 1),
                    }
                )
            else:
                try:
                    size = item.stat().st_size
                except OSError:
                    size = 0
                entries.append(
                    {
                        "name": item.name,
                        "path": rel,
                        "type": "file",
                        "size": size,
                    }
                )
        return entries

    return walk(base, 0)


def read_project_file(
    path: str,
    start_line: int | None = None,
    end_line: int | None = None,
) -> dict[str, Any]:
    """Read a UTF-8 text file inside WORKSPACE, optionally sliced by 1-based line numbers."""
    target = safe_path(path)
    if not target.exists() or not target.is_file():
        raise FileNotFoundError(f"File not found: {path}")

    raw = target.read_text(encoding="utf-8", errors="replace")
    lines = raw.splitlines()
    total_lines = len(lines)

    if start_line is not None or end_line is not None:
        s = max(1, start_line or 1)
        e = min(total_lines, end_line or total_lines)
        sliced = "\n".join(lines[s - 1 : e])
        return {
            "path": to_workspace_rel(target),
            "content": sliced,
            "start_line": s,
            "end_line": e,
            "total_lines": total_lines,
        }

    return {
        "path": to_workspace_rel(target),
        "content": raw,
        "total_lines": total_lines,
    }


def write_project_file(path: str, content: str) -> dict[str, Any]:
    """Write a UTF-8 text file inside WORKSPACE, backing up an existing file first."""
    target = safe_path(path)
    if not to_workspace_rel(target):
        raise ValueError("Cannot overwrite the workspace root directory.")

    target.parent.mkdir(parents=True, exist_ok=True)
    backup_path = None
    if target.exists() and target.is_file():
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        backup_dest = BACKUPS_DIR / f"{stamp}_{target.name}"
        shutil.copy2(target, backup_dest)
        backup_path = str(backup_dest.name)

    target.write_text(content, encoding="utf-8")
    return {
        "status": "written",
        "path": to_workspace_rel(target),
        "bytes": len(content.encode("utf-8")),
        "backup": backup_path,
    }


def create_project_directory(path: str) -> dict[str, Any]:
    """Create a directory inside WORKSPACE."""
    target = safe_path(path)
    target.mkdir(parents=True, exist_ok=True)
    return {"status": "created", "path": to_workspace_rel(target)}


def delete_project_path(path: str) -> dict[str, Any]:
    """Delete a file or directory inside WORKSPACE."""
    target = safe_path(path)
    if target == WORKSPACE:
        raise ValueError("Cannot delete the Projects root directory.")
    if not target.exists():
        raise FileNotFoundError(f"Path not found: {path}")

    if target.is_dir():
        shutil.rmtree(target)
    else:
        target.unlink()
    return {"status": "deleted", "path": to_workspace_rel(target)}


def search_project_code(query: str, subpath: str = "", limit: int = 40) -> list[dict[str, Any]]:
    """Case-insensitive substring search across text files in WORKSPACE."""
    if not query.strip():
        return []
    base = safe_path(subpath)
    if not base.exists():
        return []

    needle = query.lower()
    matches: list[dict[str, Any]] = []

    for root, dirs, files in os.walk(base):
        dirs[:] = [d for d in dirs if d not in IGNORED_DIRS]
        for fname in files:
            fpath = Path(root) / fname
            try:
                if fpath.stat().st_size > 512_000:
                    continue
                text = fpath.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue

            for idx, line in enumerate(text.splitlines(), start=1):
                if needle in line.lower():
                    matches.append(
                        {
                            "path": to_workspace_rel(fpath),
                            "line": idx,
                            "text": line.strip()[:180],
                        }
                    )
                    if len(matches) >= limit:
                        return matches
    return matches


def _resolve_executable(cmd_name: str) -> str:
    """Resolve an allowed executable on Windows without shell=True."""
    lower = cmd_name.lower()
    if lower in {"npm", "npx"}:
        found = shutil.which(f"{lower}.cmd") or shutil.which(lower)
    else:
        found = shutil.which(cmd_name)
    return found or cmd_name


def run_restricted_command(command: str, cwd: str = "", timeout: int = 45) -> dict[str, Any]:
    """Execute an allowlisted development command safely inside WORKSPACE with shell=False."""
    raw = (command or "").strip()
    if not raw:
        raise ValueError("Command cannot be empty.")

    for bad in DISALLOWED_TOKENS:
        if bad in raw:
            raise ValueError(
                f"Command blocked: shell operator '{bad}' is not permitted in restricted mode."
            )

    try:
        tokens = shlex.split(raw, posix=False)
    except ValueError as exc:
        raise ValueError(f"Could not parse command: {exc}") from exc

    if not tokens:
        raise ValueError("Empty command.")

    exe = Path(tokens[0]).stem.lower()
    if exe not in ALLOWED_COMMANDS:
        raise ValueError(
            f"Command '{tokens[0]}' is not in the allowlist: {sorted(ALLOWED_COMMANDS)}"
        )

    work_dir = safe_path(cwd)
    if not work_dir.exists() or not work_dir.is_dir():
        raise FileNotFoundError(f"Working directory does not exist: {cwd or 'Projects'}")

    tokens[0] = _resolve_executable(tokens[0])

    try:
        proc = subprocess.run(
            tokens,
            cwd=str(work_dir),
            capture_output=True,
            text=True,
            shell=False,
            timeout=timeout,
            encoding="utf-8",
            errors="replace",
        )
        return {
            "command": raw,
            "cwd": to_workspace_rel(work_dir) or "Projects",
            "exit_code": proc.returncode,
            "stdout": proc.stdout[-8000:],
            "stderr": proc.stderr[-4000:],
        }
    except subprocess.TimeoutExpired:
        return {
            "command": raw,
            "cwd": to_workspace_rel(work_dir) or "Projects",
            "exit_code": -1,
            "stdout": "",
            "stderr": f"Command timed out after {timeout}s.",
        }


def _run_git(args: list[str], project_path: str = "") -> dict[str, Any]:
    """Run a git subcommand inside WORKSPACE/project_path with shell=False."""
    target_dir = safe_path(project_path)
    if not target_dir.exists() or not target_dir.is_dir():
        raise FileNotFoundError(f"Directory not found: {project_path or 'Projects'}")

    git_exe = shutil.which("git")
    if not git_exe:
        return {"ok": False, "exit_code": -1, "stdout": "", "stderr": "Git is not installed."}

    proc = subprocess.run(
        [git_exe, *args],
        cwd=str(target_dir),
        capture_output=True,
        text=True,
        shell=False,
        timeout=20,
        encoding="utf-8",
        errors="replace",
    )
    return {
        "ok": proc.returncode == 0,
        "exit_code": proc.returncode,
        "stdout": proc.stdout.strip(),
        "stderr": proc.stderr.strip(),
        "cwd": to_workspace_rel(target_dir) or "Projects",
    }


def git_status(project_path: str = "") -> dict[str, Any]:
    res = _run_git(["status", "--short", "--branch"], project_path)
    if not res["ok"] and "not a git repository" in res["stderr"].lower():
        return {"initialized": False, "branch": None, "changes": [], "raw": res["stderr"]}

    lines = [ln for ln in res["stdout"].splitlines() if ln.strip()]
    branch = lines[0].replace("## ", "") if lines and lines[0].startswith("## ") else "main"
    changes = []
    for ln in lines[1:] if lines and lines[0].startswith("## ") else lines:
        status_code = ln[:2].strip() or "M"
        file_part = ln[3:].strip()
        changes.append({"status": status_code, "path": file_part})
    return {
        "initialized": res["ok"],
        "branch": branch,
        "changes": changes,
        "raw": res["stdout"] or res["stderr"],
    }


def git_diff(project_path: str = "", file_path: str = "") -> dict[str, Any]:
    args = ["diff"]
    if file_path:
        args.append(file_path)
    res = _run_git(args, project_path)
    return {"diff": res["stdout"][:12000], "stderr": res["stderr"], "ok": res["ok"]}


def git_init(project_path: str = "") -> dict[str, Any]:
    return _run_git(["init"], project_path)


def git_commit(project_path: str = "", message: str = "Update via Stormbreaker AI") -> dict[str, Any]:
    add_res = _run_git(["add", "-A"], project_path)
    if not add_res["ok"]:
        return add_res
    commit_msg = (message or "Update via Stormbreaker AI").strip()
    return _run_git(["commit", "-m", commit_msg], project_path)
