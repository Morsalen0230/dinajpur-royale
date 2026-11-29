---
name: changelog
description: "Old name of /write-changelog. Prints one line, then runs /write-changelog. Only run it when the user types /changelog explicitly; never start it on your own."
---

> **Invocation:** `/changelog [version|sprint-number]` — `{ARGS}` below means the text the user typed after `/changelog` (blank if none). When you start this skill on your own, take `{ARGS}` from the user's request.

# /changelog — old name of /write-changelog

Several AI tools keep `/changelog` for a command of their own, so this skill is now
`/write-changelog`.

1. Print this line exactly, as the first line of your reply:

   /changelog is now /write-changelog. Running /write-changelog.

2. Run the `write-changelog` skill by reading its `SKILL.md` and following it, passing these arguments unchanged
   (none, if this is empty): {ARGS}

Do nothing else here: `/write-changelog` does the work.
