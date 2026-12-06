# Gemini Antigravity Game Studios -- Game Studio Agent Architecture

Indie game development managed through 49 coordinated Antigravity subagents
(`.agents/agents/`), 78 skills (`.agents/skills/`) and path-scoped rules
(`.agents/rules/`). Each agent owns a specific domain, enforcing separation of
concerns and quality.

## Technology Stack

- **Engine**: Godot 4.4 (`gl_compatibility` renderer)
- **Language**: GDScript (statically typed)
- **Version Control**: Git with trunk-based development
- **Build System**: Godot Export Templates (Android `.aab`/`.apk`, Windows `.exe`, Web HTML5)
- **Asset Pipeline**: Standard glTF 2.0 (`.glb`) in `assets/characters/` & `assets/models/` + procedural low-poly fallback meshes

> **Note**: Engine-specialist agents exist for Godot, Unity, and Unreal with
> dedicated sub-specialists. Use the set matching your engine.

## Project Structure

@[.agents/docs/directory-structure.md](.agents/docs/directory-structure.md)

## Engine Version Reference

<!-- ENGINE-REFERENCE-IMPORT: the line under this comment is engine-specific,
     and there is none until an engine is set. /setup-engine, the grow's record
     step and /project-settings (engine.name) write
     @[docs/engine-reference/<engine>/VERSION.md](docs/engine-reference/<engine>/VERSION.md)
     here for the chosen engine. Skills that need the pinned version read that
     file on demand either way. -->


## Technical Preferences

`project.yaml` at the repo root is the primary config store — engine, specialists,
naming, platform, performance, modes. Skills resolve it via `resolve_config`
(see `.agents/docs/config-resolution.md`).

`.agents/docs/technical-preferences.md` is the **legacy fallback**, read on demand
when a key is absent from `project.yaml`. It is not imported here: before
`/setup-engine` runs it is almost entirely `[TO BE CONFIGURED]` placeholders, and
after it runs `project.yaml` holds the real values.

## Coordination Rules

@[.agents/docs/coordination-rules.md](.agents/docs/coordination-rules.md)

## Collaboration Protocol

**User-driven collaboration, not autonomous execution.**
Every task follows: **Question -> Options -> Decision -> Draft -> Approval**

- Agents MUST ask "May I write this to [filepath]?" before using write/edit tools
  (exempt: `active.md` appends, agent memory, a subagent's new file at the path
  its orchestrating skill named; see `.agents/rules/agent-memory.md`)
- Agents MUST show drafts or summaries before requesting approval
- Multi-file changes require explicit approval for the full changeset
- No commits without user instruction
- A skipped or dismissed question is not an answer: act on nothing, re-ask in
  plain text and wait
- Started outside this file's folder? Warn first: hooks and rules in `.agents/`
  load only when Antigravity opens this folder as the workspace

See `docs/COLLABORATIVE-DESIGN-PRINCIPLE.md` for full protocol and examples.

> **First session?** Say "make me a game" (`/prototype`), or run `/start` to begin
> the guided onboarding flow. `/studio-help` says what to do next.

## Running on Antigravity (Gemini)

This studio runs natively on Google Antigravity (App, CLI `agy`, and IDE) with
the **Gemini 4** model family (**Gemini 4 Neon**, **Gemini 4 Carbon**,
**Gemini 4 Hydrogen**, and **Orchestrator**). Skills, agents and docs use
Antigravity's names; when an older or alternate surface convention turns up,
read it through this table:

| Text in a skill or doc | What to do in Antigravity |
| ---- | ---- |
| "the question tool", `ask_question` | Call `ask_question` with 2–4 options. No such tool in this surface (e.g. `agy -p`)? List the options numbered and end your turn to wait |
| "spawn `<agent>`", `invoke_subagent`, `TypeName: <agent>` | Call `invoke_subagent` with `TypeName` set to the agent's `name` from `.agents/agents/<name>.md`, a complete `Prompt` (subagents never see this conversation) and a short `Role`. Several independent agents may be launched in parallel |
| "isolation: worktree", "in a worktree" | `invoke_subagent` with `Workspace: branch` |
| "run the `<x>` skill", "skill activation" | Read `.agents/skills/<x>/SKILL.md` and follow it (or the user types `/<x>`) |
| A **Run first** block at the top of a skill | Run that command with `run_command` from the project root before anything else; its output is the "resolved" block the skill refers to |
| `{ARGS}` in a skill | The text the user typed after the slash command; if you started the skill yourself, take it from the user's request |
| `read_file` / `view_file` ("offset / limit") | `StartLine` / `EndLine` (use `read_file` in Antigravity App/CLI or `view_file` in Antigravity IDE) |
| `write_file` / `edit_file` (`write_to_file` / `replace_file_content`) | Ask "May I write this to [filepath]?" first, per the protocol above |
| `run_command` ("Bash") | Shell command. On Windows the scripts in `.agents/scripts/` run under Git Bash: `bash .agents/scripts/<x>.sh` |
| Model tiers (`pro` / `flash` / `inherit`) | `pro` targets frontier reasoning (Gemini 4 Carbon / Gemini 4 Neon); `flash` targets fast execution (Gemini 4 Hydrogen / Flash); `inherit` uses your session model (Neon, Carbon, Hydrogen, or Orchestrator). See `.agents/docs/model-tiers.md` |
| Thinking / effort level (`/effort`) | Adjust session reasoning depth with `/effort low|medium|high|xhigh` in CLI (`--effort`), or the thinking selector in the App (`Extra` = `xhigh` on Gemini 4 Neon / Hydrogen; fixed on Orchestrator). `invoke_subagent` has no per-call effort input, so builds run at the session's active thinking level |
| "hooks", "the hook refused" | `.agents/hooks.json` runs the checks in `.agents/hooks/` via `hooks/ag-hook.py`. A refusal arrives as a denied tool call with a reason: follow the reason, never work around it. Hook notes may also arrive as system messages before your next turn |
| `/clear`, "compaction" | Starting a new conversation or compacting (`/compact`). Re-read `production/session-state/active.md` first |

## Coding Standards

Always-on rule loaded automatically via `.agents/rules/coding-standards.md`
(source: `.agents/docs/coding-standards.md`). Keeping it as a separate
`always_on` rule ensures `AGENTS.md` stays under Antigravity's 24 KB per-file
rule limit even when an engine `VERSION.md` reference is imported above.

## Context Management

Read `.agents/docs/context-management.md` on demand — it is a reference, not
session context. Two of its conventions are load-bearing and cited by name
elsewhere in the repo, so they are restated here rather than lost:

- **`production/session-state/active.md` is the session checkpoint.** The file is
  the memory, not the conversation. Read it first in a new conversation, after a
  crash, or whenever earlier context is gone.
- **Helpers in `.agents/scripts/` emit observations, never verdicts.** A script
  that scores or judges will eventually contradict a mode or override it cannot
  see. (Cited by `artifact-check.sh` and `adr-dep-graph.sh`.)
