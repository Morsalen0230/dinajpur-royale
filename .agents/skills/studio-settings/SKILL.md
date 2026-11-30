---
name: studio-settings
description: "Old name of /project-settings. Prints one line, then runs /project-settings. Only run it when the user types /studio-settings explicitly; never start it on your own."
---

> **Invocation:** `/studio-settings [key | key=value | --local key=value]` — `{ARGS}` below means the text the user typed after `/studio-settings` (blank if none). When you start this skill on your own, take `{ARGS}` from the user's request.

# /studio-settings — old name of /project-settings

Antigravity CLI reserves `/settings` (alias for `/config`) for its built-in settings editor, so this skill is now
`/project-settings` (with `/studio-settings` kept as the alias).

1. Print this line exactly, as the first line of your reply:

   /studio-settings is now /project-settings. Running /project-settings.

2. Run the `project-settings` skill by reading its `SKILL.md` and following it, passing these arguments unchanged
   (none, if this is empty): {ARGS}

Do nothing else here: `/project-settings` does the work.
