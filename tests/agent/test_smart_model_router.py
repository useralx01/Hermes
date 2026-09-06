from types import SimpleNamespace
from agent import smart_model_router as router
from hermes_cli import config as hermes_config


def test_classifier_uses_qwen_only_for_small_safe_turns():
    assert router.classify("Explain this word briefly") == "qwen"
    assert router.classify("Research and compare current model APIs") == "sol"
    assert router.classify("Build, test, and debug this application") == "sol"


def test_gemma_is_explicit_not_automatic():
    assert router.classify("Analyze this complicated argument") == "sol"
    assert router.classify("Use Gemma for a local second opinion") == "gemma"


def test_bot_profile_inherits_root_smart_routing(monkeypatch, tmp_path):
    profile_home = tmp_path / "profiles" / "helper"
    root_route = {"enabled": True, "routes": {"qwen": {"provider": "custom", "model": "qwen"}}}
    monkeypatch.setattr(router, "get_hermes_home", lambda: profile_home)
    monkeypatch.setattr(hermes_config, "read_raw_config_readonly", lambda: {"model": {"default": "other"}})
    monkeypatch.setattr(hermes_config, "load_config_readonly", lambda: {"smart_routing": {"enabled": False}})
    monkeypatch.setattr(
        hermes_config,
        "read_user_config_raw",
        lambda path: {"smart_routing": root_route} if path == tmp_path / "config.yaml" else {},
    )

    assert router._config() == root_route


def test_route_turn_uses_planned_local_route_without_failure_banner(monkeypatch):
    cfg = {
        "enabled": True,
        "routes": {
            "qwen": {"provider": "custom", "model": "qwen", "base_url": "http://local/v1"},
            "sol": {"provider": "openai-codex", "model": "gpt-5.6-sol"},
        },
    }
    monkeypatch.setattr(router, "_config", lambda: cfg)
    monkeypatch.setattr(router, "_log_decision", lambda *args: None)
    agent = SimpleNamespace(
        _delegate_depth=0,
        _fallback_chain=[],
        _fallback_index=0,
        _pending_fallback_notice="provider failed",
        session_id="s",
        model="gpt-5.6-sol",
        provider="openai-codex",
        _emit_status=lambda _message: None,
    )

    def activate():
        agent.model = agent._fallback_chain[agent._fallback_index]["model"]
        agent.provider = agent._fallback_chain[agent._fallback_index]["provider"]
        agent._fallback_index += 1
        agent._fallback_activated = True
        return True

    agent._try_activate_fallback = activate

    assert router.route_turn(agent, "hello there") == "qwen"
    assert agent.model == "qwen"
    assert agent._pending_fallback_notice is None
    assert agent._smart_route_tool_names == {"quality_escalate"}
    assert agent.reasoning_config == {"enabled": False}
    assert agent._fallback_chain == [cfg["routes"]["sol"]]


def test_hard_turn_keeps_sol_and_full_tools(monkeypatch):
    monkeypatch.setattr(router, "_config", lambda: {"enabled": True, "routes": {}})
    monkeypatch.setattr(router, "_log_decision", lambda *args: None)
    agent = SimpleNamespace(_delegate_depth=0, session_id="s", model="gpt-5.6-sol", provider="openai-codex")

    assert router.route_turn(agent, "Implement and test the production fix") == "sol"
    assert agent._smart_route_tool_names is None


def test_hard_turn_from_model_bot_routes_to_sol(monkeypatch):
    cfg = {
        "enabled": True,
        "routes": {
            "qwen": {"provider": "custom", "model": "qwen"},
            "sol": {"provider": "openai-codex", "model": "gpt-5.6-sol"},
        },
    }
    monkeypatch.setattr(router, "_config", lambda: cfg)
    monkeypatch.setattr(router, "_log_decision", lambda *args: None)
    agent = SimpleNamespace(
        _delegate_depth=0,
        _fallback_chain=[],
        _fallback_index=0,
        _pending_fallback_notice=None,
        session_id="s",
        model="some-profile-model",
        provider="openrouter",
        requested_provider="openrouter",
        _emit_status=lambda _message: None,
    )

    def activate():
        selected = agent._fallback_chain[agent._fallback_index]
        agent.model = selected["model"]
        agent.provider = selected["provider"]
        agent.requested_provider = selected["provider"]
        agent._fallback_index += 1
        agent._fallback_activated = True
        return True

    agent._try_activate_fallback = activate

    assert router.route_turn(agent, "Implement and test the production fix") == "sol"
    assert agent.model == "gpt-5.6-sol"
    assert agent._smart_route_tool_names is None
    assert agent._fallback_chain == [cfg["routes"]["qwen"]]


def test_app_specialist_starts_local_with_only_browser_tools(monkeypatch):
    cfg = {
        "enabled": True,
        "specialist": {
            "enabled": True,
            "bootstrap_complete": True,
            "system_prompt": "Operate Engomo and verify every mutation.",
        },
        "routes": {
            "qwen": {"provider": "custom", "model": "qwen"},
            "sol": {"provider": "openai-codex", "model": "gpt-5.6-sol"},
        },
    }
    monkeypatch.setattr(router, "_config", lambda: cfg)
    monkeypatch.setattr(router, "_log_decision", lambda *args: None)
    agent = SimpleNamespace(
        _delegate_depth=0,
        _fallback_chain=[],
        _fallback_index=0,
        _pending_fallback_notice=None,
        session_id="s",
        model="gpt-5.6-sol",
        provider="openai-codex",
        requested_provider="openai-codex",
        _emit_status=lambda _message: None,
    )

    def activate():
        selected = agent._fallback_chain[agent._fallback_index]
        agent.model = selected["model"]
        agent.provider = selected["provider"]
        agent.requested_provider = selected["provider"]
        agent._fallback_index += 1
        agent._fallback_activated = True
        return True

    agent._try_activate_fallback = activate

    assert router.route_turn(agent, "Open Engomo and update the customer") == "qwen"
    assert agent._smart_route_local_system == "Operate Engomo and verify every mutation."
    assert agent._smart_route_tool_names == router._SPECIALIST_BROWSER_TOOLS
    assert "terminal" not in agent._smart_route_tool_names


def test_app_specialist_allows_explicit_sol_request(monkeypatch):
    cfg = {
        "enabled": True,
        "specialist": {"enabled": True, "bootstrap_complete": True},
        "routes": {"sol": {"provider": "openai-codex", "model": "gpt-5.6-sol"}},
    }
    monkeypatch.setattr(router, "_config", lambda: cfg)
    monkeypatch.setattr(router, "_log_decision", lambda *args: None)
    agent = SimpleNamespace(
        _delegate_depth=0,
        session_id="s",
        model="gpt-5.6-sol",
        provider="openai-codex",
        requested_provider="openai-codex",
    )

    assert router.route_turn(agent, "Use Sol to inspect this unfamiliar screen") == "sol"
    assert agent._smart_route_tool_names is None


def test_unmapped_app_specialist_stays_on_sol(monkeypatch):
    cfg = {
        "enabled": True,
        "specialist": {"enabled": True, "bootstrap_complete": False},
        "routes": {
            "qwen": {"provider": "custom", "model": "qwen"},
            "sol": {"provider": "openai-codex", "model": "gpt-5.6-sol"},
        },
    }
    monkeypatch.setattr(router, "_config", lambda: cfg)
    monkeypatch.setattr(router, "_log_decision", lambda *args: None)
    agent = SimpleNamespace(
        _delegate_depth=0,
        session_id="s",
        model="gpt-5.6-sol",
        provider="openai-codex",
        requested_provider="openai-codex",
    )

    assert router.route_turn(agent, "Open Engomo and update the customer") == "sol"
    assert agent._smart_route_tool_names is None
    assert agent._smart_app_specialist is False
