# templates

Starting points. Bracketed slots are yours to fill; the guidance notes say what belongs in each
section.

| file | answers | rewritten when |
|---|---|---|
| `BRAND.md` | who this is and who it talks to | the company or product changes |
| `VOICE.md` | how that becomes sentences | rarely, and never per draft |
| `ARCHITECTURE.md` | why it's built this way | a decision gets made or overturned |
| `PROJECT.md` | what's real, what isn't, what's blocked | every time somebody ships |
| `PLAN.md` | the intent and the exit tests | a finding changes it |
| `PLAN-PROGRESS.md` | the execution against those tests | the same commit as the work |
| `CLAUDE.md` | how an agent should work in the repo | you catch a behavior worth ruling on |

## the pairs

`BRAND.md` → `VOICE.md`. Identity and audience settle first, register comes off them. Both are
read by `stance`, `stop-slop`, and `voice-loop`. Pattern enforcement stays in `stop-slop`; a
copy in a project voice file drifts.

`ARCHITECTURE.md` / `PROJECT.md`. Why vs state. The test: if it stays true after you rewrite the
code a different way, it's ARCHITECTURE.

`PLAN.md` / `PLAN-PROGRESS.md`. Intent vs execution. Kept apart because a plan edited to record
progress loses its exit tests.

`CLAUDE.md` points at whichever of these exist.

## picking a subset

- small, no audience: `PROJECT.md` and `CLAUDE.md`
- outward copy: add `BRAND.md` and `VOICE.md` before the first page ships
- a decision already re-argued twice: add `ARCHITECTURE.md`
- phased build with real risk of finishing the wrong thing: add the two plan files
