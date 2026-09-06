"""Model-controlled quality escalation for the smart local router."""

from tools.registry import registry, tool_error


def _routing_enabled() -> bool:
    from agent.smart_model_router import enabled

    return enabled()


QUALITY_ESCALATE_SCHEMA = {
    "name": "quality_escalate",
    "description": (
        "Escalate the current turn from a local model. False refusals first use "
        "the abliterated local Qwen; other uncertainty goes to GPT-5.6 Sol. Use only "
        "when you are genuinely uncertain, lack the capability to finish correctly, "
        "encounter a false refusal, or verification keeps failing. Do not use for "
        "routine work that you can complete and verify locally."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "reason": {
                "type": "string",
                "description": "Short concrete reason local execution cannot preserve quality.",
            }
        },
        "required": ["reason"],
    },
}


# Runtime dispatch is agent-bound in agent_runtime_helpers.invoke_tool.
registry.register(
    name="quality_escalate",
    toolset="model_routing",
    schema=QUALITY_ESCALATE_SCHEMA,
    handler=lambda args, **kwargs: tool_error(
        "quality_escalate requires an active agent runtime."
    ),
    check_fn=_routing_enabled,
)
