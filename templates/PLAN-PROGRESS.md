# Plan-Progress: Where We Are in `PLAN.md`

Fill in the bracketed parts. Everything unbracketed is the pattern and works as written.

> Live tracker for the plan's phases. `PLAN.md` says what we do and why; this says what is
> actually done. **Update this in the same commit as the work, every session, until the plan is
> complete.** Put that rule in `CLAUDE.md` or `AGENTS.md` too, because a tracker updated at the
> end of a project is a tracker nobody trusted during it.
>
> One line of status per phase up top, detail below. If the project also keeps a running
> narrative log, that stays the plain-speak story and this stays the checklist.

## At a Glance

| Phase | What | Status |
|---|---|---|
| 1 | [short name] | **Done [date]** |
| 2 | [short name] | **In flight** · [what is proven, with the number. Then what is left.] |
| 3 | [short name] | Not started |
| 4 | [short name] | Not started · [scope changed [date], or: its premise has expired, see below] |

*Guidance: the status cell carries the measured result, not a mood. "In flight" on its own tells
a reader nothing they couldn't guess. The version worth writing names what is now proven, with
the number and the date, then what is still open. It runs long, and that is correct: this table
is the thing somebody reads first after two weeks away.*

*Statuses that earn their own word: `not started`, `in flight`, `blocked on [thing]`,
`done [date]`, and `premise expired` for a phase whose reason for existing stopped being true.
That last one matters. A phase that no longer makes sense is worse than an unfinished one,
because it still looks like work.*

---

## Phase 1: [name] · DONE [date]

**Exit test:** [restate it from `PLAN.md`, verbatim.] **[how many of its conditions were met,
and any that were exceeded or substituted.]**

- [x] [what was built] · [the result, with the number and where the write-up lives]
- [x] [what was built] · [...]
- [x] [the measurement] · [the number, the thing it beat or failed to beat, the file it is in]

*Guidance: a checked box saying only "done" is a wasted line. The item worth writing carries
what it produced: the measurement, what it was measured against, and the path to the artifact.
Six weeks later the number is the only part anybody needs.*

*Restating the exit test at the top of each phase, verbatim, is deliberate. It stops a phase
from being declared done against a remembered version of its own bar.*

### Rode Along This Phase

*[Work that happened during the phase without being an exit item. Keep it in its own block so
the exit test stays clean and the drift stays visible. If this block is longer than the exit
items, the phase was really two phases.]*

- [x] [the thing] · [the result]

## Phase 2: [name] · IN FLIGHT

**Exit** ([amended [date]: what moved and why]): [the test as it now stands.]

[When a bar moves, say why in a short paragraph right here. The version worth writing names what
changed underneath the bar rather than just asserting a new number. A bar that moves without a
stated reason reads as a bar that moved because it was going to be missed.]

**Working rule for this phase:** [any constraint specific to this phase. Rented compute, a
frozen dataset, a borrowed environment, a deadline somebody else owns.]

- [x] [done, with the number]
- [x] [done, with the number]
- [ ] [not yet]
  - [sub-item, for the detail that would otherwise crowd the parent line. Nest one level, not
    three.]

**[A bold paragraph for a result that changes the routing.]** [What was asked, how it was asked,
the number, and what it means for what comes next. These paragraphs are where the real content
of a progress file lives.]

**[A bold paragraph for a premise that did not survive measurement.]** [The premise, the test,
the number, and the fact it was wrong. Write these. They are the cheapest thing in the file to
skip and the most expensive thing to have skipped.]

**Routing consequence:** [what is now settled, what is left. State the dials measured dead as
plainly as the ones that worked, because a measured dead end is a result.]

## Phase 3: [name] · NOT STARTED

**Exit:** [the test.]

[If the phase's premise has already changed since the plan was written, say so here rather than
letting somebody discover it when they start. Name what has expired and what replaced it.]

---

## Standing Rules

*[Rules that came out of the work rather than out of the plan. Attributed and dated, because
they carry more weight when a reader can see who set them and when.]*

- [the rule] ([who], [date]). [Why.]

*A real one worth stealing: at every phase turn, re-route on the findings in the best interest
of the overall result, and amend the plan when a finding changes it. That rule is what keeps a
plan from becoming a thing you execute past the point it stopped being right.*

*Another: every number reported carries its own control. A measurement without one is not
evidence and does not go in a table.*
