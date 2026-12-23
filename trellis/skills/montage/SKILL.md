---
name: montage
description: Walk what this work changed and keep the proof as a Trellis montage, a step-by-step screenshot walkthrough plus the commits, tickets and checks behind it.
argument-hint: "[optional flow, ticket or commit range]"
---

Show the work doing its job, step by step, so nobody has to take your word for it.

$ARGUMENTS

1. Find the scope: the branch's commits against its base (`git log --oneline <base>..HEAD`), the uncommitted diff if nothing is committed, and any ticket or pull request that the branch name, the commits or the arguments mention. If the arguments name a flow, a ticket or a range, that is the scope.
2. Name what the work was supposed to do: the ticket's ask, or the change's point in one line. That is the montage's title.
3. If the change has a screen, walk it in the browser you have: the Desktop preview pane, the Claude Browser pane, or Chrome. Each state that proves something is a `capture` step through `mcp__trellis__montage`:
   - Get to the state first: navigate, click, fill.
   - Confirm it from the page text before capturing: read the page or take its snapshot, and check that what the caption claims is on it. Never capture a state you haven't confirmed.
   - Then send `{ kind: "capture", caption, browser, target }`. `browser` is `preview`, `browser` or `chrome`; `target` is the preview's `serverId` or the tab id you are driving. Trellis takes the screenshot itself. Don't take one yourself: it would only cost tokens.
   - If the tool answers that a step doesn't match its caption, fix the page state and reshoot that step with `replace`.
   - Cover the states people forget: empty, error, a long name, the second run.
4. Add the proof that isn't a screen as its own steps: `commit` (the SHA, with what it makes true), `ticket` (the key, with which part of the ask is met), `mr` (a pull request number), `file` (a config, migration or doc that carries the change), `note` (a check you ran and what came back).
5. The first call passes `title` and gets a key back; every call after passes `montage` with that key. If you will walk a page, pass `browser` and `target` on that first call too: a montage set to video starts recording right then, and the answer says so. While it records, move at a steady pace and don't wander off the flow.
6. A caption says what the step proves, not what the thing is called. "An empty name now shows the error under the field" beats "Validation commit".
7. If a piece doesn't do what it should, keep the step with `ok: false`, caption what went wrong, and keep going. A montage that only shows the good parts proves nothing.
8. Finish with the key and one line per failed or mismatched step. The person reviews it on the Montage tab, flags anything off, and builds the PDF or attaches it to the pull request from there. Don't attach it yourself: who sees the screenshots is theirs to decide. If this ran as a Trellis check, call `mcp__trellis__done` last.

Don't change code during a montage. It's proof, not a fix.
