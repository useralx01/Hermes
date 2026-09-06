"""Compact browser control surface for dedicated single-app profiles."""

from __future__ import annotations

import json
from typing import Any

from tools.registry import registry


APP_BROWSER_SCHEMA = {
    "name": "app_browser",
    "description": (
        "Operate the specialist app browser. Always snapshot before acting and "
        "snapshot again after any important change; an action result alone is not proof."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "operation": {
                "type": "string",
                "enum": [
                    "navigate", "snapshot", "click", "type", "select", "check",
                    "uncheck", "upload", "hover", "wait", "press", "scroll",
                    "back", "vision",
                ],
            },
            "url": {"type": "string", "description": "URL for navigate."},
            "ref": {"type": "string", "description": "Element ref from the latest snapshot."},
            "text": {"type": "string", "description": "Text for type."},
            "value": {"type": "string", "description": "Option value for select."},
            "path": {"type": "string", "description": "Absolute file path for upload."},
            "milliseconds": {"type": "integer", "description": "Delay for wait."},
            "key": {"type": "string", "description": "Key for press, such as Enter or Tab."},
            "direction": {"type": "string", "enum": ["up", "down"]},
            "full": {"type": "boolean", "description": "Request a full instead of compact snapshot."},
            "question": {"type": "string", "description": "Visual question for vision."},
            "annotate": {"type": "boolean", "description": "Label interactive elements in vision output."},
        },
        "required": ["operation"],
    },
}


def _specialist_browser_ready() -> bool:
    try:
        from hermes_cli.config import load_config_readonly
        from tools.browser_tool import check_browser_requirements

        cfg = load_config_readonly() or {}
        specialist = (cfg.get("smart_routing") or {}).get("specialist") or {}
        return bool(specialist.get("enabled", False)) and check_browser_requirements()
    except Exception:
        return False


def app_browser(args: dict[str, Any], *, task_id: str | None = None, user_task: str | None = None) -> str:
    from tools.browser_tool import (
        browser_back,
        browser_click,
        browser_navigate,
        browser_press,
        browser_scroll,
        browser_snapshot,
        browser_type,
        browser_vision,
        _last_session_key,
        _redact_browser_output,
        _run_browser_command,
    )

    operation = str(args.get("operation") or "").strip().lower()
    if operation == "navigate":
        return browser_navigate(str(args.get("url") or ""), task_id=task_id)
    if operation == "snapshot":
        return browser_snapshot(bool(args.get("full", False)), task_id=task_id, user_task=user_task)
    if operation == "click":
        return browser_click(str(args.get("ref") or ""), task_id=task_id)
    if operation == "type":
        return browser_type(str(args.get("ref") or ""), str(args.get("text") or ""), task_id=task_id)
    if operation in {"select", "check", "uncheck", "upload", "hover", "wait"}:
        command_args: list[str] = []
        if operation == "select":
            command_args = [str(args.get("ref") or ""), str(args.get("value") or "")]
        elif operation == "upload":
            command_args = [str(args.get("ref") or ""), str(args.get("path") or "")]
        elif operation == "wait":
            target = args.get("ref")
            command_args = [str(target if target else int(args.get("milliseconds") or 1000))]
        else:
            command_args = [str(args.get("ref") or "")]
        result = _run_browser_command(
            _last_session_key(task_id or "default"), operation, command_args
        )
        return json.dumps(_redact_browser_output(result), ensure_ascii=False)
    if operation == "press":
        return browser_press(str(args.get("key") or ""), task_id=task_id)
    if operation == "scroll":
        return browser_scroll(str(args.get("direction") or "down"), task_id=task_id)
    if operation == "back":
        return browser_back(task_id=task_id)
    if operation == "vision":
        return browser_vision(
            str(args.get("question") or "Describe the current page and visible state."),
            bool(args.get("annotate", False)),
            task_id=task_id,
        )
    return json.dumps({"success": False, "error": f"Unsupported operation: {operation}"})


registry.register(
    name="app_browser",
    toolset="browser",
    schema=APP_BROWSER_SCHEMA,
    handler=lambda args, **kw: app_browser(
        args,
        task_id=kw.get("task_id"),
        user_task=kw.get("user_task"),
    ),
    check_fn=_specialist_browser_ready,
    emoji="⚡",
)
