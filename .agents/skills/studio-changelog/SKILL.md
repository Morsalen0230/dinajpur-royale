---
name: studio-changelog
description: "Old name of /write-changelog. Prints one line, then runs /write-changelog. Only run it when the user types /studio-changelog explicitly; never start it on your own."
---

> **Invocation:** `/studio-changelog [version|sprint-number]` — `{ARGS}` below means the text the user typed after `/studio-changelog` (blank if none). When you start this skill on your own, take `{ARGS}` from the user's request.

# /studio-changelog — old name of /write-changelog

Antigravity CLI reserves `/changelog` for its built-in release notes viewer, so this
skill is now `/write-changelog` (with `/studio-changelog` kept as the alias).

1. Print this line exactly, as the first line of your reply:

   /studio-changelog is now /write-changelog. Running /write-changelog.

2. Run the `write-changelog` skill by reading its `SKILL.md` and following it, passing these arguments unchanged
   (none, if this is empty): {ARGS}

Do nothing else here: `/write-changelog` does the work.
