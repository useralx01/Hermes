# Public source privacy manifest

This repository contains code, tests, documentation, manifests, and setup assets only.
The clean snapshot intentionally excludes all installed/user state, including:

- Hermes homes, config/settings, `.env` files, credentials, API keys, and auth sessions
- agents, bots, profiles, model selections/inventory, chats, sessions, memories, skills
  created by the user, Obsidian vaults, and other generated content
- browser profiles, cookies, local storage, downloads, screenshots, logs, test profiles,
  SQLite/databases, caches, PIDs, and temporary files
- model weights/tensors, downloaded runtimes, `node_modules`, build output, release
  packages, repaired-package directories, and accidental system-directory mirrors
- private/company paths, work documents, local absolute paths, and machine identifiers

Optional integrations in the source tree are implementations only; they contain no
copied vault contents or live configuration. Ignore rules are not a security boundary:
the Git index is scanned before every public push.
