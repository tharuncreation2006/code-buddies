"""Stormbreaker AI autonomous coding & 3D workspace agent engine."""

from __future__ import annotations

import json
import os
import uuid
from typing import Any, Awaitable, Callable

from ollama import AsyncClient

from app.scene import SCENE_MANAGER
from app.tools import (
    WORKSPACE,
    create_project_directory,
    delete_project_path,
    git_commit,
    git_diff,
    git_status,
    list_files_tree,
    read_project_file,
    run_restricted_command,
    search_project_code,
    write_project_file,
)

DEFAULT_MODEL = "qwen3:8b"
OLLAMA_HOST = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434")
MAX_TOOL_ROUNDS = 10

RISKY_TOOLS = {"run_command", "delete_file", "git_commit", "clear_workspace"}
SCENE_TOOLS = {
    "spawn_object",
    "move_object",
    "resize_object",
    "change_object_color",
    "remove_object",
    "update_camera",
    "focus_object",
    "clear_workspace",
}
FILE_MUTATION_TOOLS = {"write_file", "create_directory", "delete_file"}

client = AsyncClient(host=OLLAMA_HOST)

SYSTEM_PROMPT = """You are Stormbreaker AI, an autonomous local software engineering assistant operating inside a 3D interactive coding workspace.

Capabilities:
- Explore project files and search code inside the Projects workspace.
- Read, create, and update source code files (for large files, inspect structure or read line slices instead of dumping everything).
- Run approved development commands (python, pytest, pip, node, npm, git) and inspect their output.
- Inspect Git status/diffs and create commits when asked.
- Inspect and organize the 3D coding workspace (spawn/move/resize/recolor objects, focus monitors, adjust camera).

Rules:
1. Always inspect the project before modifying existing code.
2. Make small, focused, verifiable changes.
3. Never claim a command or test succeeded unless tool output confirms exit_code == 0.
4. Only operate inside the assigned Projects workspace.
5. Clearly summarize what files were changed, commands run, and 3D workspace updates made."""

TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "list_files",
            "description": "List files and folders inside the Projects workspace or a subfolder.",
            "parameters": {
                "type": "object",
                "properties": {
                    "subpath": {
                        "type": "string",
                        "description": "Optional relative folder path inside Projects (e.g. 'demo-app').",
                    }
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": "Read a file inside Projects, optionally specifying start_line and end_line (1-based).",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative path inside Projects."},
                    "start_line": {"type": "integer", "description": "Optional 1-based start line."},
                    "end_line": {"type": "integer", "description": "Optional 1-based end line."},
                },
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "write_file",
            "description": "Create or overwrite a text file inside Projects.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative file path inside Projects."},
                    "content": {"type": "string", "description": "Full text content to write."},
                },
                "required": ["path", "content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_directory",
            "description": "Create a folder inside Projects.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative directory path inside Projects."},
                },
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "delete_file",
            "description": "Delete a file or directory inside Projects.",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "Relative path inside Projects to delete."},
                },
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_code",
            "description": "Search for a text query across files in Projects.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Text or symbol to search for."},
                    "subpath": {"type": "string", "description": "Optional subfolder inside Projects."},
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_command",
            "description": "Run an allowlisted command (python, pytest, pip, node, npm, git) inside Projects.",
            "parameters": {
                "type": "object",
                "properties": {
                    "command": {"type": "string", "description": "Command string, e.g. 'python main.py' or 'pytest'."},
                    "cwd": {"type": "string", "description": "Optional relative working folder inside Projects."},
                },
                "required": ["command"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "git_status",
            "description": "Check git status and current branch for a project folder.",
            "parameters": {
                "type": "object",
                "properties": {
                    "project_path": {"type": "string", "description": "Relative project folder inside Projects."},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "git_diff",
            "description": "Show git diff for a project folder or specific file.",
            "parameters": {
                "type": "object",
                "properties": {
                    "project_path": {"type": "string", "description": "Relative project folder inside Projects."},
                    "file_path": {"type": "string", "description": "Optional file inside project_path."},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "git_commit",
            "description": "Stage all changes and commit inside a project folder.",
            "parameters": {
                "type": "object",
                "properties": {
                    "project_path": {"type": "string", "description": "Relative project folder inside Projects."},
                    "message": {"type": "string", "description": "Commit message."},
                },
                "required": ["message"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_scene_state",
            "description": "Inspect all objects, monitors, and camera coordinates in the 3D workspace.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "spawn_object",
            "description": "Create a new 3D object in the workspace scene.",
            "parameters": {
                "type": "object",
                "properties": {
                    "type": {
                        "type": "string",
                        "description": "One of: box, sphere, cylinder, holo_orb, node, panel, monitor.",
                    },
                    "position": {
                        "type": "array",
                        "items": {"type": "number"},
                        "description": "[x, y, z] coordinates.",
                    },
                    "scale": {
                        "type": "array",
                        "items": {"type": "number"},
                        "description": "[sx, sy, sz] scale.",
                    },
                    "color": {"type": "string", "description": "Hex color string like '#22d3ee'."},
                    "label": {"type": "string", "description": "Short display label."},
                    "id": {"type": "string", "description": "Optional unique object id."},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "move_object",
            "description": "Move an existing 3D object in the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "Target object id."},
                    "new_position": {
                        "type": "array",
                        "items": {"type": "number"},
                        "description": "New [x, y, z] coordinates.",
                    },
                },
                "required": ["id", "new_position"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "resize_object",
            "description": "Resize an existing 3D object in the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "Target object id."},
                    "new_scale": {
                        "type": "array",
                        "items": {"type": "number"},
                        "description": "New [sx, sy, sz] scale.",
                    },
                },
                "required": ["id", "new_scale"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "change_object_color",
            "description": "Change the color of a 3D object in the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "Target object id."},
                    "color": {"type": "string", "description": "Hex color string like '#34d399'."},
                },
                "required": ["id", "color"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "remove_object",
            "description": "Remove a 3D object from the workspace.",
            "parameters": {
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "Target object id to remove."},
                },
                "required": ["id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_camera",
            "description": "Move the 3D workspace camera position and look-at target.",
            "parameters": {
                "type": "object",
                "properties": {
                    "target_position": {
                        "type": "array",
                        "items": {"type": "number"},
                        "description": "Camera [x, y, z] position.",
                    },
                    "look_at": {
                        "type": "array",
                        "items": {"type": "number"},
                        "description": "Look-at [x, y, z] coordinates.",
                    },
                },
                "required": ["target_position"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "focus_object",
            "description": "Focus the 3D camera onto a specific monitor or object id.",
            "parameters": {
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "Object id, e.g. 'center_monitor'."},
                },
                "required": ["id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "clear_workspace",
            "description": "Remove all 3D objects from the scene (destructive, asks approval).",
            "parameters": {"type": "object", "properties": {}},
        },
    },
]

EventCallback = Callable[[dict[str, Any]], Awaitable[None]]
ApprovalCallback = Callable[[str, str, dict[str, Any]], Awaitable[bool]]


def _parse_args(raw_args: Any) -> dict[str, Any]:
    if isinstance(raw_args, dict):
        return raw_args
    if isinstance(raw_args, str):
        try:
            parsed = json.loads(raw_args)
            return parsed if isinstance(parsed, dict) else {}
        except json.JSONDecodeError:
            return {}
    return {}


def execute_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Execute one deterministic workspace or 3D scene tool."""
    if name == "list_files":
        return {"files": list_files_tree(args.get("subpath", ""))}
    if name == "read_file":
        return read_project_file(
            args.get("path", ""),
            args.get("start_line"),
            args.get("end_line"),
        )
    if name == "write_file":
        return write_project_file(args.get("path", ""), args.get("content", ""))
    if name == "create_directory":
        return create_project_directory(args.get("path", ""))
    if name == "delete_file":
        return delete_project_path(args.get("path", ""))
    if name == "search_code":
        return {"matches": search_project_code(args.get("query", ""), args.get("subpath", ""))}
    if name == "run_command":
        return run_restricted_command(args.get("command", ""), args.get("cwd", ""))
    if name == "git_status":
        return git_status(args.get("project_path", ""))
    if name == "git_diff":
        return git_diff(args.get("project_path", ""), args.get("file_path", ""))
    if name == "git_commit":
        return git_commit(args.get("project_path", ""), args.get("message", ""))
    if name == "get_scene_state":
        return SCENE_MANAGER.get_state()
    if name == "spawn_object":
        return SCENE_MANAGER.spawn_object(
            obj_type=args.get("type", "box"),
            position=args.get("position"),
            scale=args.get("scale"),
            color=args.get("color", "#22d3ee"),
            label=args.get("label", "Workspace Object"),
            obj_id=args.get("id"),
        )
    if name == "move_object":
        return SCENE_MANAGER.move_object(args.get("id", ""), args.get("new_position", [0, 0, 0]))
    if name == "resize_object":
        return SCENE_MANAGER.resize_object(args.get("id", ""), args.get("new_scale", [1, 1, 1]))
    if name == "change_object_color":
        return SCENE_MANAGER.change_object_color(args.get("id", ""), args.get("color", "#22d3ee"))
    if name == "remove_object":
        return SCENE_MANAGER.remove_object(args.get("id", ""))
    if name == "update_camera":
        return SCENE_MANAGER.update_camera(args.get("target_position", [0, 2.7, 9.6]), args.get("look_at"))
    if name == "focus_object":
        return SCENE_MANAGER.focus_object(args.get("id", ""))
    if name == "clear_workspace":
        return SCENE_MANAGER.clear_workspace()
    raise ValueError(f"Unknown tool: {name}")


async def list_installed_models() -> list[dict[str, Any]]:
    """Query Ollama for installed local models."""
    resp = await client.list()
    raw_models = resp.get("models", []) if isinstance(resp, dict) else getattr(resp, "models", [])
    models: list[dict[str, Any]] = []
    for m in raw_models:
        if isinstance(m, dict):
            name = m.get("model") or m.get("name", "")
            size = m.get("size", 0)
        else:
            name = getattr(m, "model", None) or getattr(m, "name", "")
            size = getattr(m, "size", 0)
        if name:
            models.append({"name": name, "size": size})
    return models


async def chat_with_agent(
    history: list[dict[str, Any]],
    model: str = DEFAULT_MODEL,
    require_approval: bool = True,
    event_callback: EventCallback | None = None,
    approval_callback: ApprovalCallback | None = None,
) -> dict[str, Any]:
    """Run an iterative Ollama tool-calling loop with live event streaming."""

    async def emit(event: dict[str, Any]) -> None:
        if event_callback is not None:
            await event_callback(event)

    scene_summary = json.dumps(SCENE_MANAGER.get_state(), ensure_ascii=False)
    system_message = (
        f"{SYSTEM_PROMPT}\n\n"
        f"Active Projects root: {WORKSPACE}\n"
        f"Current 3D scene graph: {scene_summary}"
    )

    messages: list[dict[str, Any]] = [{"role": "system", "content": system_message}]
    for msg in history:
        role = msg.get("role", "user")
        content = msg.get("content", "")
        if role in {"user", "assistant"} and isinstance(content, str):
            messages.append({"role": role, "content": content})

    trace: list[dict[str, Any]] = []
    total_eval_tokens = 0
    active_model = model or DEFAULT_MODEL

    await emit({"type": "status", "status": "thinking", "model": active_model})

    for step in range(1, MAX_TOOL_ROUNDS + 1):
        try:
            response = await client.chat(
                model=active_model,
                messages=messages,
                tools=TOOLS,
            )
        except Exception as exc:
            err_msg = str(exc)
            # If the selected model lacks tool-calling support in Ollama, retry without tools
            if "does not support tools" in err_msg.lower():
                response = await client.chat(model=active_model, messages=messages)
            else:
                await emit({"type": "status", "status": "error", "detail": err_msg})
                raise

        resp_dict = response.model_dump() if hasattr(response, "model_dump") else dict(response)
        total_eval_tokens += int(resp_dict.get("eval_count") or 0)
        assistant_msg = resp_dict.get("message", {}) or {}
        tool_calls = assistant_msg.get("tool_calls") or []
        content_text = assistant_msg.get("content") or ""

        messages.append(assistant_msg)

        if not tool_calls:
            await emit(
                {
                    "type": "status",
                    "status": "idle",
                    "tokens": total_eval_tokens,
                    "model": active_model,
                }
            )
            return {
                "reply": content_text or "Task completed.",
                "trace": trace,
                "tokens": total_eval_tokens,
                "scene": SCENE_MANAGER.get_state(),
            }

        for tc in tool_calls:
            fn = tc.get("function") or {}
            tool_name = fn.get("name", "")
            tool_args = _parse_args(fn.get("arguments"))

            await emit(
                {
                    "type": "tool_call",
                    "step": step,
                    "tool": tool_name,
                    "args": tool_args,
                }
            )

            approved = True
            if require_approval and tool_name in RISKY_TOOLS and approval_callback is not None:
                req_id = uuid.uuid4().hex[:8]
                await emit({"type": "status", "status": "waiting_approval", "tool": tool_name})
                approved = await approval_callback(req_id, tool_name, tool_args)
                await emit({"type": "status", "status": "thinking", "model": active_model})

            if not approved:
                result: dict[str, Any] = {
                    "rejected": True,
                    "message": f"User rejected execution of '{tool_name}'. Ask or choose a safer approach.",
                }
            else:
                try:
                    result = execute_tool(tool_name, tool_args)
                except Exception as exc:
                    result = {"error": str(exc)}

            trace_entry = {"step": step, "tool": tool_name, "args": tool_args, "result": result}
            trace.append(trace_entry)

            await emit(
                {
                    "type": "tool_result",
                    "step": step,
                    "tool": tool_name,
                    "result": result,
                }
            )

            if tool_name in SCENE_TOOLS and "error" not in result and not result.get("rejected"):
                await emit({"type": "scene_event", "scene": result.get("scene", SCENE_MANAGER.get_state())})

            if tool_name in FILE_MUTATION_TOOLS and "error" not in result and not result.get("rejected"):
                await emit({"type": "files_changed"})

            if tool_name == "run_command" and "error" not in result and not result.get("rejected"):
                await emit({"type": "terminal_output", "output": result})

            messages.append(
                {
                    "role": "tool",
                    "content": json.dumps(result, ensure_ascii=False),
                }
            )

    await emit({"type": "status", "status": "idle", "tokens": total_eval_tokens, "model": active_model})
    return {
        "reply": "Reached maximum tool-calling iterations. Review the trace for completed actions.",
        "trace": trace,
        "tokens": total_eval_tokens,
        "scene": SCENE_MANAGER.get_state(),
    }
