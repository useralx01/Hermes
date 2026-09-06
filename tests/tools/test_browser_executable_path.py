from unittest.mock import patch

from tools import browser_tool as bt


def test_edge_alias_resolves_the_installed_edge(monkeypatch):
    edge = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    monkeypatch.setattr(bt.sys, "platform", "win32")
    monkeypatch.setenv("PROGRAMFILES(X86)", r"C:\Program Files (x86)")
    monkeypatch.setattr(bt.shutil, "which", lambda _name: None)
    monkeypatch.setattr(bt.os.path, "isfile", lambda path: path == edge)

    with patch("hermes_cli.config.read_raw_config", return_value={"browser": {"executable_path": "edge"}}):
        assert bt._get_browser_executable_path() == edge


def test_browser_env_bridges_configured_executable_without_other_credentials(monkeypatch):
    edge = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    monkeypatch.setattr(
        "tools.environments.local.hermes_subprocess_env",
        lambda **_kwargs: {"PATH": "safe"},
    )
    monkeypatch.setattr(bt, "_get_browser_executable_path", lambda: edge)
    monkeypatch.setattr(bt, "_get_browser_profile_path", lambda: "")

    env = bt._build_browser_env()

    assert env == {"PATH": "safe", "AGENT_BROWSER_EXECUTABLE_PATH": edge}


def test_browser_env_bridges_isolated_persistent_profile(monkeypatch, tmp_path):
    profile = tmp_path / "work-browser"
    monkeypatch.setattr(
        "tools.environments.local.hermes_subprocess_env",
        lambda **_kwargs: {"PATH": "safe"},
    )
    monkeypatch.setattr(bt, "_get_browser_executable_path", lambda: "")
    monkeypatch.setattr(bt, "_get_browser_profile_path", lambda: str(profile))

    env = bt._build_browser_env()

    assert env == {"PATH": "safe", "AGENT_BROWSER_PROFILE": str(profile)}


def test_browser_profile_path_comes_from_config(monkeypatch, tmp_path):
    configured = tmp_path / "persistent-browser"
    with patch(
        "hermes_cli.config.read_raw_config",
        return_value={"browser": {"profile_path": str(configured)}},
    ):
        assert bt._get_browser_profile_path() == str(configured.resolve())


def test_chromium_check_accepts_configured_edge(monkeypatch):
    monkeypatch.setattr(bt, "_get_browser_executable_path", lambda: "C:/Edge/msedge.exe")
    monkeypatch.setattr(bt.os.path, "isfile", lambda path: path == "C:/Edge/msedge.exe")
    bt._cached_chromium_installed = None

    assert bt._chromium_installed() is True
