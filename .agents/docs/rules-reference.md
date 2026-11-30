# Workspace Rules (`.agents/rules/`)

Rules in `.agents/rules/` use Antigravity YAML frontmatter with `trigger: glob`
and comma-separated `globs:` (or `trigger: always_on` for always-loaded rules).
Antigravity loads a `glob`-scoped rule when the agent interacts with a file
matching one of those patterns, and loads `always_on` rules unconditionally
(subject to Antigravity's 24 KB per-file rule cap and 20,000-token aggregate
rules budget).

Three consequences, and none of them are optional reading:

1. **Path scoping.** A `glob` rule activates when matching files are touched.
   Rules that must apply unconditionally belong in `AGENTS.md` or a
   `trigger: always_on` rule file (such as `.agents/rules/coding-standards.md`,
   kept separate so `AGENTS.md` stays safely under the 24 KB per-file cap even
   when a large engine `VERSION.md` is imported).
2. **Context, not enforcement.** A loaded rule is guidance the model weighs, the
   same as `AGENTS.md`. Anything that must hold regardless of what the model
   decides belongs in a hook — `.agents/hooks/` enforces JSON validity, read
   guards, and commit shape that way.
3. **Every rule in `.agents/rules/` must declare a valid `trigger`.** Antigravity
   silently discards rule files missing frontmatter or using an invalid trigger
   value (valid: `always_on`, `model_decision`, `glob`, `manual`).

Where a rule duplicates guidance an agent definition already carries, the two
must agree. Contradicting instructions are resolved arbitrarily, so a rule and
an agent stating different versions of the same standard is worse than either
alone.

**Expanded globs (no brace syntax).** Antigravity splits `globs:` on commas, so
brace patterns (`*.{h,cpp}`, `{AI,Ai,ai}`) are expanded into explicit
comma-separated patterns in each rule file. Unity and Unreal code globs name
their file extensions (`.cs`, `.h`, `.cpp`) so case-insensitive matching never
crosses into Godot's `assets/ui/` art.

Paths are listed Godot · Unity · Unreal.

| Rule File | Trigger / Path Pattern | Enforces |
| ---- | ---- | ---- |
| `coding-standards.md` | `trigger: always_on` | Coding, design document, and testing standards (inlines `.agents/docs/coding-standards.md`) |
| `gameplay-code.md` | `src/gameplay/**` · `Assets/**/Gameplay/**/*.cs` · `Source/**/Gameplay/**/*.{h,cpp}` | Data-driven values, delta time, no UI references |
| `engine-code.md` | `src/core/**` · `Assets/**/Core/**/*.cs` · `Source/**/Core/**/*.{h,cpp}` | Zero allocs in hot paths, thread safety, API stability |
| `ai-code.md` | `src/ai/**` · `Assets/**/AI/**/*.cs` · `Source/**/AI/**/*.{h,cpp}` | Performance budgets, debuggability, data-driven params |
| `network-code.md` | `src/networking/**` · `Assets/**/Network(ing)/**/*.cs` · `Source/**/Network(ing)/**/*.{h,cpp}` | Server-authoritative, versioned messages, security |
| `ui-code.md` | `src/ui/**` · `Assets/**/UI/**/*.cs` · `Source/**/UI/**/*.{h,cpp}` | No game state ownership, localization-ready, accessibility |
| `design-docs.md` | `design/gdd/**` | Required sections per `modes.workflow` (8 at `full`, 5 at `standard`), formula format, edge cases |
| `narrative.md` | `design/narrative/**` | Lore consistency, character voice, canon levels |
| `data-files.md` | `assets/data/**/*.json` · `Assets/**/Data/**/*.json` · `Content/**/Data/**/*.json` | JSON validity, naming conventions, schema rules |
| `test-standards.md` | `tests/**` · `Assets/Tests/**/*.cs` · `Source/**/Tests/**/*.{h,cpp}` | Test naming, coverage requirements, fixture patterns |
| `prototype-code.md` | `prototypes/**` | One-shot browser games (values in `config.js`, seeded randomness, plays offline) and throwaway engine or paper prototypes (relaxed standards, README, hypothesis documented) |
| `shader-code.md` | `assets/shaders/**`, `**/*.gdshader` · `Assets/**/*.{shader,hlsl,cginc,compute,shadergraph}` · `Shaders/**`, `**/*.{usf,ush}` | Naming conventions, performance targets, cross-platform rules |
| `scene-files.md` | `**/*.tscn`, `**/*.tres` · `**/*.unity`, `**/*.prefab`, `Assets/**/*.asset` · — | Hand-edit limits for editor-written scene and asset files; Unreal `.uasset`/`.umap` are binary, and `settings.json` denies edits to them |
| `agent-memory.md` | `.agents/agent-memory/**` | The one place an agent may write unasked — and why a temporary absence must never be recorded as a durable fact |
| `skill-authoring.md` | `.agents/skills/**`, `.agents/agents/**` | A check must be able to report that it did not run — the five obligations for verdicts, defaults, skips, sourcing and derived coverage |

Each engine-facing rule loads on all three engines:

- **Code rules** (`gameplay`, `engine`, `ai`, `network`, `ui`) match
  `Assets/**/<System>/**/*.cs` and `Source/**/<System>/**/*.{h,cpp}` (`Core`,
  `AI`, `Networking`/`Network`, `UI` for the others).
- **`data-files.md`** matches `Assets/**/Data/**/*.json` and `Content/**/Data/**/*.json`
  — JSON only, so C# or C++ in a `Data/` folder does not pick up its file-naming rule.
- **`shader-code.md`** matches shader files by type: `.gdshader`, `.shader`,
  `.hlsl`, `.cginc`, `.compute`, `.shadergraph`, `.usf`, `.ush`, plus `Shaders/**`.
- **`test-standards.md`** matches `Assets/Tests/**/*.cs` and `Source/**/Tests/**/*.{h,cpp}`.
- **`scene-files.md`** is the exception: Godot and Unity scene and asset files are text and have
  rules; Unreal's are binary, so a deny rule blocks edits instead of a rule guiding them.

> **`skill-authoring.md` is the odd one out and deliberately so.** Every other
> rule here scopes a *game* directory; that one scopes the **framework's own**
> authoring paths. It exists because one failure shape kept recurring across
> unrelated subsystems — a step that could not run producing output
> indistinguishable from a step that ran and found nothing. The same mistake in
> nine places is a missing design rule, not nine mistakes.
