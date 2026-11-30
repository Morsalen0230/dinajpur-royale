# Multi-Agent Orchestration in Google Antigravity

> On-demand reference. Read this when considering parallel multi-agent
> coordination beyond normal `invoke_subagent` delegation.

Google Antigravity provides four built-in multi-agent mechanisms alongside
standard custom subagents (`.agents/agents/*.md`):

| Mechanism | How to Trigger | Best For | Plan Availability |
| --- | --- | --- | --- |
| **Custom Subagents** | `invoke_subagent` (used by `/team-*` skills) | Focused specialist tasks (design review, engine audit, test writing) returning to one parent session | All plans |
| **Swarm** | `/swarm <task>` | Broad tasks that split cleanly across independent files, systems, or epics with named workers + a verifier on a shared message board | All plans |
| **Boost** | `/boost <task>` | Hard rather than broad problems (tricky netcode/physics bugs, race conditions, complex algorithms) needing iterative implement -> challenge -> verify rounds | Paid plans (Pro / Ultra / Enterprise) |
| **Teamwork** | `/teamwork <task>` | Long-horizon, multi-milestone projects needing structured Critic / Challenger / Auditor gates | Paid plans (Pro / Ultra / Enterprise) |
| **Dynamic Workflows** | `run_workflow` tool | Programmatic Python fan-out/fan-in pipelines across many files, GDDs, or test targets | All plans |

## When to Recommend a Multi-Agent Orchestrator

- **Use `/swarm`** when work spans multiple independent subsystems (e.g., audio,
  UI, and combat polish) that do not edit the same files, with each worker in
  its own shared/branched worktree and a verifier checking results.
- **Use `/boost`** when a single hard technical problem (e.g., deterministic
  lockstep sync, shader artifact, subtle memory leak) benefits from adversarial
  verification rounds.
- **Use `/teamwork`** when a large studio milestone (e.g., full engine migration
  or vertical slice sprint) benefits from milestone audit gates.
- **Use Orchestrator model mode** (`/model` -> Orchestrator) for single-agent
  sessions where you want **Gemini 4 Neon** or **Gemini 4 Carbon** to plan and
  review while **Gemini 4 Hydrogen** executes edits and tests automatically.

## When to Stick to Standard Subagents (`invoke_subagent`)

- One step's output feeds directly into the next step
- The work fits cleanly in one session's context (e.g., a single story or GDD)
- Token/quota efficiency is a priority — every extra worker maintains its own
  context window
