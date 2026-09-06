"""Managed PocketLM GGUF provider.

The profile is visible only when Hermes discovers a validated runnable GGUF
artifact in the managed PocketLM registry. Runtime lifecycle remains owned by
``hermes_cli.pocketlm_runtime``.
"""

from providers import register_provider
from providers.base import ProviderProfile


class PocketLMProfile(ProviderProfile):
    def fetch_models(self, **_kwargs) -> list[str]:
        from hermes_cli.pocketlm_runtime import compatible_gguf_models

        return compatible_gguf_models()


pocketlm = PocketLMProfile(
    name="pocketlm",
    aliases=("pocket-lm",),
    display_name="PocketLM (managed local GGUF)",
    description="Validated local GGUF models managed by PocketLM",
    env_vars=(),
    base_url="http://127.0.0.1:8767/v1",
    auth_type="local",
    fallback_models=(),
    default_max_tokens=4096,
)

register_provider(pocketlm)
