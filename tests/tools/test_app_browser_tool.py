from tools import app_browser_tool
from tools import browser_tool


def test_compact_browser_routes_snapshot_with_task_context(monkeypatch):
    called = {}

    def fake_snapshot(full=False, task_id=None, user_task=None):
        called.update(full=full, task_id=task_id, user_task=user_task)
        return '{"success": true}'

    monkeypatch.setattr(browser_tool, "browser_snapshot", fake_snapshot)

    result = app_browser_tool.app_browser(
        {"operation": "snapshot", "full": True},
        task_id="session-1",
        user_task="check customer",
    )

    assert result == '{"success": true}'
    assert called == {"full": True, "task_id": "session-1", "user_task": "check customer"}


def test_compact_browser_rejects_unknown_operation():
    result = app_browser_tool.app_browser({"operation": "delete-everything"})
    assert '"success": false' in result
    assert "Unsupported operation" in result


def test_compact_browser_routes_select_through_existing_session(monkeypatch):
    called = {}

    monkeypatch.setattr(browser_tool, "_last_session_key", lambda task_id: f"live:{task_id}")

    def fake_run(task_id, command, args):
        called.update(task_id=task_id, command=command, args=args)
        return {"success": True}

    monkeypatch.setattr(browser_tool, "_run_browser_command", fake_run)

    result = app_browser_tool.app_browser(
        {"operation": "select", "ref": "@e7", "value": "Finance"},
        task_id="session-2",
    )

    assert '"success": true' in result
    assert called == {
        "task_id": "live:session-2",
        "command": "select",
        "args": ["@e7", "Finance"],
    }
