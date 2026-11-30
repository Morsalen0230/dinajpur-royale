# Model Tier Assignment — Gemini 4 & Google Antigravity

Google Antigravity lets you choose any available **Gemini 4** model (or
**Orchestrator**) for your primary session and adjust reasoning depth with
thinking levels (`/effort` in the CLI, or the thinking level selector in the
Antigravity App).

## 1. Gemini 4 Models in Google Antigravity

| Model | CLI Identifier / Selection | Thinking Levels | Best Used For |
| --- | --- | --- | --- |
| **Orchestrator** _(recommended default)_ | `/model` → Orchestrator (`Orchestrator (Neon)` or `Orchestrator (Carbon)`) | Fixed (planner + executor hand-off) | Day-to-day game development: pairs a frontier planner (**Gemini 4 Neon** or **Gemini 4 Carbon**) with a fast executor (**Gemini 4 Hydrogen**) inside one turn |
| **Gemini 4 Carbon** | `gemini-4-carbon` | `Low`, `Medium` (default), `High` | Deep architectural reasoning, holistic multi-GDD synthesis (`/review-all-gdds`, `/architecture-review`), high-stakes phase gates (`/gate-check`), complex systems debugging |
| **Gemini 4 Neon** | `gemini-4-neon` | `Low`, `Medium` (default), `High`, `Extra` (`xhigh`) | Balanced frontier default (up to 512K context) for `/prototype`, `/design-system`, `/dev-story`, repo-level refactoring, and iterative builds |
| **Gemini 4 Hydrogen** | `gemini-4-hydrogen` | `Low`, `Medium` (default), `High`, `Extra` (`xhigh`) | Fast everyday execution (available on all plans including Free & Plus): quick status checks, test scaffolding, boilerplate, balance tweaks, and Orchestrator execution |

> **Thinking / effort levels:** Most Gemini 4 models offer `Low`, `Medium`, and
> `High`. **Gemini 4 Neon** and **Gemini 4 Hydrogen** add **`Extra`** (`xhigh`
> in the CLI, e.g. `agy --model gemini-4-neon-xhigh` or `/effort xhigh`) for
> maximum reasoning depth. **Orchestrator** uses a fixed reasoning budget, so
> `/effort` does not apply to it. Run `agy models` to see every identifier
> available on your plan.

## 2. Subagent Model Tiers (`model:` in `.agents/agents/*.md`)

Custom subagents in Google Antigravity declare a model **tier alias** in YAML
frontmatter (`model:`), never a hard-coded model ID. Antigravity resolves each
alias dynamically to the active model family:

| Frontmatter `model:` | Antigravity Resolution | When to Use |
| --- | --- | --- |
| `inherit` _(default)_ | Runs on the parent session's active model (**Gemini 4 Neon**, **Gemini 4 Carbon**, **Gemini 4 Hydrogen**, or **Orchestrator**) | Implementation, domain design, engine specialists, QA, audio, art, narrative — respects the user's chosen model and plan quota |
| `pro` | Frontier reasoning tier (**Gemini 4 Carbon** / **Gemini 4 Neon** class) | High-stakes leadership & gate verdicts (`creative-director`, `technical-director`, `producer`) and system architecture (`lead-programmer`), ensuring frontier depth even from a Hydrogen session |
| `flash` | Fast execution tier (**Gemini 4 Hydrogen** / Flash class) | Lightweight, read-only lookups and formatting subagents (and built-in `browser` / `research` tasks when speed matters) |

When calling `invoke_subagent` directly, the caller may also pass an explicit
`Model` override (`inherit`, `pro`, `flash`, or `flash_lite`). Leave `Model`
unset (`inherit`) unless a specific tier is needed.

### Current Agent Assignments (49 agents)

- **`pro` (4):** `creative-director`, `technical-director`, `producer`, and
  `lead-programmer`. These four own phase-gate verdicts, pillar arbitration,
  and cross-system architecture, so pinning them to `pro` protects decision
  quality when the main session runs on **Gemini 4 Hydrogen**.
- **`inherit` (45):** All department leads, specialists, and the 12 engine
  sub-specialists (`godot-*`, `unity-*`, `ue-*`). They automatically inherit
  whatever Gemini 4 model you selected (**Gemini 4 Neon**, **Gemini 4 Carbon**,
  **Gemini 4 Hydrogen**, or **Orchestrator**), avoiding surprise quota usage
  and letting you scale quality/speed directly with `/model` and `/effort`.
- **`flash` (0):** Every studio agent drafts, reviews, or implements; none is a
  pure formatting helper.

## 3. Skills and Session Models

Antigravity skills (`.agents/skills/<name>/SKILL.md`) do not take a `model:`
frontmatter field — every skill runs on your active session model and thinking
level. Recommended session models by workflow:

- **Make a game (`/prototype`)**: **Gemini 4 Neon** (`High` or `Extra`) or
  **Orchestrator (Neon)** for richer first builds; **Gemini 4 Hydrogen**
  (`High`) works well on Free/Plus plans or for rapid iteration.
- **Heavy design & gate reviews (`/architecture-review`, `/gate-check`,
  `/review-all-gdds`, `/design-system`)**: **Gemini 4 Carbon** (`High`) or
  **Gemini 4 Neon** (`High` / `Extra`).
- **Story implementation (`/dev-story`, `/story-done`, `/code-review`)**:
  **Orchestrator (Neon)** or **Orchestrator (Carbon)** so the planner reviews
  architecture while **Gemini 4 Hydrogen** executes edits and runs tests.
- **Quick navigation & status (`/next-step`, `/sprint-status`, `/scope-check`,
  `/project-stage-detect`, `/onboard`)**: **Gemini 4 Hydrogen** (`Low` or
  `Medium`), or run one turn on a different model in CLI with
  `/model gemini-4-hydrogen /sprint-status`.
