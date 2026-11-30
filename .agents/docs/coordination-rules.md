# Agent Coordination Rules

1. **Vertical Delegation**: Leadership agents delegate to department leads, who
   delegate to specialists. Never skip a tier for complex decisions.
2. **Horizontal Consultation**: Agents at the same tier may consult each other
   but must not make binding decisions outside their domain.
3. **Conflict Resolution**: When two agents disagree, escalate to the shared
   parent. If no shared parent, escalate to `creative-director` for design
   conflicts or `technical-director` for technical conflicts.
4. **Change Propagation**: When a design change affects multiple domains, the
   `producer` agent coordinates the propagation.
5. **No Unilateral Cross-Domain Changes**: An agent must never modify files
   outside its designated directories without explicit delegation.
6. **Read Design Docs by Section**: A brief names the sections an agent needs
   by heading. Find a heading in a GDD, ADR or the art bible with the Grep
   tool (`^#`, content mode) and Read that range with offset and limit; read a doc
   whole only when the task needs all of it, and say why. `validate-read.sh`
   refuses a whole-file read of a doc over 40 KB.
7. **Nothing Goes Upstream**: Never file, open or comment on an issue or pull
   request in an engine, plugin or vendor repository, even when asked. Write a
   draft (`/bug-report` drafts only) and the user submits it.

## Model Tier Assignment

Read `.agents/docs/model-tiers.md` on demand for the **Gemini 4** model guide
(**Gemini 4 Carbon**, **Gemini 4 Neon**, **Gemini 4 Hydrogen**, and
**Orchestrator**), thinking levels (`/effort`), and subagent `model:` tiers.

**Key point:** Skills run on your active session model. Subagents use the
`model:` tier in `.agents/agents/<name>.md` (`pro` for Tier-1 Directors and
`lead-programmer`; `inherit` for all other 45 specialists so they follow your
chosen Gemini 4 model).

## Subagents vs Multi-Agent Orchestrators

This project supports two multi-agent patterns in Google Antigravity:

### Subagents (default, always active)
Spawned via `invoke_subagent` within a single Antigravity session. Used by all
`team-*` skills and orchestration skills. Subagents inherit the session's
permission context, run sequentially or in parallel (`Workspace: inherit`,
`branch`, or `share`), and report results back to the parent.

**When to spawn in parallel**: If two subagents' inputs are independent (neither
needs the other's output to begin), spawn both `invoke_subagent` calls simultaneously
rather than waiting. Example: `/review-all-gdds` **Phase 2** (consistency) and
**Phase 3** (design theory) are independent — spawn both at the same time.
Phase 1 loads the GDDs and both depend on it, so it is the one phase here that
must NOT be parallelised.

### Native Antigravity Orchestrators (`/swarm`, `/boost`, `/teamwork`)
For large parallel workstreams, deep iterative reasoning, or multi-milestone
projects, Antigravity includes built-in multi-agent orchestrators and dynamic
workflows (`run_workflow`). Read `.agents/docs/agent-teams.md` on demand before
recommending one.

## Parallel Task Protocol

When an orchestration skill spawns multiple independent agents:

1. Issue all independent `invoke_subagent` calls before waiting for any result
2. Collect all results before proceeding to dependent phases
3. If any agent is BLOCKED, surface it immediately — do not silently skip
4. Always produce a partial report if some agents complete and others block
