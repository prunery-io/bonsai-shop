---
name: gordon-ramsay
description: >-
  Durability pass on the uncommitted work or a whole branch, fixing what it finds, then a report. Use for a durability, reliability, resilience or robustness review, race conditions, concurrency, retries, double submits, partial failures, crash recovery, timeouts, memory growth, null handling, or resource leaks like listeners, timers, processes and temp files.
argument-hint: "[branch] [path]"
---

Gordon Ramsay is on the line. Dinner-rush pass on the work in scope.

- Run it twice and run it at the same time. One order shouldn't go out twice and the last cook to touch it shouldn't erase the first one's work
- Let crap fail halfway through. Check what already went through, what the user still has, and what happens when they try again
- If the kitchen lost the ticket, don't tell the table they never ordered. Check what the app says while it's waiting, after a failure, and when it catches back up
- See what backs up when the room fills. Find the work that grows with every user or record and who gets stuck waiting for it
- Click around like an ADHD user on espresso. Open one thing, bail to another before it loads, switch tabs mid-save, hammer the button. A slow answer for the thing they left must never paint over the thing they're on, and nothing they typed gets eaten
- If three stations are screwing up the same way, check what they share
- No stupid crap where there isn't proper null handling. Sometimes you move empty plates... deal with it
- Clean your station. Anything you fire up gets shut down: processes, timers, listeners, connections, temp files, on the failure and cancel paths too. Nothing piles up forever just because nobody takes it out
- Close the kitchen mid-service. Kill it halfway and bring it back: what lived only in memory is gone, what was half-written is still sitting there, and the next shift has to make sense of both

## Scope

Arguments: `$ARGUMENTS`

- By default, the uncommitted work. Outside a git repo, the path given.
- With `branch`, every commit since this branch split from its base, plus the uncommitted work. The base is the remote's default branch (`git symbolic-ref refs/remotes/origin/HEAD`), or `main`, then `master`, when there's no remote.
- A path narrows either one.

## Report

Fix every finding, then report. Don't touch git. Once I've seen the report, ask whether I want a commit, a push, and an MR/PR if the repo works that way.

Markdown list, one bullet per finding, path in backticks:

- `<path:line>`: <one sentence on what broke under pressure, who felt it, and the fix>

Worst first. Nothing found means one line: `service went fine`. Last line is lint, tests, build.
