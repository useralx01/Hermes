from types import SimpleNamespace

from agent.conversation_loop import _repair_specialist_pseudo_browser_call


def test_repairs_first_qwen_pseudo_browser_call_only():
    agent = SimpleNamespace(_smart_app_specialist=True)
    message = SimpleNamespace(
        content=(
            'app_browser("goto", url="https://example.com")\n'
            'app_browser("get_title")'
        ),
        tool_calls=None,
        finish_reason="stop",
    )

    assert _repair_specialist_pseudo_browser_call(agent, message) is True
    assert message.content == ""
    assert message.finish_reason == "tool_calls"
    assert message.tool_calls[0].name == "app_browser"
    assert '"operation": "navigate"' in message.tool_calls[0].arguments
    assert '"url": "https://example.com"' in message.tool_calls[0].arguments


def test_does_not_repair_normal_text():
    agent = SimpleNamespace(_smart_app_specialist=True)
    message = SimpleNamespace(content="Verified result.", tool_calls=None, finish_reason="stop")
    assert _repair_specialist_pseudo_browser_call(agent, message) is False
