"""Stormbreaker AI FastAPI & WebSocket backend."""

from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.agent import DEFAULT_MODEL, chat_with_agent, list_installed_models
from app.scene import SCENE_MANAGER
from app.tools import (
    WORKSPACE,
    create_project_directory,
    delete_project_path,
    git_commit,
    git_diff,
    git_init,
    git_status,
    list_files_tree,
    read_project_file,
    run_restricted_command,
    search_project_code,
    write_project_file,
)

app = FastAPI(title="Stormbreaker AI API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)


class ChatRequest(BaseModel):
    history: list[dict[str, Any]]
    model: str = DEFAULT_MODEL
    require_approval: bool = False
    scene_state: dict[str, Any] | None = None


class SaveRequest(BaseModel):
    path: str
    content: str


class PathRequest(BaseModel):
    path: str


class TerminalRequest(BaseModel):
    command: str
    cwd: str = ""


class GitCommitRequest(BaseModel):
    project_path: str = ""
    message: str = "Update via Stormbreaker AI"


@app.get("/api/health")
async def health() -> dict[str, Any]:
    ollama_ok = False
    models: list[dict[str, Any]] = []
    ollama_error = None
    try:
        models = await list_installed_models()
        ollama_ok = True
    except Exception as exc:
        ollama_error = str(exc)

    return {
        "status": "running",
        "agent": "Stormbreaker AI",
        "workspace": str(WORKSPACE),
        "ollama_connected": ollama_ok,
        "ollama_error": ollama_error,
        "models": [m["name"] for m in models],
    }


@app.get("/api/models")
async def get_models() -> dict[str, Any]:
    try:
        installed = await list_installed_models()
        return {"connected": True, "models": installed, "default": DEFAULT_MODEL}
    except Exception as exc:
        return {"connected": False, "models": [], "default": DEFAULT_MODEL, "error": str(exc)}


@app.get("/api/files")
async def get_files(subpath: str = "") -> list[dict[str, Any]]:
    try:
        return list_files_tree(subpath)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/file")
async def get_file(path: str) -> dict[str, Any]:
    try:
        return read_project_file(path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/file")
async def save_file(req: SaveRequest) -> dict[str, Any]:
    try:
        return write_project_file(req.path, req.content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/mkdir")
async def mkdir(req: PathRequest) -> dict[str, Any]:
    try:
        return create_project_directory(req.path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/file")
async def remove_file(path: str) -> dict[str, Any]:
    try:
        return delete_project_path(path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/search")
async def search_files(q: str, subpath: str = "") -> dict[str, Any]:
    try:
        return {"matches": search_project_code(q, subpath)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/terminal")
async def run_terminal(req: TerminalRequest) -> dict[str, Any]:
    try:
        return run_restricted_command(req.command, req.cwd)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/git/status")
async def api_git_status(project_path: str = "") -> dict[str, Any]:
    try:
        return git_status(project_path)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/git/diff")
async def api_git_diff(project_path: str = "", file_path: str = "") -> dict[str, Any]:
    try:
        return git_diff(project_path, file_path)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/git/init")
async def api_git_init(req: PathRequest) -> dict[str, Any]:
    try:
        return git_init(req.path)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/git/commit")
async def api_git_commit(req: GitCommitRequest) -> dict[str, Any]:
    try:
        return git_commit(req.project_path, req.message)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/scene")
async def get_scene() -> dict[str, Any]:
    return SCENE_MANAGER.get_state()


@app.post("/api/scene/reset")
async def reset_scene() -> dict[str, Any]:
    return SCENE_MANAGER.reset()


@app.post("/api/chat")
async def api_chat(req: ChatRequest) -> dict[str, Any]:
    if req.scene_state:
        SCENE_MANAGER.sync_from_client(req.scene_state)
    try:
        return await chat_with_agent(
            history=req.history,
            model=req.model,
            require_approval=False,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Ollama agent error: {exc}") from exc


@app.websocket("/ws/agent")
async def ws_agent(websocket: WebSocket) -> None:
    await websocket.accept()
    pending_approvals: dict[str, asyncio.Future[bool]] = {}
    agent_task: asyncio.Task[None] | None = None

    async def send_event(payload: dict[str, Any]) -> None:
        await websocket.send_text(json.dumps(payload, ensure_ascii=False))

    async def request_approval(req_id: str, tool_name: str, args: dict[str, Any]) -> bool:
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[bool] = loop.create_future()
        pending_approvals[req_id] = fut
        await send_event(
            {
                "type": "approval_request",
                "id": req_id,
                "tool": tool_name,
                "args": args,
            }
        )
        try:
            return await asyncio.wait_for(fut, timeout=120.0)
        except asyncio.TimeoutError:
            return False
        finally:
            pending_approvals.pop(req_id, None)

    async def run_chat_job(data: dict[str, Any]) -> None:
        try:
            if data.get("scene_state"):
                SCENE_MANAGER.sync_from_client(data["scene_state"])
            result = await chat_with_agent(
                history=data.get("history", []),
                model=data.get("model", DEFAULT_MODEL),
                require_approval=bool(data.get("require_approval", True)),
                event_callback=send_event,
                approval_callback=request_approval,
            )
            await send_event({"type": "reply", **result})
        except Exception as exc:
            await send_event({"type": "error", "detail": str(exc)})

    try:
        await send_event({"type": "connected", "scene": SCENE_MANAGER.get_state()})
        while True:
            raw = await websocket.receive_text()
            msg = json.loads(raw)
            msg_type = msg.get("type")

            if msg_type == "approval_response":
                req_id = msg.get("id", "")
                fut = pending_approvals.get(req_id)
                if fut and not fut.done():
                    fut.set_result(bool(msg.get("approved", False)))
            elif msg_type == "chat":
                if agent_task and not agent_task.done():
                    await send_event({"type": "error", "detail": "Agent is already running a task."})
                    continue
                agent_task = asyncio.create_task(run_chat_job(msg))
            elif msg_type == "sync_scene":
                SCENE_MANAGER.sync_from_client(msg.get("scene_state"))
    except WebSocketDisconnect:
        for fut in pending_approvals.values():
            if not fut.done():
                fut.set_result(False)
        if agent_task and not agent_task.done():
            agent_task.cancel()
