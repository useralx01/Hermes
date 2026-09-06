"""Managed PocketLM runtime bridge.

PocketLM remains an independently updatable third-party runtime under
``HERMES_HOME/runtimes``.  Hermes owns its lifecycle through this narrow JSON
bridge instead of copying PocketLM implementation code into the agent.
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
import subprocess
import threading
from typing import Any
import urllib.request


POCKETLM_MODEL_ID = "qwen3.6-35b-a3b"
POCKETLM_ENDPOINT = "http://127.0.0.1:8767/v1"
POCKETLM_CONTEXT_SIZE = 65536
POCKETLM_PROVIDER = "pocketlm"
POCKETLM_BACKEND = "llama-cpp-gguf"

logger = logging.getLogger(__name__)
_START_LOCK = threading.Lock()


def hermes_root(home: str | Path | None = None) -> Path:
    """Return the shared Hermes root even when a named profile is active."""
    resolved = Path(home or os.environ.get("HERMES_HOME") or Path.home() / ".hermes").resolve()
    if resolved.parent.name.lower() == "profiles":
        return resolved.parent.parent
    return resolved


def pocketlm_paths(home: str | Path | None = None) -> dict[str, Path]:
    root = hermes_root(home)
    runtime = root / "runtimes" / "pocketlm"
    defaults = {
        "source": runtime / "source",
        "python": runtime / (".venv/Scripts/python.exe" if os.name == "nt" else ".venv/bin/python"),
    }
    # Installers may point at a portable checkout without baking its machine-
    # specific location into public source. Relative manifest values are
    # anchored to the managed runtime directory.
    manifest = runtime / "runtime.json"
    if manifest.is_file():
        try:
            payload = json.loads(manifest.read_text(encoding="utf-8"))
            for key in ("source", "python"):
                value = payload.get(key)
                if isinstance(value, str) and value.strip():
                    candidate = Path(value)
                    defaults[key] = candidate if candidate.is_absolute() else runtime / candidate
        except (OSError, ValueError, TypeError):
            logger.warning("Ignoring invalid PocketLM runtime manifest: %s", manifest)
    return {"runtime": runtime, **defaults}


def _runtime_version(source: Path) -> str | None:
    pyproject = source / "pyproject.toml"
    try:
        import tomllib

        payload = tomllib.loads(pyproject.read_text(encoding="utf-8"))
        return str(payload.get("project", {}).get("version") or "").strip() or None
    except (OSError, ValueError, TypeError):
        return None


def compatible_gguf_models(home: str | Path | None = None) -> list[str]:
    """Return validated runnable GGUF models from the managed registry.

    Native tensor/FP8 records are deliberately excluded: they are experimental
    and must never become an automatic interactive backend.
    """
    paths = pocketlm_paths(home)
    registry = paths["source"] / "state" / "registry" / "models.json"
    try:
        rows = json.loads(registry.read_text(encoding="utf-8")).get("models", [])
    except (OSError, ValueError, TypeError):
        return []

    compatible: list[str] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        if str(row.get("format_name") or "").strip().lower() != "gguf":
            continue
        if not row.get("validated") or not row.get("runnable"):
            continue
        model_id = str(row.get("model_id") or "").strip()
        if not model_id:
            continue
        candidates = list(row.get("artifact_paths") or [])
        source_path = row.get("source_path")
        if source_path:
            candidates.append(source_path)
        found = False
        for raw in candidates:
            candidate = Path(str(raw))
            if not candidate.is_absolute():
                candidate = paths["source"] / candidate
            if candidate.is_file() and candidate.suffix.lower() == ".gguf":
                found = True
                break
            if candidate.is_dir() and next(candidate.glob("*.gguf"), None) is not None:
                found = True
                break
        if found:
            compatible.append(model_id)
    return compatible


def is_managed_selection(provider: str, model: str, base_url: str = "", home: str | Path | None = None) -> bool:
    """Match only an explicit PocketLM provider or its exact managed endpoint."""
    provider_id = str(provider or "").strip().lower()
    endpoint = str(base_url or "").strip().rstrip("/")
    if provider_id != POCKETLM_PROVIDER and endpoint != POCKETLM_ENDPOINT:
        return False
    return str(model or "").strip() in compatible_gguf_models(home)


def _script(action: str) -> str:
    calls = {
        "status": f"build_gguf_backend_status({POCKETLM_MODEL_ID!r}).to_dict()",
        "start": (
            f"start_gguf_server({POCKETLM_MODEL_ID!r}, "
            f"n_ctx={POCKETLM_CONTEXT_SIZE}, n_threads=10).to_dict()"
        ),
        "stop": f"stop_gguf_server({POCKETLM_MODEL_ID!r}).to_dict()",
    }
    if action not in calls:
        raise ValueError(f"Unsupported PocketLM action: {action}")
    imports = (
        "from pcketlm.core.runtime.gguf_backend import "
        "build_gguf_backend_status,start_gguf_server,stop_gguf_server"
    )
    return f"import json; {imports}; print(json.dumps({calls[action]}, default=str))"


def _git_commit(source: Path) -> str | None:
    try:
        result = subprocess.run(
            ["git", "-C", str(source), "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except OSError:
        return None
    commit = result.stdout.strip()
    return commit if result.returncode == 0 and commit else None


def _git_dirty(source: Path) -> bool | None:
    try:
        result = subprocess.run(
            ["git", "-C", str(source), "status", "--porcelain"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except OSError:
        return None
    return bool(result.stdout.strip()) if result.returncode == 0 else None


def _isolated_runtime_env(paths: dict[str, Path]) -> dict[str, str]:
    """Build an environment that cannot import Hermes' own venv packages."""
    env = os.environ.copy()
    for name in ("PYTHONHOME", "PYTHONPATH", "__PYVENV_LAUNCHER__"):
        env.pop(name, None)
    runtime_venv = paths["python"].parent.parent
    env["VIRTUAL_ENV"] = str(runtime_venv)
    env["PATH"] = str(paths["python"].parent) + os.pathsep + env.get("PATH", "")
    return env


def pocketlm_action(action: str, home: str | Path | None = None) -> dict[str, Any]:
    """Inspect or control the managed runtime and return a stable UI payload."""
    paths = pocketlm_paths(home)
    base: dict[str, Any] = {
        "installed": paths["python"].is_file() and paths["source"].is_dir(),
        "managed": True,
        "model_id": POCKETLM_MODEL_ID,
        "endpoint": POCKETLM_ENDPOINT,
        "runtime_root": str(paths["runtime"]),
        "source_commit": _git_commit(paths["source"]) if paths["source"].is_dir() else None,
        "source_dirty": _git_dirty(paths["source"]) if paths["source"].is_dir() else None,
        "source_path": str(paths["source"]),
        "runtime_version": _runtime_version(paths["source"]),
        "backend": POCKETLM_BACKEND,
        "format": "gguf",
    }
    if not base["installed"]:
        return {
            **base,
            "ready": False,
            "running": False,
            "error": "PocketLM managed runtime is not installed.",
        }

    try:
        result = subprocess.run(
            [str(paths["python"]), "-c", _script(action)],
            cwd=str(paths["source"]),
            env=_isolated_runtime_env(paths),
            capture_output=True,
            text=True,
            timeout=90 if action == "start" else 20,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {**base, "ready": False, "running": False, "error": str(exc)}

    output = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    try:
        payload = json.loads(output[-1]) if output else {}
    except json.JSONDecodeError:
        payload = {}
    if result.returncode != 0 or not isinstance(payload, dict):
        detail = result.stderr.strip() or result.stdout.strip() or f"PocketLM exited with {result.returncode}."
        return {**base, "ready": False, "running": False, "error": detail[-2000:]}

    server = payload.get("llama_server", payload)
    if not isinstance(server, dict):
        server = {}
    return {
        **base,
        "ready": bool(server.get("ready")),
        "running": bool(server.get("running")),
        "pid": server.get("pid"),
        "working_set_bytes": server.get("working_set_bytes"),
        "summary": server.get("summary") or payload.get("summary"),
        "blockers": server.get("blockers") or payload.get("blockers") or [],
        "error": None,
    }


def ensure_pocketlm_ready(home: str | Path | None = None) -> dict[str, Any]:
    """Start PocketLM only when its local OpenAI endpoint is not healthy."""
    with _START_LOCK:
        try:
            with urllib.request.urlopen(f"{POCKETLM_ENDPOINT}/models", timeout=1) as response:
                payload = json.loads(response.read().decode("utf-8"))
                model_ids = {
                    str(item.get("id") or "")
                    for item in payload.get("data", [])
                    if isinstance(item, dict)
                }
                if POCKETLM_MODEL_ID in model_ids:
                    status = pocketlm_action("status", home)
                    return {**status, "ready": True, "running": True}
        except Exception:
            pass
        return pocketlm_action("start", home)


def resolve_managed_runtime(model: str, home: str | Path | None = None) -> dict[str, Any]:
    """Start and describe an explicitly selected compatible PocketLM model."""
    model_id = str(model or "").strip()
    compatible = compatible_gguf_models(home)
    if model_id not in compatible:
        raise RuntimeError(
            f"PocketLM model {model_id!r} is not a validated runnable GGUF model. "
            "Native FP8 models remain experimental and are not auto-selected."
        )
    status = ensure_pocketlm_ready(home)
    if not status.get("ready"):
        detail = status.get("error") or "; ".join(status.get("blockers") or [])
        raise RuntimeError(detail or "PocketLM GGUF backend failed to become ready")
    return {
        "provider": POCKETLM_PROVIDER,
        "api_mode": "chat_completions",
        "base_url": POCKETLM_ENDPOINT,
        "api_key": "pocketlm-local",
        "source": "managed-pocketlm",
        "backend": status.get("backend") or POCKETLM_BACKEND,
        "runtime_version": status.get("runtime_version"),
        "source_path": status.get("source_path"),
        "source_commit": status.get("source_commit"),
        "source_dirty": status.get("source_dirty"),
    }


def configured_as_fallback(config: dict[str, Any] | None = None) -> bool:
    """Return whether the active profile explicitly uses managed PocketLM."""
    if config is None:
        try:
            from hermes_cli.config import read_raw_config

            config = read_raw_config()
        except Exception:
            return False
    entries = config.get("fallback_providers") or []
    if isinstance(entries, dict):
        entries = [entries]
    legacy = config.get("fallback_model")
    if isinstance(legacy, dict):
        entries = [*entries, legacy]
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        if str(entry.get("base_url") or "").rstrip("/") == POCKETLM_ENDPOINT:
            return True
    return False


def run_pocketlm_watchdog(
    stop_event: threading.Event,
    home: str | Path | None = None,
    *,
    interval_seconds: float = 30.0,
) -> None:
    """Keep the configured local rescue model healthy while Hermes is open."""
    while not stop_event.is_set():
        status = ensure_pocketlm_ready(home)
        if not status.get("ready"):
            logger.warning("PocketLM rescue model is not ready: %s", status.get("error"))
        stop_event.wait(max(float(interval_seconds), 1.0))
