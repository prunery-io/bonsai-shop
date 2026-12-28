---
name: commit
description: Commit this work in the person's own voice, with only its files staged
argument-hint: "[what to commit, or anything the message should say]"
---

Commit the work that's done.

$ARGUMENTS

1. Look first: `git status`, the diff, and what's already staged. Stage only the files this work changed. Leave out unrelated changes, secrets and local config, and say what you left.
2. Write the message in the voice that [voice.md](voice.md), beside this file, picks. Read it every time.
3. Commit. Let the repo's hooks run, and never skip them. If a hook refuses, fix what it found when that's part of this work, then commit again.

Don't push, and don't amend a commit that's already pushed.

When there's nothing to commit, or it can't go through, say why.

`--step` in the arguments means a Trellis line is running this as a step and waits to hear how it went. It's not part of the message. Before your turn ends, call `mcp__trellis__done`: verdict `pass` when it went through, with the commit's short hash and subject in `note`, or verdict `found` with the reason in `note` when it didn't, which stops the line here.

Finish with the hash and the subject.
