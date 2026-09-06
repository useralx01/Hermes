"""Deterministic per-turn compute routing for the primary Hermes profile."""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from hermes_constants import get_hermes_home

logger = logging.getLogger(__name__)

_HARD = re.compile(
    r"\b(build|implement|patch|fix|debug|refactor|code|coding|repository|repo|tests?|"
    r"deploy|security|exploit|malware|medical|legal|lawsuit|financial advice|trade|"
    r"proof|theorem|architecture|reverse engineer|benchmark|configure|install|update)\b",
    re.I,
)
_MEDIUM = re.compile(
    r"\b(analy[sz]e|compare|investigate|research|strategy|plan|design|creative|"
    r"evaluate|critic|reason|explain deeply|browser|computer|automate|workflow|"
    r"search|look up|find|open|download|upload|email|write|edit|file|terminal)\b",
    re.I,
)

_SPECIALIST_BROWSER_TOOLS = {"quality_escalate", "app_browser"}


def _config() -> dict[str, Any]:
    try:
        from hermes_cli.config import (
            load_config_readonly,
            read_raw_config_readonly,
            read_user_config_raw,
        )

        raw = read_raw_config_readonly() or {}
        cfg = (load_config_readonly() or {}).get("smart_routing", {})
        # Bot profiles live below <root>/profiles/<name>.  Unless a Bot has
        # explicitly overridden smart_routing, inherit the root routing core.
        # This keeps personalities/memory isolated without duplicating model
        # credentials and routing policy across every profile.
        home = get_hermes_home().resolve(strict=False)
        if "smart_routing" not in raw and home.parent.name.casefold() == "profiles":
            root_raw = read_user_config_raw(home.parent.parent / "config.yaml")
            inherited = root_raw.get("smart_routing", {})
            if isinstance(inherited, dict):
                cfg = inherited
        return cfg if isinstance(cfg, dict) else {}
    except Exception:
        return {}


def enabled() -> bool:
    return bool(_config().get("enabled", False))


def classify(query: str) -> str:
    """Choose the cheapest tier that should preserve output quality."""
    text = (query or "").strip()
    words = len(text.split())
    if not text:
        return "qwen"
    if re.search(r"\b(use gemma|gemma check|local second opinion)\b", text, re.I):
        return "gemma"
    if _HARD.search(text) or words > 450:
        return "sol"
    if _MEDIUM.search(text) or words > 90:
        return "sol"
    return "qwen"


def _routes() -> dict[str, dict[str, Any]]:
    cfg = _config()
    configured = cfg.get("routes")
    return configured if isinstance(configured, dict) else {}


def _entry(name: str) -> dict[str, Any] | None:
    raw = _routes().get(name)
    if not isinstance(raw, dict):
        return None
    provider = str(raw.get("provider") or "").strip()
    model = str(raw.get("model") or "").strip()
    if not provider or not model:
        return None
    return dict(raw)


def _tools_for(query: str, tier: str) -> set[str] | None:
    if tier == "qwen":
        return {"quality_escalate"}
    if tier != "gemma":
        return None
    text = query.casefold()
    names = {"quality_escalate"}
    if any(word in text for word in ("search", "research", "look up", "website", "web ")):
        names.update({"web_search", "web_extract"})
    if any(word in text for word in ("browser", "page", "click", "website", "download")):
        names.update({
            "browser_navigate", "browser_snapshot", "browser_click", "browser_type",
            "browser_scroll", "browser_back", "browser_press", "browser_get_images",
            "browser_vision", "browser_console", "browser_cdp", "browser_dialog",
        })
    if any(word in text for word in ("computer", "desktop", "screen", "app ")):
        names.add("computer_use")
    if any(word in text for word in ("file", "folder", "write", "edit", "terminal")):
        names.update({"read_file", "write_file", "patch", "search_files", "terminal", "process"})
    return names


def _log_decision(agent: Any, tier: str, query: str, activated: bool) -> None:
    try:
        path = get_hermes_home() / "logs" / "smart-routing.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        record = {
            "time": datetime.now(timezone.utc).isoformat(),
            "session_id": getattr(agent, "session_id", "") or "",
            "tier": tier,
            "activated": activated,
            "model": getattr(agent, "model", "") or "",
            "provider": getattr(agent, "provider", "") or "",
            "query_chars": len(query or ""),
        }
        with path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")
    except Exception:
        logger.debug("Could not record smart-routing decision", exc_info=True)


def route_turn(agent: Any, query: str) -> str:
    """Route this turn locally when appropriate, leaving Sol as primary."""
    if not enabled() or getattr(agent, "_delegate_depth", 0) > 0:
        return "off"
    cfg = _config()
    specialist = cfg.get("specialist")
    specialist = specialist if isinstance(specialist, dict) else {}
    specialist_enabled = bool(specialist.get("enabled", False))
    specialist_local_ready = bool(
        specialist_enabled and specialist.get("bootstrap_complete", False)
    )
    explicit_quality = bool(re.search(r"\b(use|switch to)\s+(sol|gpt)\b", query or "", re.I))
    # A dedicated app operator should not spend a frontier-model call merely
    # to choose routine clicks. It starts local and escalates from inside the
    # turn when the observed UI is unknown or evidence is insufficient.
    tier = "sol" if explicit_quality else ("qwen" if specialist_local_ready else classify(query))
    if specialist_enabled and not specialist_local_ready:
        tier = "sol"
    agent._smart_route_tier = tier
    # Tiny local turns should not pay the prefill cost of Hermes' entire tool
    # catalog. Medium/hard work retains the normal capability set.
    agent._smart_route_tool_names = (
        set(_SPECIALIST_BROWSER_TOOLS)
        if specialist_local_ready and tier == "qwen"
        else _tools_for(query, tier)
    )
    agent._smart_route_local_system = (
        str(specialist.get("system_prompt") or "").strip() or None
        if specialist_local_ready
        else None
    )
    agent._smart_app_specialist = specialist_local_ready
    selected = _entry(tier)
    if not selected:
        _log_decision(agent, tier, query, False)
        return "sol"

    current_provider = str(getattr(agent, "requested_provider", "") or getattr(agent, "provider", "")).casefold()
    current_model = str(getattr(agent, "model", "")).casefold()
    if (
        current_provider == str(selected.get("provider", "")).casefold()
        and current_model == str(selected.get("model", "")).casefold()
    ):
        _log_decision(agent, tier, query, False)
        return tier

    # Reuse Hermes' battle-tested fallback activation: it swaps clients,
    # transports, cache policy and reasoning state while retaining the real
    # primary snapshot so the next turn can restore Sol cleanly.
    # Never load Gemma beside resident PocketLM Qwen as an automatic fallback:
    # measured latency rose from 8.6s to 39s due to RAM contention. Local
    # abliterated Qwen is reserved for an explicit false-refusal escalation.
    fallback_order = ["qwen"] if tier == "sol" else ["sol"]
    agent._fallback_chain = [selected]
    agent._fallback_index = 0
    activated = bool(agent._try_activate_fallback())
    if activated:
        # Local tiers are execution accelerators, not long-chain deliberation
        # models.  Enforce this here so an old Bot profile cannot silently
        # re-enable Qwen's verbose reasoning and turn a 6s answer into 35s.
        if tier in {"qwen", "abliterated"}:
            agent.reasoning_config = {"enabled": False}
        agent._fallback_chain = [entry for name in fallback_order if (entry := _entry(name))]
        agent._fallback_index = 0
        # This is a planned route, not a provider failure. Suppress the normal
        # failover banner and show only the compute-route status above.
        agent._pending_fallback_notice = None
        try:
            suffix = "Qwen reserved" if tier == "sol" else "Sol reserved"
            agent._emit_status(f"Compute route: {tier} ({suffix})")
        except Exception:
            pass
    else:
        agent._smart_route_tier = "sol"
    _log_decision(agent, tier, query, activated)
    return tier if activated else "sol"


def escalate_to_sol(agent: Any, reason: str = "") -> dict[str, Any]:
    """Restore the quality model during a local turn."""
    tier = getattr(agent, "_smart_route_tier", "sol")
    if tier == "sol" or not getattr(agent, "_fallback_activated", False):
        return {"success": True, "done": True, "message": "Sol is already active."}
    reason_lower = reason.casefold()
    if any(word in reason_lower for word in ("refusal", "refuse", "policy", "censor")):
        abliterated = _entry("abliterated")
        sol = _entry("sol")
        if abliterated:
            agent._fallback_chain = [abliterated]
            agent._fallback_index = 0
            if agent._try_activate_fallback():
                agent.reasoning_config = {"enabled": False}
                agent._fallback_chain = [sol] if sol else []
                agent._fallback_index = 0
                agent._pending_fallback_notice = None
                agent._smart_route_tier = "abliterated"
                _log_decision(agent, "abliterated-escalation", reason, True)
                return {
                    "success": True,
                    "done": True,
                    "message": "False-refusal fallback activated. Re-evaluate and continue.",
                }

    # Other uncertainty goes directly to the quality model.
    restored = bool(agent._restore_primary_runtime())
    if not restored:
        return {
            "success": False,
            "error": "Sol could not be restored; continue with the configured fallback chain.",
        }
    agent._smart_route_tier = "sol"
    agent._smart_route_tool_names = None
    try:
        from agent.auxiliary_client import set_runtime_main

        set_runtime_main(
            agent.provider,
            agent.model,
            requested_provider=getattr(agent, "requested_provider", "") or "",
            base_url=getattr(agent, "base_url", "") or "",
            api_key=getattr(agent, "api_key", "") or "",
            api_mode=getattr(agent, "api_mode", "") or "",
            session_id=getattr(agent, "session_id", "") or "",
        )
    except Exception:
        pass
    _log_decision(agent, "sol-escalation", reason, True)
    return {
        "success": True,
        "done": True,
        "message": "Escalated to GPT-5.6 Sol. Re-evaluate the task and continue.",
    }
