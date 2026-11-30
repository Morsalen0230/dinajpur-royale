# Setup Requirements

This template needs a few tools installed for full functionality. Hooks carry on
without an optional tool and lose only the check it powers. The required ones
are required: without Python 3 every setting falls back to its default and the
hooks step aside, and on Windows without Git Bash the scripts cannot run.

## Required

| Tool | Purpose | Install |
| ---- | ---- | ---- |
| **Git** | Version control, branch management | [git-scm.com](https://git-scm.com/) |
| **Google Antigravity** | The agent: the Antigravity app/IDE, or the Antigravity CLI (`agy`) | [antigravity.google](https://antigravity.google/) — see its docs for the installer for your platform |
| **Python 3** | Reads `project.yaml` for every skill and hook; runs the hooks adapter `.agents/hooks/ag-hook.py` | [python.org](https://www.python.org/). `python3`, `python` or `py` on `PATH` all work |
| **Bash** | Runs every hook and helper script | Built into macOS and Linux. On Windows install [Git for Windows](https://git-scm.com/downloads/win), which provides Git Bash. Make sure `bash` on `PATH` is Git Bash (not WSL's `C:\Windows\System32\bash.exe`), or set `AGENTS_GIT_BASH_PATH` to Git Bash's `bash.exe` |

## Recommended

| Tool | Used By | Purpose | Install |
| ---- | ---- | ---- | ---- |
| **jq** | Hooks | JSON parsing in commit/push/asset/agent hooks; every hook falls back to `grep` without it | `winget install jqlang.jq`, `brew install jq`, `sudo apt install jq` |
| **Node.js 20+** | `/prototype` web builds | Runs the headless browser check and Vite | [nodejs.org](https://nodejs.org/) |

## How the Antigravity pieces fit

| Piece | File | Loaded by |
| ---- | ---- | ---- |
| Always-on project context | `AGENTS.md` (imports via `@[label](path)`) | Antigravity, at the workspace root |
| Skills (`/prototype`, `/start`, ...) | `.agents/skills/<name>/SKILL.md` | Antigravity; each becomes a slash command in the CLI. Run `/skills reload` after editing |
| Subagents | `.agents/agents/<name>.md` | Antigravity's `invoke_subagent`; `/agents` lists them, `@name` talks to one |
| Path-scoped & always-on rules | `.agents/rules/*.md` (`trigger: glob` / `always_on`) | Antigravity, automatically (`coding-standards.md` is always-on; others match by glob) |
| Hooks | `.agents/hooks.json` → `hooks/ag-hook.py` → the check scripts | Antigravity (CWD is `.agents/`); `/hooks` lists them |
| Permissions (reference) | `.agents/settings.json` | **Not loaded automatically.** Copy its `permissions` block into `~/.gemini/antigravity-cli/settings.json` (`/config` or `/settings`) if you want the same allow/deny lists |

Open the **repository root** as the Antigravity workspace (or start `agy` there).
Antigravity runs hook commands with the working directory set to `.agents/`, and
`ag-hook.py` resolves the project root from `workspacePaths` (falling back to the
parent of `.agents/`).

## Recommended Gemini 4 Models

Select your model with `/model` (CLI) or the model selector in the Antigravity App:

- **Orchestrator** _(recommended default on Pro/Ultra/Enterprise)_: pairs **Gemini 4 Neon** or **Gemini 4 Carbon** as planner with **Gemini 4 Hydrogen** as fast executor.
- **Gemini 4 Neon** (`gemini-4-neon`, thinking levels `Low`/`Medium`/`High`/`Extra`): best all-around single model for `/prototype`, feature builds, and refactoring.
- **Gemini 4 Carbon** (`gemini-4-carbon`, `Low`/`Medium`/`High`): best for deep architecture reviews, holistic GDD synthesis (`/review-all-gdds`), and phase gate verdicts (`/gate-check`).
- **Gemini 4 Hydrogen** (`gemini-4-hydrogen`, `Low`/`Medium`/`High`/`Extra`): available on all plans (including Free & Plus); great for fast everyday coding, status checks, and tests.

See `.agents/docs/model-tiers.md` for full details.

## Platform Notes

### Windows
- `.agents/hooks.json` invokes Python (`python3 hooks/ag-hook.py ... || python hooks/ag-hook.py ...`) directly rather than `bash`, so Windows `cmd /c` never triggers WSL's `C:\Windows\System32\bash.exe`.
- `ag-hook.py` locates Git Bash automatically (`AGENTS_GIT_BASH_PATH`, `Program Files\Git\bin\bash.exe`, `LOCALAPPDATA\Programs\Git\bin\bash.exe`, Scoop, or beside `git.exe`) to run the `.sh` check scripts.
- Paths are converted by the scripts themselves (`C:\x` and `/c/x` both work).

### macOS / Linux
- Bash and Python 3 are available natively.
- Install `jq` via your package manager for faster JSON parsing in hooks.

## Verifying Your Setup

```bash
git --version          # Should show git version
bash --version         # Should show bash version
python3 --version      # Required: Python 3 (python also works on Windows)
jq --version           # Optional
```

Then, from `.agents/` (matching Antigravity's hook working directory), verify the hooks adapter answers:

```bash
cd .agents && echo '{}' | python3 hooks/ag-hook.py PreToolUse validate-commit.sh   # {"decision": "allow"}
```

## What Happens Without Optional Tools

| Missing Tool | Effect |
| ---- | ---- |
| **jq** | Nothing is lost: every hook falls back to `grep` to read its JSON input. |
| **Python 3** | Not optional. Every setting falls back to its default, and hooks cannot run. |
| **Git Bash (Windows)** | `ag-hook.py` reports a one-line notice on `SessionStart` and lets tool calls proceed without blocking. |

## Permission modes

The framework's "May I write this to [filepath]?" is an instruction to the
model. Antigravity's own review settings decide whether edits and commands also
wait for your click: in the CLI, leaving `agentMode` as `""` (standard default
mode in `~/.gemini/antigravity-cli/settings.json`) keeps sensitive commands
asking first. Modes that auto-approve (`auto` or Turbo) turn the ask into an
instruction only. Understand what you are turning off first.

## Recommended IDE

The Antigravity editor itself, or any editor alongside the Antigravity CLI.
