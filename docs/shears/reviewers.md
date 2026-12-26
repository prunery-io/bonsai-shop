# Reviewers

Five review passes over your uncommitted work, or a whole branch, that fix what they find, then report.

![Helen Keller, Paul Blart, Gordon Ramsay and Simon Cowell at the judges' table](../assets/shears/review-squad.jpg)

<!-- kicker: The squad -->
## Who Checks What

| Skill | Pass | What it looks for |
|---|---|---|
| `/housekeeping` | Cleanup | Dead code, leftover debug lines, names that lie, copy-paste, stale docs and comments that narrate history |
| `/gordon-ramsay` | Durability | Double runs, races, work that dies halfway, missing null handling, things that never get cleaned up |
| `/paul-blart` | Security | Untrusted input, leaked secrets and customer data, missing auth checks, the other door into the same room |
| `/helen-keller` | Accessibility | Names for every control, keyboard paths, focus, contrast in both themes, anything only color or hover carries |
| `/simon-cowell` | Acceptance | Every line of the ask with proof, anything added that nobody asked for, and every guess the work made |

Ask for a pass by what it checks, like **run a security review** or **check this for accessibility**, and Claude picks the right one. You can also call one by name. Each one reviews the uncommitted work unless you add `branch`, which covers every commit since the branch split from its base, for a merge request. A path narrows either: `/paul-blart branch src/api`.

<!-- kicker: Walkthrough -->
## A Pass in Action

<!-- demo: housekeeping -->
```text
> /housekeeping

  Edited src/export.ts
  Edited src/export.test.ts
  Edited README.md
  Ran npm run lint && npm test && npm run build

Housekeeping, all under src/:

export.ts: removed a leftover debug log and an unused import, and renamed doStuff to exportRows.

export.test.ts: dropped a skipped test for the old CSV path.

README.md: the export section now names the new flag.

Lint, tests and build pass. Want a commit, a push or a pull request?
```

<!-- kicker: The report -->
## What Comes Back

Each pass ends with a short list, one bullet per finding or per file, with the path and what changed. The last line is always lint, tests and build. A clean pass says so in one line, like `mall's quiet` from Paul Blart or `golden buzzer` from Simon Cowell.

Simon Cowell is the exception to fixing everything: he finishes what's missing and fixes what's off, but reports anything extra and every guess the work made without removing it. Whether those stay is your call.

<!-- qa -->
## Questions

**Will a pass commit or push?**

No. Every pass stops after its report and asks before any commit, push or pull request.

**Can I run them together?**

Run them one after another because each pass edits files, and two at once can trip over each other.
