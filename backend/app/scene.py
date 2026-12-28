"""Structured 3D workspace scene graph and deterministic scene-control tools."""

from __future__ import annotations

import copy
import uuid
from typing import Any

ALLOWED_OBJECT_TYPES = {"monitor", "panel", "box", "sphere", "cylinder", "holo_orb", "node"}


def create_default_scene() -> dict[str, Any]:
    """Return the initial lightweight 3D workstation layout."""
    return {
        "camera": {
            "position": [0.0, 2.7, 9.6],
            "target": [0.0, 0.2, -0.4],
        },
        "objects": [
            {
                "id": "center_monitor",
                "type": "monitor",
                "label": "Code Studio",
                "panel": "editor",
                "position": [0.0, 0.65, -0.6],
                "rotation": [0.0, 0.0, 0.0],
                "scale": [1.0, 1.0, 1.0],
                "color": "#22d3ee",
            },
            {
                "id": "left_monitor",
                "type": "monitor",
                "label": "Project Explorer",
                "panel": "explorer",
                "position": [-3.75, 0.45, 0.15],
                "rotation": [0.0, 0.38, 0.0],
                "scale": [0.95, 0.95, 1.0],
                "color": "#a78bfa",
            },
            {
                "id": "right_monitor",
                "type": "monitor",
                "label": "AI Agent Chat",
                "panel": "chat",
                "position": [3.75, 0.45, 0.15],
                "rotation": [0.0, -0.38, 0.0],
                "scale": [0.95, 0.95, 1.0],
                "color": "#34d399",
            },
            {
                "id": "terminal_panel",
                "type": "panel",
                "label": "Terminal & Git",
                "panel": "terminal",
                "position": [0.0, -0.92, 0.85],
                "rotation": [-0.35, 0.0, 0.0],
                "scale": [1.0, 1.0, 1.0],
                "color": "#38bdf8",
            },
            {
                "id": "agent_avatar",
                "type": "holo_orb",
                "label": "Stormbreaker Core",
                "panel": "chat",
                "position": [2.25, 1.85, -0.45],
                "rotation": [0.0, 0.0, 0.0],
                "scale": [0.55, 0.55, 0.55],
                "color": "#22d3ee",
            },
        ],
    }


def _vec3(values: Any, fallback: list[float], min_val: float = -20.0, max_val: float = 20.0) -> list[float]:
    if not isinstance(values, (list, tuple)) or len(values) != 3:
        return list(fallback)
    out = []
    for i, v in enumerate(values):
        try:
            num = float(v)
        except (TypeError, ValueError):
            num = fallback[i]
        out.append(max(min_val, min(max_val, round(num, 3))))
    return out


class SceneManager:
    """In-memory scene graph manager validated for safe AI tool calling."""

    def __init__(self) -> None:
        self.state: dict[str, Any] = create_default_scene()

    def get_state(self) -> dict[str, Any]:
        return copy.deepcopy(self.state)

    def sync_from_client(self, scene_state: dict[str, Any] | None) -> None:
        if isinstance(scene_state, dict) and isinstance(scene_state.get("objects"), list):
            self.state["objects"] = scene_state["objects"]
            if isinstance(scene_state.get("camera"), dict):
                self.state["camera"] = scene_state["camera"]

    def reset(self) -> dict[str, Any]:
        self.state = create_default_scene()
        return self.get_state()

    def spawn_object(
        self,
        obj_type: str = "box",
        position: list[float] | None = None,
        scale: list[float] | None = None,
        color: str = "#22d3ee",
        label: str = "Workspace Object",
        obj_id: str | None = None,
    ) -> dict[str, Any]:
        clean_type = obj_type if obj_type in ALLOWED_OBJECT_TYPES else "box"
        new_id = (obj_id or f"obj_{uuid.uuid4().hex[:6]}").strip()
        existing = self._find(new_id)
        if existing is not None:
            new_id = f"{new_id}_{uuid.uuid4().hex[:4]}"

        item = {
            "id": new_id,
            "type": clean_type,
            "label": (label or new_id)[:40],
            "panel": None,
            "position": _vec3(position, [0.0, 0.5, 0.5], -10.0, 10.0),
            "rotation": [0.0, 0.0, 0.0],
            "scale": _vec3(scale, [0.8, 0.8, 0.8], 0.15, 5.0),
            "color": str(color or "#22d3ee")[:24],
        }
        self.state["objects"].append(item)
        return {"action": "spawn_object", "object": item, "scene": self.get_state()}

    def move_object(self, obj_id: str, new_position: list[float]) -> dict[str, Any]:
        item = self._find(obj_id)
        if item is None:
            raise ValueError(f"Scene object '{obj_id}' not found.")
        item["position"] = _vec3(new_position, item["position"], -10.0, 10.0)
        return {"action": "move_object", "object": item, "scene": self.get_state()}

    def resize_object(self, obj_id: str, new_scale: list[float]) -> dict[str, Any]:
        item = self._find(obj_id)
        if item is None:
            raise ValueError(f"Scene object '{obj_id}' not found.")
        item["scale"] = _vec3(new_scale, item["scale"], 0.15, 5.0)
        return {"action": "resize_object", "object": item, "scene": self.get_state()}

    def change_object_color(self, obj_id: str, color: str) -> dict[str, Any]:
        item = self._find(obj_id)
        if item is None:
            raise ValueError(f"Scene object '{obj_id}' not found.")
        item["color"] = str(color or "#22d3ee")[:24]
        return {"action": "change_object_color", "object": item, "scene": self.get_state()}

    def remove_object(self, obj_id: str) -> dict[str, Any]:
        before = len(self.state["objects"])
        self.state["objects"] = [o for o in self.state["objects"] if o["id"] != obj_id]
        if len(self.state["objects"]) == before:
            raise ValueError(f"Scene object '{obj_id}' not found.")
        return {"action": "remove_object", "removed_id": obj_id, "scene": self.get_state()}

    def update_camera(
        self,
        target_position: list[float],
        look_at: list[float] | None = None,
    ) -> dict[str, Any]:
        self.state["camera"] = {
            "position": _vec3(target_position, [0.0, 2.7, 9.6], -18.0, 18.0),
            "target": _vec3(look_at, [0.0, 0.2, -0.4], -10.0, 10.0),
        }
        return {"action": "update_camera", "camera": self.state["camera"], "scene": self.get_state()}

    def focus_object(self, obj_id: str) -> dict[str, Any]:
        item = self._find(obj_id)
        if item is None:
            raise ValueError(f"Scene object '{obj_id}' not found.")
        px, py, pz = item["position"]
        self.state["camera"] = {
            "position": [round(px, 3), round(py + 0.65, 3), round(pz + 4.4, 3)],
            "target": [round(px, 3), round(py, 3), round(pz, 3)],
        }
        return {
            "action": "focus_object",
            "focused_id": obj_id,
            "panel": item.get("panel"),
            "camera": self.state["camera"],
            "scene": self.get_state(),
        }

    def clear_workspace(self) -> dict[str, Any]:
        self.state["objects"] = []
        return {"action": "clear_workspace", "scene": self.get_state()}

    def _find(self, obj_id: str) -> dict[str, Any] | None:
        for item in self.state["objects"]:
            if item["id"] == obj_id:
                return item
        return None


SCENE_MANAGER = SceneManager()
