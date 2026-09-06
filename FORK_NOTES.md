# Veyra

Veyra is a clean source snapshot and independent customized product derived from the MIT-licensed
[NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent). It keeps
the upstream license and attribution while publishing the customized implementation
without the private history or runtime state of the installed application.

Notable additions in this snapshot include:

- PocketLM as a local inference provider, with automatic selection when a compatible
  local GGUF model and backend are available
- bounded model routing and fallback behavior with explicit runtime diagnostics
- desktop browser/preview, system-maintenance, Kanban, and optional Obsidian integration
- expanded verification tests for provider routing, transport behavior, and desktop UI

PocketLM's GGUF path is intended for practical local chat. Its native FP8
DeepSeek-V3 671B path remains experimental and extremely slow on CPU-only machines,
especially when weights are stored on an external drive.

Veyra does not bundle models, user profiles, bots, chats, memories, Obsidian vaults,
credentials, browser profiles, compiled release packages, or runtime caches.

The upstream `hermes` CLI and Python module names remain available for compatibility.
The `veyra` console command is an alias for the same entry point. Veyra is not an
official Nous Research product or release.
