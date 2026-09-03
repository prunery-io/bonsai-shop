# [project]: the plan ([version])

Fill in the bracketed parts. Everything unbracketed is the pattern and works as written.

> This is the execution plan. It says what we do and why. `PLAN-PROGRESS.md` says what is
> actually done, and the two are separate files on purpose: a plan you edit to record progress
> stops being a plan and turns into a diary with no exit tests in it.
>
> The decisions below are **locked defaults**, not open questions. That word does the work. A
> plan full of options is a plan that gets re-argued every session, and re-arguing costs more
> than being wrong about a reversible call.

[One paragraph: what this plan synthesizes. A design doc, an outside review, prior measurements,
the state of the thing on disk. Name the files, so a reader can go check.]

## ground truth we're building on

[Three to six bullets of what is already known and settled, each stating where it came from.
This section exists to stop re-litigation, so write it as facts with sources rather than as
assumptions.]

- **[the settled fact].** [Where it was measured or decided, and the consequence for this plan.]
- **[the settled fact].** [...]

*Guidance: if you can't name where a bullet came from, it belongs under open questions instead.
The whole value of this section is that it is checkable.*

## the pivot

*Use this section when the plan replaces an earlier one. Delete it on a first plan.*

**[One bold paragraph: the change, in the words you'd use out loud. What we keep, what shrinks,
what gets bought instead of built.]**

### locked decisions

[A numbered list. Each entry is a decision plus the reason it holds. Number them, because you
will refer to "decision 3" in a commit message and in `PLAN-PROGRESS.md`.]

0. **[the decision that is a law rather than a preference]** ([who], [date], [the doc of
   record]). [Why it does not get re-litigated, and what breaks if somebody works around it.]

1. **[the decision].** [The reason. Where a decision is non-negotiable, say why in the
   decision itself.]

2. **[the decision].** [...]

*Guidance on amending one: strike the old text with `~~tildes~~` and write the new call
underneath, dated and attributed. Do not delete the original. Six weeks later the question is
always "did we already think about this", and a clean file cannot answer it. The struck text is
the answer.*

Worked example of an amended decision, from a real plan:

> 1. **Model scope v1 = lead + bass + drums.** ~~Drums are served by an off-the-shelf path in
>    the harness; a drum head gets trained later on pseudo-labels.~~ **This delegation was
>    overturned by [name] on [date], and it was made on day one with none of the data in hand.**
>    Drums are in, decided and built [date]: 100% round-trip on all 522 drum charts, and as of
>    [date] drums is the only instrument clearing the generation gate.

## the success bar

**[Concrete, and in parts if it has parts. Each part is a number or a state somebody else could
check without asking you what you meant.]**

1. **[name of the bar].** [The measurement, the thing it is measured against, and where the
   result lives.]
2. **[name of the bar].** [...]

*Guidance: a bar with no baseline is not a bar. "Beat the majority-class baseline on the frozen
eval set" is checkable; "improve accuracy" is a wish. If the baseline turns out to be somebody
else's number rather than yours, that is an amendment, and it is a common one.*

*Also state what counts as a failure that looks like a success. The real plan this template
came from has a line saying under-charting a correct dense chart is a fail rather than a win,
because the obvious metric would have scored it as an improvement.*

## [the domain rule]

*Optional, and the most valuable section in the source plan. Use it when your problem has one
governing rule that every gate and metric has to respect, and where the obvious metric would
get it backwards.*

**[The rule, stated once, in bold.]**

[Then the regions, cases, or tiers it splits into, and what is correct in each. The point is
that "correct" differs by region and a single global metric would flag the right answer as
wrong in at least one of them.]

**Consequence for every quality gate:** [what a metric must judge, and what it must not mistake
for an error.]

## the phases

[Run them back to back, one handoff per phase. Each one gets a goal, the work, and an exit test
written **before** the work starts.]

### phase 1: [name] *([where it runs, what it mostly is])*

**Goal:** [the single most decision-relevant thing this phase settles. One sentence. If the goal
is "build the X", ask what you learn by building it, and lead with that instead.]

- [work item]
- [work item]

**Exit:** [the test. Specific enough that a reader can tell whether it passed without asking
you. List every condition; "and it works" is not one of them.]

### phase 2: [name] *([where])*

**Goal:** [...]

**Exit:** [...]

*Guidance: phase order is usually the argument rather than the work. Put the phase that could
kill the project first, even when it is the least fun one, and say in its goal what result would
reopen or close the whole plan.*

## amendment [date]: [what we got wrong]

*Amendments live at the bottom, dated, one section each, and they are the honest part of the
document. Write the finding, then what it costs the plan, then what it changes in the phases
above. Then go back up and strike what it overturned.*

### [the finding]

[What was believed, what was measured, and the number. Then the consequence.]

### carried into the phases

[The concrete edits this amendment makes upstream, so the phases and this section cannot drift
apart.]

## open questions

[The things genuinely not decided. Keep this list honest and short. Anything here that has been
sitting for a month is either a decision nobody wants to make or a decision that was made
implicitly, and both are worth naming.]

- [the question, and what would answer it]
