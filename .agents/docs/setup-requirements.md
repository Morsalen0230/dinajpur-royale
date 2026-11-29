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
| Path-scoped rules | `.agents/rules/*.md` (`trigger: glob`) | Antigravity, when the agent touches matching files |
| Hooks | `.agents/hooks.json` → `.agents/hooks/ag-hook.sh` → the check scripts | Antigravity; `/hooks` lists them |
| Permissions (reference) | `.agents/settings.json` | **Not loaded automatically.** Copy its `permissions` block into `~/.gemini/antigravity-cli/settings.json` (`/settings`) if you want the same allow/deny lists |

Open the **repository root** as the Antigravity workspace (or start `agy` there).
Started in a subfolder, Antigravity still finds `AGENTS.md` and `.agents/` in the
parent folders up to the repo root, but the hook commands use paths relative to
the root, so start at the root.

## Platform Notes

### Windows
- Git for Windows includes **Git Bash**, which provides the `bash` command the
  hooks run (`bash .agents/hooks/ag-hook.sh <Event> <script>`).
- The adapter looks for Git Bash at `C:\Program Files\Git\bin\bash.exe` when it
  runs a check script, or at `AGENTS_GIT_BASH_PATH` if you set it.
- Paths are converted by the scripts themselves (`C:\x` and `/c/x` both work).

### macOS / Linux
- Bash is available natively.
- Install `jq` via your package manager for full hook support.

## Verifying Your Setup

```bash
git --version          # Should show git version
bash --version         # Should show bash version
python --version       # Required: Python 3 (python3 or py also work)
jq --version           # Optional
```

Then, at the repo root, check the hooks adapter answers:

```bash
echo '{}' | bash .agents/hooks/ag-hook.sh PreToolUse validate-commit.sh   # {"decision": "allow"}
```

## What Happens Without Optional Tools

| Missing Tool | Effect |
| ---- | ---- |
| **jq** | Nothing is lost: every hook falls back to `grep` to read its JSON input. |
| **Python 3** | Not optional. Every setting falls back to its default, and `ag-hook.sh` lets every tool call through unchecked (session start says so). |
| **Git Bash (Windows)** | The hooks and helper scripts cannot run. |

## Permission modes

The framework's "May I write this to [filepath]?" is an instruction to the
model. Antigravity's own review settings decide whether edits and commands also
wait for your click: in the CLI, `--mode default` (or `agentMode: "default"` in
`~/.gemini/antigravity-cli/settings.json`) keeps commands asking first. Modes
that accept everything (`auto`) turn the ask into an instruction only.
Understand what you are turning off first.

## Recommended IDE

The Antigravity editor itself, or any editor alongside the Antigravity CLI.
