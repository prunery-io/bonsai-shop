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

# Ground Truth

A Rundown strips a source to the current facts a reader can use or trust. This skill owns the artifact format and the source-distillation decisions. `stance` owns the voice contract. `stop-slop` owns pattern enforcement.

The existing `assets/gold-standard.html` and `assets/gold-standard.md` remain the layout and mapping references.

Copy the gold standard's section structure, classes, the Prunery warm-dark palette (`prunery-theme/prunery-theme.css`), pill variants, severity badges, phase chips, and note styles. Do not reconstruct or modernize the visual system from this summary.

## Resolve the Reader

The format does not imply `coworker`, beginner, builder, or customer. Declare:

- What the reader knows about the business and product
- Whether they use, build, approve, or depend on it
- Which source vocabulary they already own
- What decision or action the Rundown must support
- Which claims remain uncertain

Default posture is state and assess. Default vantage is reference with decision or update sections where the source requires them. The speaker is an informed internal guide, unless the actual artifact says otherwise.

## The Format

Ship one Markdown and HTML pair with the same basename and meaning.

1. **Header:** `<Subject>: The Rundown`, one plain subject line, source count and date
2. **Lede:** the smallest honest description of what the thing is
3. **Problem it solves:** only concrete pain supported by the source
4. **Nutshell:** scope, included work, first target, and explicit deferrals
5. **Reality check:** current assets, real blocker, paired unblock, risk, and staffing when supported
6. **Buckets:** capability spine, phase, reality tag, real work, and source-backed notes
7. **Mostly air:** future-phase claims, vapor, and naming that should not carry a decision
8. **What gates this:** dependencies that actually block progress
9. **Gotchas:** specific consequences, highest severity first

Every blocker carries the clearest known unblock path. When the unblock is unknown, say that and name the decision needed to discover it. Do not invent an answer to make the layout feel complete.

## Source Pass

Read every source before writing. Separate:

- Current observed capability
- Committed scope
- Proposal or future state
- Assumption
- Opinion
- Unresolved claim

Keep uncertainty attached to each claim. Never turn `planned` into `supports`, or a preference into a requirement.

## Content Cuts

Cut material that does not serve the resolved reader or current artifact job:

- Builder detail for a non-builder reader
- Status theater and roadmap noise outside a genuine update section
- Repeated rationale already visible in the source or decision
- Unsupported feature, benefit, metric, example, or severity
- Objection handling and pitch setup in reference sections
- Code tutorial outside a declared builder or procedure section

Keep:

- Commands and steps the reader performs
- Trust, security, scope, and failure details needed for a decision
- Real examples and checked numbers
- A code map when builders are declared readers
- The distinction between fact, inference, judgment, and unknown

## Style and Enforcement

Use the resolved contract and nearest voice. The Rundown format does not carry a hidden coworker voice.

Run `stop-slop` after drafting. Its existing phrase, structure, and example references are canonical. Do not duplicate the full banned list here.

The format-specific rules that remain:

- Pills summarize real list entries; they do not manufacture a slogan
- Severity reflects source-backed consequence, not emotional emphasis
- Current state and future state stay visibly separate
- Blocker and unblock receive equal structural weight
- Headings name the content
- Twin files remain identical in meaning

## Verification

- Every claim traces to a source, or is marked as inference, judgment, or unknown
- Every number matches the source
- Every blocker has a source-supported unblock or an explicit unknown
- Deferred work is not presented as current capability
- The reader contract matches the vocabulary and depth
- Hard stop-slop patterns pass; heuristic hits were judged in context
- HTML renders, tags balance, and twins match
- `voice-loop` runs when the Rundown will be shared or reviewed
