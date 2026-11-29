# Porting notes: Claude Code → Google Antigravity

Gemini Antigravity Game Studios is a conversion of
[Claude Code Game Studios](https://github.com/donchitos/claude-code-game-studios)
(MIT, © Donchitos), upstream v1.3.0. This file records what was changed so the
studio behaves the same on Gemini models in the Antigravity app and the
Antigravity CLI (`agy`), and where Antigravity has no equivalent.

Antigravity formats followed: [customization discovery](https://antigravity.google/docs/customization-discovery/),
[skills](https://antigravity.google/docs/skills), [rules](https://antigravity.google/docs/rules),
[subagents](https://antigravity.google/docs/subagents), [hooks](https://antigravity.google/docs/hooks),
[permissions](https://antigravity.google/docs/permissions).

## Layout

| Upstream | Here | Notes |
| ---- | ---- | ---- |
| `CLAUDE.md` | `AGENTS.md` | Imports rewritten from `@path` to `@[path](path)`, which Antigravity inlines. Adds a "Running on Antigravity" glossary for any leftover upstream wording |
| `CLAUDE.local.md` | `AGENTS.local.md` | Personal overrides; read on demand (Antigravity does not auto-load it) |
| `.claude/` | `.agents/` | Every path in every skill, doc and script was rewritten |
| `.claude/settings.json` | `.agents/hooks.json` + `.agents/settings.json` | Hooks are live; permissions are a reference copy in Antigravity CLI syntax (`command(...)`, `read_file(...)`, `write_file(...)`) |
| `.claude/statusline.sh`, `.worktreeinclude` | removed | No Antigravity equivalent |
| `README.md`, `LICENSE` | rewritten | Credit to the original author; both copyright notices kept |
| `CHANGELOG.md`, `UPGRADING.md` | unchanged | Upstream history, describes Claude Code |

## Skills (`.agents/skills/<name>/SKILL.md`)

- Frontmatter reduced to the two fields Antigravity documents: `name` and
  `description`.
- `argument-hint` → an **Invocation** line at the top of the skill body.
- `$ARGUMENTS` → `{ARGS}`, explained in that Invocation line.
- `` !`command` `` (Claude Code runs it when the skill loads and pastes the
  output) → a **Run first** block: the agent runs it with `run_command` before
  anything else. `${CLAUDE_SKILL_DIR}/../../` → `.agents/`.
- `disable-model-invocation: true` → a sentence in the description: only run on an
  explicit `/name`.
- `context: fork` → a note to prefer running the skill in a subagent.
- `allowed-tools` and `model:` dropped (no Antigravity equivalent).
- `help` → `studio-help`, `settings` → `studio-settings`, because the Antigravity
  CLI has built-in `/help` and `/settings` commands.

## Subagents (`.agents/agents/<name>.md`)

- `tools: Read, Glob, Grep, Write, Edit, Bash, WebSearch, Agent` →
  a YAML list of Antigravity tools: `view_file`, `list_dir`, `find_by_name`,
  `grep_search`, `write_to_file`, `replace_file_content`,
  `multi_replace_file_content`, `run_command`, `search_web`, `read_url_content`,
  `invoke_subagent`. `disallowedTools` entries are removed from the list.
- `model: opus | sonnet | haiku | inherit` → `pro | pro | flash | inherit`.
- `subagent: true` added; `skills: [x]` → `skills: [skills/x]`.
- `memory: project` → a note pointing the agent at
  `.agents/agent-memory/<name>/MEMORY.md`.
- `isolation: worktree` → a note that callers pass `Workspace: branch`.
- `maxTurns: N` → a "finish within about N tool steps" note.

## Rules (`.agents/rules/*.md`)

`paths:` lists → `trigger: glob` with a comma-separated `globs:` string. Brace
patterns (`*.{h,cpp}`, `{UI,ui}`) were expanded, because commas inside braces
would split the Antigravity list. Each rule gets a `description`.

## Hooks

`.agents/hooks.json` calls `bash .agents/hooks/ag-hook.sh <Event> <script>`.
`ag-hook.py` translates Antigravity's hook input (`toolCall.name/args`,
`workspacePaths`) into the input the original scripts read (`tool_name`,
`tool_input.file_path`, `tool_input.command`, …), runs the script from the
workspace root with `AGENTS_PROJECT_DIR` set, and turns the result back into
Antigravity's answer:

| Script result | Antigravity answer |
| ---- | ---- |
| exit 2 / `permissionDecision: deny` on `PreToolUse` | `{"decision": "deny", "reason": <stderr>}` |
| anything else on `PreToolUse` | `{"decision": "allow"}` (your own permission settings still apply) |
| stdout on `SessionStart` | `injectSteps` system message |
| model-facing text from `PostToolUse` / `Stop` / warnings | queued in `.agents/state/hook-notes.txt`, injected by the `PreInvocation` hook before the next model call |

| Upstream event | Here |
| ---- | ---- |
| SessionStart (`session-start.sh`, `detect-gaps.sh`) | SessionStart |
| PreToolUse Bash (`validate-commit.sh`, `validate-push.sh`) | PreToolUse `run_command` |
| PreToolUse Write/Edit (`validate-registry.sh`, `validate-write.sh`) | PreToolUse `write_to_file\|replace_file_content\|multi_replace_file_content` |
| PreToolUse Read (`validate-read.sh`) | PreToolUse `view_file` |
| PostToolUse Write/Edit (`validate-assets.sh`, `validate-skill-change.sh`) | PostToolUse, same matcher |
| SubagentStart / SubagentStop (`log-agent.sh`, `log-agent-stop.sh`) | Pre/PostToolUse `invoke_subagent` (approximate: Antigravity subagents run asynchronously) |
| Stop (`session-stop.sh`) | Stop |
| PreCompact (`pre-compact.sh`), Notification (`notify.sh`), SubagentStop artifact check (`validate-agent-artifact.sh`) | **not wired** — no Antigravity event or payload for them |

The hook commands use paths relative to the workspace root, so open the repo root
as the workspace.

## Words and tools in the text

Markdown everywhere was rewritten: `AskUserQuestion` → `ask_question`,
`Agent`/`Task` tool → `invoke_subagent`, `subagent_type` → `TypeName`, the
backticked tool names → Antigravity's, "Claude Code" → "Antigravity", "Claude" →
"the agent", Opus/Sonnet → Gemini Pro, Haiku → Gemini Flash, `claude -p` →
`agy -p`. Shell scripts kept their internal tool names (the adapter feeds them
the format they expect); only paths, environment variables and messages changed:
`CLAUDE_PROJECT_DIR` → `AGENTS_PROJECT_DIR`, `CLAUDE_CODE_*` → `AGENTS_*`.

The engine-reference import line written into `AGENTS.md` by `/setup-engine`,
`/project-settings` and the grow step is now
`@[docs/engine-reference/<engine>/VERSION.md](docs/engine-reference/<engine>/VERSION.md)`;
`session-start.sh` and `one-shot-grow.sh` read and write that form.

## Known gaps

- **Per-subagent effort.** Upstream `/prototype` can start a builder at a chosen
  effort. `invoke_subagent` has no effort input, so builds run in the session at its
  own thinking level (the skill's own fallback).
- **Agent teams** (`.agents/docs/agent-teams.md`) describe a Claude Code
  experimental feature; Antigravity has no equivalent. Subagents cover the studio's
  normal orchestration.
- **Reference images pasted into chat** (`references-save.sh`) read a Claude Code
  transcript; under Antigravity it reports "not assessed". Save images into the
  prototype's `references/` folder yourself.
- **Meta tooling** (`compat-inventory.sh`, `agent-check.sh`, `skill-lint.sh`,
  `studio-tests/`) checks skills against Claude Code's format and was not
  re-targeted.
- Settings docs that describe Claude Code options (`promptCacheTtl`,
  `autoCompactWindow`, …) have no Antigravity meaning; ignore them.

## Re-running the conversion

The conversion was scripted. To pull in a newer upstream release, re-apply the
same mapping: paths `.claude/` → `.agents/`, frontmatter as above, and the
overlay files (`AGENTS.md`, `README.md`, `LICENSE`, `.agents/hooks.json`,
`.agents/hooks/ag-hook.*`, `.agents/settings.json`, this file).
