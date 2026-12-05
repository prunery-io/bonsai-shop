---
description: housekeeping pass on the uncommitted work
argument-hint: "[optional path]"
---

housekeeping pass on the uncommitted work $ARGUMENTS. no w3schools bullshit, no useless comments, comments say what the code does and not what changed so no "used to" / "now" / "no longer", no leftover debug lines or console logs, no turbo encabulator word vomit in any content you touched. no security holes or dummy boi vulnerabilities left sitting there. kill unused and stale code, vars, css, imports, files. css isn't dead just cuz grep can't find `.btn.small.warn` in one piece. js glues classes on at runtime, so check each one before you go murdering a button. dont be a camp counselor... use the word people already look for in app interactions. "make it" is for friendship bracelets, not enterprise software. update the repo docs that apply (architecture, project, progress, readme). tests all pass.

report as a markdown list, one bullet per file, path in backticks:

- `<path>`: <one sentence on what you cleaned>

one file per bullet, never several files inside one. drop the shared directory prefix if every path has it and say it once above the list. last line is lint, tests, build. nothing else.

once i sign off on that report, ask whether i want a commit, a push, and an MR if the repo works that way. don't touch git before i answer.
