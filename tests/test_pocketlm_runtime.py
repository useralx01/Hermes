import json
from pathlib import Path
from types import SimpleNamespace

from hermes_cli import pocketlm_runtime


def test_pocketlm_paths_escape_named_profile(tmp_path: Path) -> None:
    paths = pocketlm_runtime.pocketlm_paths(tmp_path / "profiles" / "first")

    assert paths["runtime"] == tmp_path / "runtimes" / "pocketlm"


def test_pocketlm_status_normalizes_backend_payload(tmp_path: Path, monkeypatch) -> None:
    paths = pocketlm_runtime.pocketlm_paths(tmp_path)
    paths["python"].parent.mkdir(parents=True)
    paths["python"].touch()
    paths["source"].mkdir(parents=True)
    payload = {
        "summary": "backend ready",
        "llama_server": {
            "ready": True,
            "running": True,
            "pid": 42,
            "working_set_bytes": 1024,
            "summary": "loaded",
        },
    }

    def fake_run(command, **kwargs):
        if command[0] == "git":
            return SimpleNamespace(returncode=0, stdout="abc123\n", stderr="")
        return SimpleNamespace(returncode=0, stdout=json.dumps(payload), stderr="")

    monkeypatch.setattr(pocketlm_runtime.subprocess, "run", fake_run)

    status = pocketlm_runtime.pocketlm_action("status", tmp_path)

    assert status["installed"] is True
    assert status["managed"] is True
    assert status["ready"] is True
    assert status["running"] is True
    assert status["pid"] == 42
    assert status["endpoint"].endswith(":8767/v1")
    assert status["source_commit"] == "abc123"


def test_pocketlm_action_isolates_runtime_from_parent_python(tmp_path: Path, monkeypatch) -> None:
    paths = pocketlm_runtime.pocketlm_paths(tmp_path)
    paths["python"].parent.mkdir(parents=True)
    paths["python"].touch()
    paths["source"].mkdir(parents=True)
    seen = {}

    def fake_run(command, **kwargs):
        if command[0] == "git":
            return SimpleNamespace(returncode=0, stdout="abc123\n", stderr="")
        seen.update(kwargs["env"])
        return SimpleNamespace(
            returncode=0,
            stdout=json.dumps({"ready": True, "running": True}),
            stderr="",
        )

    monkeypatch.setenv("PYTHONPATH", "wrong-python-packages")
    monkeypatch.setenv("PYTHONHOME", "wrong-python-home")
    monkeypatch.setattr(pocketlm_runtime.subprocess, "run", fake_run)

    status = pocketlm_runtime.pocketlm_action("start", tmp_path)

    assert status["ready"] is True
    assert "PYTHONPATH" not in seen
    assert "PYTHONHOME" not in seen
    assert seen["VIRTUAL_ENV"] == str(paths["python"].parent.parent)


def test_pocketlm_action_rejects_unknown_action() -> None:
    try:
        pocketlm_runtime._script("delete")
    except ValueError as exc:
        assert "Unsupported PocketLM action" in str(exc)
    else:
        raise AssertionError("unknown actions must be rejected")


def test_ensure_pocketlm_ready_starts_only_when_health_is_down(monkeypatch) -> None:
    def health_down(*args, **kwargs):
        raise OSError("down")

    monkeypatch.setattr(pocketlm_runtime.urllib.request, "urlopen", health_down)
    monkeypatch.setattr(
        pocketlm_runtime,
        "pocketlm_action",
        lambda action, home=None: {"ready": True, "running": True, "action": action},
    )

    status = pocketlm_runtime.ensure_pocketlm_ready()

    assert status == {"ready": True, "running": True, "action": "start"}


def test_configured_as_fallback_matches_only_managed_endpoint() -> None:
    assert pocketlm_runtime.configured_as_fallback(
        {
            "fallback_providers": [
                {
                    "provider": "custom",
                    "model": "qwen3.6-35b-a3b",
                    "base_url": "http://127.0.0.1:8767/v1/",
                }
            ]
        }
    )
    assert not pocketlm_runtime.configured_as_fallback(
        {"fallback_providers": [{"provider": "openrouter", "model": "openrouter/free"}]}
    )


def test_watchdog_restarts_until_stopped(monkeypatch) -> None:
    calls = []
    stop = pocketlm_runtime.threading.Event()

    def fake_ensure(home=None):
        calls.append(home)
        if len(calls) == 2:
            stop.set()
        return {"ready": True}

    monkeypatch.setattr(pocketlm_runtime, "ensure_pocketlm_ready", fake_ensure)

    pocketlm_runtime.run_pocketlm_watchdog(
        stop,
        "test-home",
        interval_seconds=0,
    )

    assert calls == ["test-home", "test-home"]


def _write_synthetic_gguf_runtime(tmp_path: Path) -> None:
    paths = pocketlm_runtime.pocketlm_paths(tmp_path)
    paths["python"].parent.mkdir(parents=True)
    paths["python"].touch()
    model_dir = paths["source"] / "models" / "synthetic" / "original"
    model_dir.mkdir(parents=True)
    (model_dir / "model.gguf").touch()
    registry = paths["source"] / "state" / "registry" / "models.json"
    registry.parent.mkdir(parents=True)
    registry.write_text(json.dumps({"models": [
        {
            "model_id": "synthetic-gguf",
            "format_name": "gguf",
            "validated": True,
            "runnable": True,
            "source_path": "models/synthetic/original",
            "artifact_paths": ["models/synthetic/original/model.gguf"],
        },
        {
            "model_id": "synthetic-fp8",
            "format_name": "safetensors-sharded",
            "validated": True,
            "runnable": True,
            "source_path": "models/native/original",
        },
    ]}), encoding="utf-8")


def test_compatible_models_are_format_and_capability_gated(tmp_path: Path) -> None:
    _write_synthetic_gguf_runtime(tmp_path)

    assert pocketlm_runtime.compatible_gguf_models(tmp_path) == ["synthetic-gguf"]
    assert pocketlm_runtime.is_managed_selection(
        "pocketlm", "synthetic-gguf", home=tmp_path
    )
    assert not pocketlm_runtime.is_managed_selection(
        "openai-codex", "synthetic-gguf", home=tmp_path
    )
    assert not pocketlm_runtime.is_managed_selection(
        "pocketlm", "synthetic-fp8", home=tmp_path
    )


def test_resolve_managed_runtime_reports_exact_backend(tmp_path: Path, monkeypatch) -> None:
    _write_synthetic_gguf_runtime(tmp_path)
    monkeypatch.setattr(
        pocketlm_runtime,
        "ensure_pocketlm_ready",
        lambda home=None: {
            "ready": True,
            "backend": "llama-cpp-gguf",
            "runtime_version": "1.2.3",
            "source_path": "portable/source",
            "source_commit": "abc123",
        },
    )

    runtime = pocketlm_runtime.resolve_managed_runtime("synthetic-gguf", tmp_path)

    assert runtime["provider"] == "pocketlm"
    assert runtime["base_url"] == pocketlm_runtime.POCKETLM_ENDPOINT
    assert runtime["source"] == "managed-pocketlm"
    assert runtime["backend"] == "llama-cpp-gguf"
    assert runtime["runtime_version"] == "1.2.3"


def test_resolve_managed_runtime_rejects_native_fp8(tmp_path: Path) -> None:
    _write_synthetic_gguf_runtime(tmp_path)

    try:
        pocketlm_runtime.resolve_managed_runtime("synthetic-fp8", tmp_path)
    except RuntimeError as exc:
        assert "Native FP8" in str(exc)
    else:
        raise AssertionError("native FP8 must never be auto-selected")
