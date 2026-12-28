---
name: open-pr
description: Open a pull request or merge request for this branch, on GitHub, GitLab or wherever it lives
argument-hint: "[anything the description should say]"
---

Open a pull request for this branch.

$ARGUMENTS

1. Read [host.md](host.md), beside this file, to find the tool for this repo. If one is already open for the branch, give its link and stop.
2. Push the branch if its commits aren't on the remote yet. Never force-push. When the remote branch has moved on, catch up with it and push again.
3. Write the title and the description in the voice that [voice.md](../commit/voice.md), in the commit skill's folder, picks. The title says what changed. The description says what changed and why, then how to check it. When the repo has a template, fill it in.
4. Open it against the repo's default branch, or the one this branch was cut from. Make it a draft when the work isn't finished. On a host with no tool here, give the link that opens one for this branch, with the title and description ready to paste.

When it can't be opened, say why.

`--step` in the arguments means a Trellis line is running this as a step and waits to hear how it went. It's not part of the description. Before your turn ends, call `mcp__trellis__done`: verdict `pass` when a pull request is open, with its number and title in `note`, or verdict `found` with the reason in `note` when it isn't, which stops the line here.

Finish with the link. If this branch has a Trellis montage, add that `/trellis attach` puts it on there.
