"""Deterministic, zero-LLM repairs for common Hermes desktop failures."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from hermes_constants import get_hermes_home


POCKETLM_MODEL = "qwen3.6-35b-a3b"
POCKETLM_URL = "http://127.0.0.1:8767/v1"
POCKETLM_CONTEXT = 65_536
OX_ALPHA = "stealth/ox-alpha"


def agent_browser_chrome_executable() -> str | None:
    """Find the configured Edge/Chrome binary or agent-browser's managed build."""
    try:
        from tools.browser_tool import _get_browser_executable_path

        configured = _get_browser_executable_path()
        if configured:
            return configured
    except Exception:
        pass
    explicit = os.environ.get("AGENT_BROWSER_EXECUTABLE_PATH", "").strip()
    if explicit and Path(explicit).is_file():
        return explicit
    for name in ("msedge", "msedge.exe", "microsoft-edge", "chrome", "google-chrome", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            return found
    if sys.platform == "win32":
        for env_name in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
            root = os.environ.get(env_name)
            if root:
                edge = Path(root) / "Microsoft" / "Edge" / "Application" / "msedge.exe"
                if edge.is_file():
                    return str(edge)
                candidate = Path(root) / "Google" / "Chrome" / "Application" / "chrome.exe"
                if candidate.is_file():
                    return str(candidate)
    cache = Path.home() / ".agent-browser" / "browsers"
    try:
        for candidate in cache.glob("chrome-*/chrome.exe"):
            if candidate.is_file():
                return str(candidate)
        for candidate in cache.glob("chrome-*/chrome-win*/chrome.exe"):
            if candidate.is_file():
                return str(candidate)
    except OSError:
        pass
    return None


def ensure_browser_runtime() -> tuple[bool, str | None]:
    """Install agent-browser's managed build when no runnable browser exists."""
    existing = agent_browser_chrome_executable()
    if existing:
        return True, None
    try:
        from tools.browser_tool import (
            AGENT_BROWSER_NPX_SPEC,
            _build_browser_env,
            _find_agent_browser,
            _is_npx_agent_browser_sentinel,
            _resolve_npx_bin,
        )

        browser_cmd = _find_agent_browser(validate=False)
        if _is_npx_agent_browser_sentinel(browser_cmd):
            npx = _resolve_npx_bin()
            if not npx:
                return False, "npx is missing"
            command = [npx, "--ignore-scripts", "-y", AGENT_BROWSER_NPX_SPEC, "install"]
        else:
            command = [browser_cmd, "install"]
        creationflags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=600,
            env=_build_browser_env(),
            creationflags=creationflags,
        )
        if result.returncode != 0:
            detail = (result.stderr or result.stdout or "Browser install failed").strip()
            return False, detail[-500:]
    except Exception as exc:
        return False, str(exc)
    return (True, None) if agent_browser_chrome_executable() else (False, "Browser install finished but no executable was found")


def _recent_log_text(limit: int = 1_500_000) -> str:
    home = Path(get_hermes_home())
    roots = [home / "logs", home.parent / "logs", home.parent.parent / "logs"]
    local = os.environ.get("LOCALAPPDATA")
    if local:
        roots.append(Path(local) / "hermes" / "logs")

    chunks: list[str] = []
    seen: set[Path] = set()
    for root in roots:
        for name in ("agent.log", "errors.log", "gateway.log"):
            path = root / name
            try:
                resolved = path.resolve()
                if resolved in seen or not resolved.is_file():
                    continue
                seen.add(resolved)
                with resolved.open("rb") as handle:
                    size = handle.seek(0, 2)
                    handle.seek(max(0, size - limit))
                    chunks.append(handle.read().decode("utf-8", errors="replace"))
            except OSError:
                continue
    return "\n".join(chunks).lower()


def _is_local_fallback(entry: Any) -> bool:
    if not isinstance(entry, dict):
        return False
    return (
        str(entry.get("model") or "").strip().lower() == POCKETLM_MODEL
        and str(entry.get("base_url") or "").strip().rstrip("/").lower()
        == POCKETLM_URL.lower()
    )


def _fallback_entries(config: dict[str, Any]) -> list[dict[str, Any]]:
    raw = config.get("fallback_providers", [])
    if isinstance(raw, dict):
        return [raw]
    if isinstance(raw, list):
        return [row for row in raw if isinstance(row, dict)]
    return []


def diagnose_system(config: dict[str, Any]) -> dict[str, Any]:
    """Return fast health based on local state and known error signatures."""
    from tools.browser_tool import check_browser_requirements
    from tools.browser_use_cli import get_browser_backend, is_browser_use_cli_mode

    logs = _recent_log_text()
    browser_backend = get_browser_backend()
    browser_use = is_browser_use_cli_mode()
    # Browser Use's Windows Chrome attachment can stop at a user-approval
    # popup. The built-in Playwright path is isolated and fully automatic.
    browser_ready = (
        bool(check_browser_requirements()) and agent_browser_chrome_executable() is not None
        if not browser_use
        else sys.platform != "win32"
    )
    browser_detail = (
        "Chrome remote-control approval is blocking automation."
        if browser_use and sys.platform == "win32"
        else "Browser automation is ready."
        if browser_ready
        else "Browser engine or Chromium is unavailable."
    )

    agent = config.get("agent") if isinstance(config.get("agent"), dict) else {}
    overrides = agent.get("reasoning_overrides") if isinstance(agent.get("reasoning_overrides"), dict) else {}
    reasoning_fixed = (
        str(agent.get("reasoning_effort") or "").lower() not in {"", "none", "off", "false"}
        and str(overrides.get(OX_ALPHA) or "").lower() not in {"", "none", "off", "false"}
    )
    fallback_fixed = any(_is_local_fallback(row) for row in _fallback_entries(config))
    saw_reasoning = "reasoning is mandatory for this endpoint and cannot be disabled" in logs
    saw_rate_limit = "stealth/ox-alpha is temporarily rate-limited" in logs or (
        "stealth/ox-alpha" in logs and "429" in logs
    )

    issues: list[dict[str, Any]] = []
    if not browser_ready:
        issues.append({"code": "browser_blocked", "label": "Browser blocked", "detail": browser_detail, "repairable": True})
    if not reasoning_fixed:
        issues.append({"code": "openrouter_reasoning", "label": "OpenRouter reasoning can turn off", "detail": "Ox Alpha requires reasoning on every request.", "repairable": True})
    if not fallback_fixed:
        issues.append({"code": "openrouter_rate_limit", "label": "OpenRouter has no automatic backup", "detail": "Free Ox Alpha can return 429; local Qwen should take over.", "repairable": True})

    return {
        "ready": not issues,
        "issues": issues,
        "browser": {"ready": browser_ready, "backend": browser_backend or ("browser-use" if browser_use else "built-in"), "detail": browser_detail},
        "openrouter": {
            "ready": reasoning_fixed and fallback_fixed,
            "reasoning_protected": reasoning_fixed,
            "local_fallback": fallback_fixed,
            "recent_reasoning_error": saw_reasoning,
            "recent_rate_limit": saw_rate_limit,
        },
    }


def repair_system(config: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """Apply safe idempotent repairs and return the changed config + labels."""
    changed: list[str] = []
    browser = config.setdefault("browser", {})
    if not isinstance(browser, dict):
        browser = {}
        config["browser"] = browser
    if browser.get("backend") != "off":
        browser["backend"] = "off"
        changed.append("Switched browser to isolated Chromium")

    agent = config.setdefault("agent", {})
    if not isinstance(agent, dict):
        agent = {}
        config["agent"] = agent
    if str(agent.get("reasoning_effort") or "").lower() != "high":
        agent["reasoning_effort"] = "high"
        changed.append("Turned reasoning on")
    overrides = agent.setdefault("reasoning_overrides", {})
    if not isinstance(overrides, dict):
        overrides = {}
        agent["reasoning_overrides"] = overrides
    if str(overrides.get(OX_ALPHA) or "").lower() != "high":
        overrides[OX_ALPHA] = "high"
        changed.append("Locked Ox Alpha reasoning on")

    fallbacks = _fallback_entries(config)
    local_fallback = next((row for row in fallbacks if _is_local_fallback(row)), None)
    if local_fallback is None:
        fallbacks.append({
            "provider": "custom",
            "model": POCKETLM_MODEL,
            "base_url": POCKETLM_URL,
            "context_length": POCKETLM_CONTEXT,
        })
        config["fallback_providers"] = fallbacks
        changed.append("Added local Qwen fallback for OpenRouter errors")
    elif local_fallback.get("context_length") != POCKETLM_CONTEXT:
        local_fallback["context_length"] = POCKETLM_CONTEXT
        config["fallback_providers"] = fallbacks
        changed.append("Fixed local fallback context handling")

    return config, changed
