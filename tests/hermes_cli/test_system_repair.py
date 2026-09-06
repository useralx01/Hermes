from unittest.mock import patch

from hermes_cli.system_repair import diagnose_system, repair_system


def test_repair_is_idempotent_and_keeps_existing_fallbacks():
    config = {
        "browser": {},
        "agent": {"reasoning_effort": "none", "reasoning_overrides": {}},
        "fallback_providers": [{"provider": "openrouter", "model": "backup/model"}],
    }

    repaired, changed = repair_system(config)
    repaired_again, changed_again = repair_system(repaired)

    assert repaired["browser"]["backend"] == "off"
    assert repaired["agent"]["reasoning_effort"] == "high"
    assert repaired["agent"]["reasoning_overrides"]["stealth/ox-alpha"] == "high"
    assert repaired["fallback_providers"][0]["model"] == "backup/model"
    assert repaired["fallback_providers"][1] == {
        "provider": "custom",
        "model": "qwen3.6-35b-a3b",
        "base_url": "http://127.0.0.1:8767/v1",
        "context_length": 65536,
    }
    assert changed
    assert repaired_again is repaired
    assert changed_again == []


def test_diagnose_reports_known_browser_and_openrouter_repairs():
    config = {"browser": {}, "agent": {"reasoning_effort": "none"}}

    with (
        patch("hermes_cli.system_repair._recent_log_text", return_value="429 stealth/ox-alpha"),
        patch("tools.browser_use_cli.is_browser_use_cli_mode", return_value=True),
        patch("tools.browser_use_cli.get_browser_backend", return_value="browser-use"),
        patch("hermes_cli.system_repair.sys.platform", "win32"),
    ):
        status = diagnose_system(config)

    assert status["ready"] is False
    assert status["browser"]["ready"] is False
    assert status["openrouter"]["recent_rate_limit"] is True
    assert {issue["code"] for issue in status["issues"]} == {
        "browser_blocked",
        "openrouter_reasoning",
        "openrouter_rate_limit",
    }


def test_diagnose_is_ready_after_repair():
    config, _ = repair_system({})

    with (
        patch("hermes_cli.system_repair._recent_log_text", return_value=""),
        patch("tools.browser_use_cli.is_browser_use_cli_mode", return_value=False),
        patch("tools.browser_use_cli.get_browser_backend", return_value="off"),
        patch("tools.browser_tool.check_browser_requirements", return_value=True),
        patch("hermes_cli.system_repair.agent_browser_chrome_executable", return_value="/chrome"),
    ):
        status = diagnose_system(config)

    assert status["ready"] is True
    assert status["issues"] == []
