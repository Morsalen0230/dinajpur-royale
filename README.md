<p align="center">
  <h1 align="center">Gemini Antigravity Game Studios</h1>
  <p align="center">
    Describe a game. Gemini asks a few questions, writes a one-page brief,
    and builds a playable browser game from it, inside Google Antigravity.
    <br />
    Then you change it, grow it and finish it, one step at a time.
  </p>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License"></a>
  <a href="https://antigravity.google/"><img src="https://img.shields.io/badge/built%20for-Google%20Antigravity-4285F4?logo=google&logoColor=white" alt="Built for Google Antigravity"></a>
  <a href="https://github.com/donchitos/claude-code-game-studios"><img src="https://img.shields.io/badge/converted%20from-Claude%20Code%20Game%20Studios-d97757" alt="Converted from Claude Code Game Studios"></a>
</p>

<p align="center">
  <a href="https://ko-fi.com/megaaziib"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi"></a>
</p>

---

> **This is a conversion.** Gemini Antigravity Game Studios is a port of
> [**Claude Code Game Studios**](https://github.com/donchitos/claude-code-game-studios)
> by [**Donchitos**](https://github.com/donchitos), from Claude Code's skill /
> subagent / hook format to Google Antigravity's (`AGENTS.md`, `.agents/skills`,
> `.agents/agents`, `.agents/rules`, `.agents/hooks.json`), so the same studio runs
> on Gemini models in the Antigravity app and the Antigravity CLI (`agy`). All of the
> studio's design — the 49 agents, 78 skills, the workflow, templates, genre sheets and
> scripts — is the original author's work, used under the MIT License. See
> [Credits](#credits).
>
> **v1.4.0** — Full Google Antigravity (App, CLI `agy`, IDE) and **Gemini 4**
> (**Carbon**, **Neon**, **Hydrogen**, **Orchestrator**) compatibility, based on
> upstream v1.3.0 ("make me a game").

## Make me a game

Open this repository as your Antigravity workspace (or run `agy` in it) and say
what you want:

```
/prototype a fishing game where the rare fish only bite at dusk
```

1. **A few questions.** One round, picked from the genre: the choices that
   shape the game, how it should feel, how it looks, how hard it is, the goal.
   Each has a usual answer, so "you pick" works.
2. **A one-page brief.** `design/game-brief.md`: your words kept as you typed
   them, the look, the first minute, the challenge, the features and what is
   left for later. You read it and say Build it, or change something first.
3. **A first build.** A browser game in `prototypes/<name>/` that opens with a
   double-click: every figure drawn, no emoji art, no copy of another game.
4. **Checked before you get it.** Scripted key presses in a headless browser show
   it opens with no errors and responds, and every line of the brief is marked
   built, missing or broken.

Then it is yours to play. After that:

- **Change it by asking.** Each change you accept is a checkpoint you can go back to.
- **Share it.** A clean copy ready for itch.io or a link.
- **Grow it.** It becomes a real web project (Vite and TypeScript, data files,
  tests and a build), and you add one feature a sitting.
- **Finish it.** `/cut` proposes what to cut and a polish list.

Already have a browser game? `/prototype --from <path>` brings a copy in.

Want the full studio instead (Godot, Unity, Unreal, GDDs, ADRs, sprints)? Run
`/start`. Lost? `/studio-help`.

## Getting Started

### Prerequisites

- [Google Antigravity](https://antigravity.google/) — the app/IDE or the CLI (`agy`)
- [Git](https://git-scm.com/), and on Windows [Git for Windows](https://git-scm.com/downloads/win) (Git Bash)
- [Python 3](https://www.python.org/) — reads `project.yaml` and runs the hooks adapter
- Recommended: [Node.js](https://nodejs.org/) 20+ (browser builds and checks), `jq`

Details: [`.agents/docs/setup-requirements.md`](.agents/docs/setup-requirements.md).

### Setup

```bash
git clone https://github.com/aziib/gemini-antigravity-game-studios.git my-game
cd my-game
agy            # or open the folder as a workspace in the Antigravity app
```

Then type `/prototype` (make me a game) or `/start` (guided onboarding). In the
CLI, `/skills` lists every skill, `/agents` lists the studio's subagents and
`/hooks` shows the checks that are active.

## Gemini 4 Model Support

Built for the **Gemini 4** model family and **Orchestrator** in Google Antigravity
(select with `/model` in CLI or the model selector in the Antigravity App, and
adjust thinking depth with `/effort low|medium|high|xhigh`):

| Model | Best Used For | Thinking Levels |
| --- | --- | --- |
| **Orchestrator** _(recommended)_ | Day-to-day builds & `/dev-story` — plans with **Gemini 4 Neon** or **Carbon**, executes with **Gemini 4 Hydrogen** | Fixed (automatic planner/executor hand-off) |
| **Gemini 4 Carbon** (`gemini-4-carbon`) | Deep architecture, `/architecture-review`, `/review-all-gdds`, `/gate-check`, complex systems design | `Low`, `Medium`, `High` |
| **Gemini 4 Neon** (`gemini-4-neon`) | Balanced frontier default (up to 512K context) for `/prototype`, `/design-system`, and iterative builds | `Low`, `Medium`, `High`, `Extra` (`xhigh`) |
| **Gemini 4 Hydrogen** (`gemini-4-hydrogen`) | Fast everyday coding, tests, status checks (`/sprint-status`, `/next-step`), available on all plans including Free & Plus | `Low`, `Medium`, `High`, `Extra` (`xhigh`) |

Tier-1 Directors (`creative-director`, `technical-director`, `producer`) and
`lead-programmer` use `model: pro`; all other 45 specialists use `model: inherit`
so they automatically run on your selected Gemini 4 model. Full guide:
[`.agents/docs/model-tiers.md`](.agents/docs/model-tiers.md).

## How the conversion maps

| Claude Code (upstream) | Antigravity (this repo) |
| ---- | ---- |
| `CLAUDE.md` (with `@file` imports) | `AGENTS.md` (with `@[label](path)` imports, staying under the 24 KB per-file cap via `.agents/rules/coding-standards.md`) |
| `.claude/skills/<name>/SKILL.md` | `.agents/skills/<name>/SKILL.md` — `name` + `description` frontmatter; each is a `/slash` command |
| `.claude/agents/<name>.md` (`tools: Read, Write…`, `model: sonnet`) | `.agents/agents/<name>.md` (`tools:` YAML list, `model: pro\|inherit`, `subagent: true`, Gemini 4 tiering) |
| `.claude/rules/*.md` (`paths:`) | `.agents/rules/*.md` (`trigger: glob` + `globs:` and `trigger: always_on`) |
| `.claude/settings.json` hooks | `.agents/hooks.json` → `hooks/ag-hook.py` (cross-platform, dual App/CLI + IDE tool matchers) → check scripts |
| `.claude/settings.json` permissions | `.agents/settings.json` (reference with `$schema`; copy into `~/.gemini/antigravity-cli/settings.json` via `/config`) |
| `Agent` / `Task` tool, `subagent_type` | `invoke_subagent`, `TypeName` (plus native `/swarm`, `/boost`, `/teamwork`, `run_workflow`) |
| `AskUserQuestion` | `ask_question` |
| `Read` / `Write` / `Edit` / `Bash` / `Glob` / `Grep` | `read_file` / `write_file` / `edit_file` (IDE: `view_file` / `write_to_file` / `replace_file_content`), `run_command`, `find_by_name`, `grep_search` |
| `` !`command` `` skill preamble | A **Run first** block the agent executes with `run_command` |
| `$ARGUMENTS` | `{ARGS}` — the text after the slash command |
| Opus / Sonnet / Haiku | Gemini 4 Carbon / Gemini 4 Neon / Gemini 4 Hydrogen (+ Orchestrator) via `pro` / `inherit` / `flash` |
| `/help`, `/settings`, `/changelog` skills | `/studio-help`, `/studio-settings`, `/studio-changelog` (the CLI reserves `/help`, `/settings`, `/changelog`) |

The full list of what changed, and what has no Antigravity equivalent, is in
[`docs/ANTIGRAVITY-PORT.md`](docs/ANTIGRAVITY-PORT.md).

## What's Included

| Category | Count | Description |
|----------|-------|-------------|
| **Agents** | 49 | Specialized subagents across design, programming, art, audio, narrative, QA, and production |
| **Skills** | 78 | Slash commands for every workflow phase (`/prototype`, `/start`, `/design-system`, `/create-epics`, `/create-stories`, `/dev-story`, `/story-done`, …) |
| **Hooks** | 12 wired | Validation on commits, pushes, asset changes, design-doc reads, writes and registries, session lifecycle, agent audit trail, and gap detection |
| **Rules** | 15 | 14 path-scoped (`trigger: glob`) rules + always-on coding/design/testing standards (`coding-standards.md`) |
| **Templates** | 60+ | GDDs, UX specs, ADRs, sprint plans, HUD design, accessibility, and more |

### Studio Hierarchy

```
Tier 1 — Directors
  creative-director    technical-director    producer

Tier 2 — Department Leads
  game-designer        lead-programmer       art-director
  audio-director       narrative-director    qa-lead
  release-manager      localization-lead

Tier 3 — Specialists
  gameplay-programmer  engine-programmer     ai-programmer
  network-programmer   tools-programmer      ui-programmer
  systems-designer     level-designer        economy-designer
  technical-artist     sound-designer        writer
  world-builder        ux-designer           prototyper
  performance-analyst  devops-engineer       analytics-engineer
  security-engineer    qa-tester             accessibility-specialist
  live-ops-designer    community-manager
```

### Engine Specialists

| Engine | Lead Agent | Sub-Specialists |
|--------|-----------|-----------------|
| **Godot 4** | `godot-specialist` | GDScript, C#, Shaders, GDExtension |
| **Unity** | `unity-specialist` | DOTS/ECS, Shaders/VFX, Addressables, UI Toolkit |
| **Unreal Engine 5** | `unreal-specialist` | GAS, Blueprints, Replication, UMG/CommonUI |

### Slash Commands

**Make a Game** `/prototype` `/cut`

**Onboarding & Navigation** `/start` `/studio-help` `/next-step` `/project-stage-detect` `/setup-engine` `/adopt` `/project-settings` `/studio-settings`

**Game Design** `/brainstorm` `/map-systems` `/design-system` `/quick-design` `/review-all-gdds` `/propagate-design-change`

**Art & Assets** `/art-bible` `/asset-spec` `/asset-audit`

**UX & Interface** `/ux-design` `/ux-review`

**Architecture** `/create-architecture` `/architecture-decision` `/architecture-review` `/create-control-manifest`

**Stories & Sprints** `/create-epics` `/create-stories` `/dev-story` `/sprint-plan` `/sprint-status` `/story-readiness` `/story-done` `/estimate`

**Reviews & Analysis** `/design-review` `/code-review` `/balance-check` `/content-audit` `/scope-check` `/perf-profile` `/tech-debt` `/gate-check` `/consistency-check` `/security-audit`

**QA & Testing** `/qa-plan` `/smoke-check` `/soak-test` `/regression-suite` `/test-setup` `/test-helpers` `/test-evidence-review` `/test-flakiness` `/skill-test` `/skill-improve`

**Production** `/milestone-review` `/retrospective` `/bug-report` `/bug-triage` `/reverse-document` `/playtest-report`

**Release** `/release-checklist` `/launch-checklist` `/write-changelog` `/studio-changelog` `/patch-notes` `/hotfix` `/day-one-patch`

**Creative & Content** `/vertical-slice` `/onboard` `/localize`

**Team Orchestration** `/team-combat` `/team-narrative` `/team-ui` `/team-release` `/team-polish` `/team-audio` `/team-level` `/team-live-ops` `/team-qa`

## Collaborative, Not Autonomous

Every task follows **Question → Options → Decision → Draft → Approval**. Agents
ask "May I write this to [filepath]?" before writing, show drafts first, and never
commit without your instruction. See
[`docs/COLLABORATIVE-DESIGN-PRINCIPLE.md`](docs/COLLABORATIVE-DESIGN-PRINCIPLE.md).

## Known differences from upstream

- **Hooks** run through a cross-platform Python adapter (`.agents/hooks/ag-hook.py`),
  invoked directly from `.agents/hooks.json` (CWD `.agents/`) so macOS, Linux, and
  Windows work without colliding with Windows' WSL `bash.exe`. Matchers cover both
  Antigravity App/CLI (`read_file`, `write_file`, `edit_file`) and IDE (`view_file`,
  `write_to_file`, `replace_file_content`, `multi_replace_file_content`) tools.
  There is no pre-compaction, notification, or subagent-stop event in Antigravity,
  so those hooks are not wired (Antigravity handles desktop notifications natively).
- **Skill tool restrictions** (`allowed-tools`) and per-skill `model:` pins have no
  Antigravity equivalent and were dropped; Antigravity's own permission settings
  and active session model decide what runs.
- **Per-subagent effort** does not exist in `invoke_subagent`; adjust session
  thinking depth before building with `/effort low|medium|high|xhigh` in CLI or
  the thinking selector in the Antigravity App.
- **`CHANGELOG.md`** starts with Gemini Antigravity Game Studios release notes
  (v1.4.0+) and preserves the upstream Claude Code Game Studios history (v1.3.0
  and earlier) for reference. `UPGRADING.md` is the upstream upgrade reference.
- **Meta-scripts** (`skill-lint.sh`, `agent-check.sh`, `compat-inventory.sh`)
  are updated for Antigravity's skill/agent/hooks formats. The `studio-tests/`
  specs remain upstream behavioral reference fixtures.

Found something that behaves differently on Gemini? Please open an issue.

## Credits

- **Original project:** [Claude Code Game Studios](https://github.com/donchitos/claude-code-game-studios)
  by [Donchitos](https://github.com/donchitos) — MIT License, © 2026 Donchitos.
  If this studio helps you, consider supporting the original author too:
  [Buy Me a Coffee](https://www.buymeacoffee.com/donchitos3) ·
  [GitHub Sponsors](https://github.com/sponsors/Donchitos).
- **Antigravity / Gemini conversion:** [aziib](https://github.com/aziib) (megaaziib).

This project is not affiliated with or endorsed by Anthropic or Google. "Claude",
"Claude Code", "Gemini" and "Antigravity" are trademarks of their respective owners.

## Supporting This Project

If the Antigravity port is useful to you, you can buy me a coffee:

<a href="https://ko-fi.com/megaaziib"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi"></a>

## License

MIT — see [LICENSE](LICENSE). The original copyright notice of Claude Code Game
Studios is kept, as the MIT License requires, alongside the notice for the
conversion.
