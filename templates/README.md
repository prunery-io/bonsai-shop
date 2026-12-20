# Templates

Starting points. Bracketed slots are yours to fill; the guidance notes say what belongs in each
section.

| File | Answers | Rewritten when |
|---|---|---|
| `BRAND.md` | Who this is and who it talks to | The company or product changes |
| `VOICE.md` | How that becomes sentences | Rarely, and never per draft |
| `ARCHITECTURE.md` | Why it's built this way | A decision gets made or overturned |
| `PROJECT.md` | What's real, what isn't, what's blocked | Every time somebody ships |
| `PLAN.md` | The intent and the exit tests | A finding changes it |
| `PLAN-PROGRESS.md` | The execution against those tests | The same commit as the work |
| `CLAUDE.md` | How an agent should work in the repo | You catch a behavior worth ruling on |

## The Pairs

`BRAND.md` → `VOICE.md`. Identity and audience settle first, register comes off them. Both are
read by `stance`, `stop-slop`, and `voice-loop`. Pattern enforcement stays in `stop-slop`; a
copy in a project voice file drifts.

`ARCHITECTURE.md` / `PROJECT.md`. Why vs state. The test: if it stays true after you rewrite the
code a different way, it's ARCHITECTURE.

`PLAN.md` / `PLAN-PROGRESS.md`. Intent vs execution. Kept apart because a plan edited to record
progress loses its exit tests.

`CLAUDE.md` points at whichever of these exist.

## Picking a Subset

- Small, no audience: `PROJECT.md` and `CLAUDE.md`
- Outward copy: add `BRAND.md` and `VOICE.md` before the first page ships
- A decision already re-argued twice: add `ARCHITECTURE.md`
- Phased build with real risk of finishing the wrong thing: add the two plan files
