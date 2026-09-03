---
name: ground-truth
description: >
  Turn a bloated, hyped, or sprawling source into an honest scannable Rundown for the
  people who use or rely on the thing. Produces a paired Markdown and styled HTML artifact
  titled "<Subject>: The Rundown" using the bundled gold standard. Resolve the composable
  voice contract from the actual reader and source, then run stop-slop and source
  verification. Use to distill a sales deck, spec, or product doc into current scope,
  real work, blockers, unblocks, and gotchas.
---

# ground truth

a Rundown strips a source to the current facts a reader can use or trust. this skill owns the artifact format and the source-distillation decisions. `stance` owns the voice contract. `stop-slop` owns pattern enforcement.

the existing `assets/gold-standard.html` and `assets/gold-standard.md` remain the layout and mapping references.

copy the gold standard's section structure, classes, the prunery warm-dark palette (`shared/prunery-theme.css`), pill variants, severity badges, phase chips, and note styles. do not reconstruct or modernize the visual system from this summary.

## resolve the reader

the format does not imply `coworker`, beginner, builder, or customer. declare:

- what the reader knows about the business and product
- whether they use, build, approve, or depend on it
- which source vocabulary they already own
- what decision or action the Rundown must support
- which claims remain uncertain

default posture is state and assess. default vantage is reference with decision or update sections where the source requires them. the speaker is an informed internal guide, unless the actual artifact says otherwise.

## the format

ship one Markdown and HTML pair with the same basename and meaning.

1. **header:** `<Subject>: The Rundown`, one plain subject line, source count and date
2. **lede:** the smallest honest description of what the thing is
3. **problem it solves:** only concrete pain supported by the source
4. **nutshell:** scope, included work, first target, and explicit deferrals
5. **reality check:** current assets, real blocker, paired unblock, risk, and staffing when supported
6. **buckets:** capability spine, phase, reality tag, real work, and source-backed notes
7. **mostly air:** future-phase claims, vapor, and naming that should not carry a decision
8. **what gates this:** dependencies that actually block progress
9. **gotchas:** specific consequences, highest severity first

every blocker carries the clearest known unblock path. when the unblock is unknown, say that and name the decision needed to discover it. do not invent an answer to make the layout feel complete.

## source pass

read every source before writing. separate:

- current observed capability
- committed scope
- proposal or future state
- assumption
- opinion
- unresolved claim

keep uncertainty attached to each claim. never turn `planned` into `supports`, or a preference into a requirement.

## content cuts

cut material that does not serve the resolved reader or current artifact job:

- builder detail for a non-builder reader
- status theater and roadmap noise outside a genuine update section
- repeated rationale already visible in the source or decision
- unsupported feature, benefit, metric, example, or severity
- objection handling and pitch setup in reference sections
- code tutorial outside a declared builder or procedure section

keep:

- commands and steps the reader performs
- trust, security, scope, and failure details needed for a decision
- real examples and checked numbers
- a code map when builders are declared readers
- the distinction between fact, inference, judgment, and unknown

## style and enforcement

use the resolved contract and nearest voice. the Rundown format does not carry a hidden coworker voice.

run `stop-slop` after drafting. its existing phrase, structure, and example references are canonical. do not duplicate the full banned list here.

the format-specific rules that remain:

- pills summarize real list entries; they do not manufacture a slogan
- severity reflects source-backed consequence, not emotional emphasis
- current state and future state stay visibly separate
- blocker and unblock receive equal structural weight
- headings name the content
- twin files remain identical in meaning

## verification

- every claim traces to a source, or is marked as inference, judgment, or unknown
- every number matches the source
- every blocker has a source-supported unblock or an explicit unknown
- deferred work is not presented as current capability
- the reader contract matches the vocabulary and depth
- hard stop-slop patterns pass; heuristic hits were judged in context
- HTML renders, tags balance, and twins match
- `voice-loop` runs when the Rundown will be shared or reviewed
