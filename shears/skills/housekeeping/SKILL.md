---
name: housekeeping
description: >-
  Cleanup pass on the uncommitted work or a whole branch, fixing as it goes, then a one-line-per-file report. Use for a cleanup, tidy-up, code cleanup, refactor pass, dead code, unused imports or CSS, leftover debug logs or console logs, TODOs, bad names, copy-paste, stale comments or stale docs before a commit.
argument-hint: "[branch] [path]"
---

Housekeeping pass on the work in scope.

- No W3Schools BS
- No spaghetti code or unreadable code golf
- No magic strings
- No copypasta. If it already exists, use it or improve it
- No names that lie. `utils2` and `handleStuff` aren't names, they're cries for help
- No useless comments:
  - Comments only say what the code does and not what changed so no "used to" / "now" / "no longer" trash
  - No stories or prose. Only gotchas and relevant information
- No leftover debug lines or console logs or stupid gremlins
- No security holes or dummy boi vulnerabilities left sitting there
- Kill unused and stale code, vars, CSS, imports, files, etc
  - No inline CSS trash or one off styles. Clean CSS structure
  - CSS isn't dead just cuz grep can't find `.btn.small.warn` in one piece. JS glues classes on at runtime, so check each one before you go murdering a button.
- Dont be a camp counselor... use the word people already look for in anything somebody has to read. "make it" is for friendship bracelets, not enterprise software
- Update the repo docs that apply (architecture, project, progress, README, etc)
- Tests all pass

## Scope

Arguments: `$ARGUMENTS`

- By default, the uncommitted work. Outside a git repo, the path given.
- With `branch`, every commit since this branch split from its base, plus the uncommitted work. The base is the remote's default branch (`git symbolic-ref refs/remotes/origin/HEAD`), or `main`, then `master`, when there's no remote.
- A path narrows either one.

Fix everything, then report as a Markdown list, one bullet per file, path in backticks:

- `<path>`: <one sentence on what you cleaned>

One file per bullet, never several files inside one. Drop the shared directory prefix if every path has it and say it once above the list. Nothing found means one line: `house is clean`. Last line is lint, tests, build. Nothing else.

Don't touch git. Once I've seen the report, ask whether I want a commit, a push, and an MR/PR if the repo works that way.
