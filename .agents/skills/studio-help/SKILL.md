---
name: studio-help
description: "Old name of /next-step. Prints one line, then runs /next-step. Only run it when the user types /studio-help explicitly; never start it on your own."
---

> **Invocation:** `/studio-help [optional: what you just finished, e.g. 'finished design-review' or 'stuck on ADRs']` — `{ARGS}` below means the text the user typed after `/studio-help` (blank if none). When you start this skill on your own, take `{ARGS}` from the user's request.

# /studio-help — old name of /next-step

Antigravity CLI reserves `/help` for its built-in command reference, so this skill is now
`/next-step` (with `/studio-help` kept as the alias).

1. Print this line exactly, as the first line of your reply:

   /studio-help is now /next-step. Running /next-step.

2. Run the `next-step` skill by reading its `SKILL.md` and following it, passing these arguments unchanged
   (none, if this is empty): {ARGS}

Do nothing else here: `/next-step` does the work.
