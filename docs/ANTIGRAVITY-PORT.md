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
- `help` → `studio-help`, `settings` → `studio-settings`, `changelog` → `studio-changelog`, because the Antigravity
  CLI has built-in `/help`, `/settings`, and `/changelog` commands.

## Subagents (`.agents/agents/<name>.md`)

- `tools: Read, Glob, Grep, Write, Edit, Bash, WebSearch, Agent` →
  a YAML list of Antigravity's documented custom-agent tools (`view_file`,
  `list_dir`, `find_by_name`, `grep_search`, `write_to_file`,
  `replace_file_content`, `multi_replace_file_content`, `run_command`,
  `search_web`, `read_url_content`, `invoke_subagent`). `disallowedTools`
  entries are removed from the list.
- `model:` uses Antigravity's documented tier aliases (`pro` / `flash` / `inherit`)
  tuned for the **Gemini 4** model family (**Gemini 4 Carbon**, **Gemini 4 Neon**,
  **Gemini 4 Hydrogen**, and **Orchestrator**): Tier-1 Directors (`creative-director`,
  `technical-director`, `producer`) and `lead-programmer` pin `model: pro` for
  frontier reasoning even from a Hydrogen session; the other 45 specialists use
  `model: inherit` so they automatically follow your active session model.
- `subagent: true` added; `skills: [x]` → `skills: [skills/x]`.
- `memory: project` → a note pointing the agent at
  `.agents/agent-memory/<name>/MEMORY.md`.
- `isolation: worktree` → a note that callers pass `Workspace: branch`.
- `maxTurns: N` → a "finish within about N tool steps" note.

## Rules (`.agents/rules/*.md`) and `AGENTS.md` size cap

- `paths:` lists → `trigger: glob` with a comma-separated `globs:` string. Brace
  patterns (`*.{h,cpp}`, `{UI,ui}`) were expanded, because commas inside braces
  would split the Antigravity list. Each rule gets a `description`.
- `.agents/rules/coding-standards.md` (`trigger: always_on`) loads
  `.agents/docs/coding-standards.md` separately from `AGENTS.md` so `AGENTS.md`
  stays safely under Antigravity's 24 KB per-file rule cap even after Unity or
  Unreal `VERSION.md` is imported.

## Hooks

Antigravity executes hook commands with the working directory set to the folder
containing `hooks.json` (`.agents/`). `.agents/hooks.json` therefore invokes
`python3 hooks/ag-hook.py <Event> <script> || python hooks/ag-hook.py <Event> <script>`
directly — working identically across macOS, Linux, and Windows (`cmd /c`)
without ever colliding with Windows' WSL `System32\bash.exe`.

`ag-hook.py` translates Antigravity's hook input (`toolCall.name/args`,
`workspacePaths`, `cwd`, `continuationActive`) across both Antigravity App/CLI
tools (`read_file`, `write_file`, `edit_file`, `run_command`, `invoke_subagent`
with flat `TypeName`) and Antigravity IDE tools (`view_file`, `write_to_file`,
`replace_file_content`, `multi_replace_file_content`, `invoke_subagent` with
`Subagents[]`) into the format the check scripts read, locates Git Bash safely
on Windows, runs the script from the workspace root with `AGENTS_PROJECT_DIR`
set, and turns the result back into Antigravity's hook response:

| Script result | Antigravity answer |
| ---- | ---- |
| exit 2 / `permissionDecision: deny` on `PreToolUse` | `{"decision": "deny", "reason": <stderr>}` |
| anything else on `PreToolUse` | `{"decision": "allow"}` (delegates to the next hook / your permission settings) |
| stdout on `SessionStart` | `injectSteps` system message |
| `Stop` | `{"decision": "allow"}` (per Antigravity's required Stop schema) |
| model-facing text from `PostToolUse` / `Stop` / warnings | queued in `.agents/state/hook-notes.txt`, injected by the `PreInvocation` hook before the next model call |

| Upstream event | Here |
| ---- | ---- |
| SessionStart (`session-start.sh`, `detect-gaps.sh`) | SessionStart |
| PreToolUse Bash (`validate-commit.sh`, `validate-push.sh`) | PreToolUse `run_command` |
| PreToolUse Write/Edit (`validate-registry.sh`, `validate-write.sh`) | PreToolUse `write_file\|edit_file\|write_to_file\|replace_file_content\|multi_replace_file_content` |
| PreToolUse Read (`validate-read.sh`) | PreToolUse `read_file\|view_file` |
| PostToolUse Write/Edit (`validate-assets.sh`, `validate-skill-change.sh`) | PostToolUse, same write/edit matcher |
| SubagentStart / SubagentStop (`log-agent.sh`, `log-agent-stop.sh`) | Pre/PostToolUse `invoke_subagent` (supports flat `TypeName` and `Subagents[]`) |
| Stop (`session-stop.sh`) | Stop |
| PreCompact (`pre-compact.sh`), Notification (`notify.sh`), SubagentStop artifact check (`validate-agent-artifact.sh`) | **not wired** — no Antigravity event or payload for them (Antigravity provides native notifications in settings) |

## Words and tools in the text

Markdown everywhere was updated for Google Antigravity and Gemini 4:
`AskUserQuestion` → `ask_question`, `Agent`/`Task` tool → `invoke_subagent`,
`subagent_type` → `TypeName`, tool names → Antigravity's, model references →
**Gemini 4 Carbon**, **Gemini 4 Neon**, **Gemini 4 Hydrogen**, and
**Orchestrator**, `claude -p` → `agy -p`. Shell scripts kept their internal
hook payload schema (the `ag-hook.py` adapter translates both ways); paths,
environment variables and messages use `.agents/` and `AGENTS_PROJECT_DIR`.

The engine-reference import line written into `AGENTS.md` by `/setup-engine`,
`/project-settings` and the grow step is now
`@[docs/engine-reference/<engine>/VERSION.md](docs/engine-reference/<engine>/VERSION.md)`;
`session-start.sh` and `one-shot-grow.sh` read and write that form.

## Known gaps

- **Per-subagent effort.** `invoke_subagent` has no per-call `effort` input, so
  `/prototype` builds run in the session at its active thinking level (adjust
  before Build it with `/effort low|medium|high|xhigh` in CLI or the thinking
  level selector in the Antigravity App).
- **Multi-agent orchestration** (`.agents/docs/agent-teams.md`) maps to
  Antigravity's native orchestrators (`/swarm`, `/boost`, `/teamwork`, and
  `run_workflow`) instead of Claude Code's experimental env-var teams.
- **Reference images pasted into chat** (`references-save.sh`) read an upstream
  transcript format; under Antigravity it reports "not assessed". Save images
  into the prototype's `references/` folder directly.
- **Meta tooling** (`skill-lint.sh`, `agent-check.sh`, `compat-inventory.sh`)
  was updated in v1.4.0 to validate Antigravity's skill frontmatter, `skills/`
  preloads, `ask_question`/`invoke_subagent`/`TypeName`, and `.agents/hooks.json`.
  The `studio-tests/` behavioral specs remain reference fixtures from upstream.
- Settings docs that mention legacy upstream options (`promptCacheTtl`,
  `autoCompactWindow`, …) have no Antigravity meaning; ignore them.

## Re-running the conversion

The conversion was scripted. To pull in a newer upstream release, re-apply the
same mapping: paths `.claude/` → `.agents/`, frontmatter as above, and the
overlay files (`AGENTS.md`, `README.md`, `LICENSE`, `.agents/hooks.json`,
`.agents/hooks/ag-hook.*`, `.agents/settings.json`, this file).
