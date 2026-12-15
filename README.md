# Agents

## What Is Here

This repository is a source catalog for native Claude Code and Codex agents
and skills. Kiro agent files are retained for compatibility. The catalog
contains:

- 8 agent roles with Claude, Codex, and Kiro definitions.
- 46 universal skills shared by Claude, Codex, and Kiro. The installer writes
  `unslop` to `~/.claude/skills/unslop/SKILL.md`, which `CLAUDE.md` imports.
  Platform-specific skill variants are supported but none are needed today.
- A validated installer, site catalog, and Litmus checks.

Claude agent files use the unpinned Claude Code family aliases `haiku`,
`sonnet`, and `opus`. Codex agent files use the configured Codex model IDs and
reasoning effort from `platforms/model-policy.json`.

## Quick Start

Prerequisites: Node.js, npm, and the CLI for the platform you intend to use.

```bash
npm install
node scripts/validate-catalog.mjs
node scripts/install.mjs claude
node scripts/install.mjs codex
node scripts/install-kiro.mjs
```

Use `--dry-run` to inspect an install. The Kiro installer never deletes files, skips
symlinks, and keeps settings that exist only in an installed agent config. Use `--force` only when replacing an
unowned destination. Use `--migrate-legacy` only when moving from the previous
shared-skill symlink layout. See [Getting Started](docs/getting-started.md) for
project-local installs and first invocation.

## Repository Map

```text
agents/<role>/           Native agent family and manifest
skills/universal/        Skills shared by Claude and Codex
skills/claude/           Claude-only variants (none today)
skills/codex/            Codex-only variants (none today)
skills/_shared/          References shared by platform variants
platforms/               Model policy
scripts/                 Validation, installation, and runtime checks
upstream.json            Pinned upstream commits for ported skills
site/                    Read-only catalog browser
litmus/                  Claude evaluation and replay harness
```

## Documentation

- [Getting Started](docs/getting-started.md)
- [Compatibility](docs/compatibility.md)
- [Claude platform guide](docs/platforms/claude.md)
- [Codex platform guide](docs/platforms/codex.md)
- [Authoring](docs/authoring.md)
- [Testing](docs/testing.md)

## Catalog Site

Run `cd site && npm install && npm run dev` to browse the catalog locally.
The site reads the same agent and skill hierarchy used by the validator and
installer.

## Credits

The orchestration and review conventions are informed by
[CLI Agent Orchestrator](https://github.com/awslabs/cli-agent-orchestrator)
from AWS Labs.

`blast-radius`, `tdd`, `how`, `why`, `benchmark-checklist`, `unslop`,
`technical-writing`, `sharpen`, `in-your-own-words`, `show-me-your-work`,
`correct`, `reflect`, `teach`, `reframe`, `bro`, `create-verification-skill`,
and sixteen `principle-*` skills are adapted from
[pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, MIT
License. `upstream.json` pins the upstream commit each port was taken from. Run
`npm run check:upstream` (add `-- --diff` for patches) to list upstream changes
since that commit. The check compares git trees, so it sees every changed file
even when the compare API stops at 300. It exits with code 1 when a ported skill
changed. To merge, run `git merge-file` on the local copy, the pinned upstream
file, and the new upstream file. Keep the local edits: no multi-model panels,
`explore` as the worker agent, `why` limited to git and `gh`, Pippin, and the
Amazon wiki, `unslop` rules 34 to 48, and edits to catalog
sources instead of installed copies. Then update `ref` to the new SHA.
