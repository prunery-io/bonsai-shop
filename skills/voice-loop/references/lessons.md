# competence-transfer lens

use this reference when the artifact promises that the reader can do or reason about something afterward. it adds verification to the common loop. it is not a separate learner voice or writer cast.

## knowledge contract

declare what this reader already carries and what this artifact introduces. the labels are free-form facts, not a level bucket.

```yaml
reader:
  prereqs:
    - Skills Introduction
  assumed:
    - skill
    - frontmatter
    - progressive disclosure
  introduced:
    - allowed-tools
    - subagent
  outcome: "can diagnose why a skill under-triggers and repair its description"
```

`intro`, `working`, and `advanced` may remain as catalog metadata. they never replace the assumed and introduced lists.

## terms ledger

every term that matters belongs in `assumed` or `introduced`. use the ledger across the set to find:

- an assumed term defined again
- an introduced term used before its owning section
- a new term with no source-supported anchor
- the same term introduced twice
- a term in neither list that forces the writer to guess the reader's knowledge

a cold reader flags an unknown term. the source owner supplies the gloss.

## dependency ledger

for each lesson or section, write two lines:

```text
needs: what the reader must already know
leaves: what the reader can now explain or do
```

use the ledger to catch late prerequisites, duplicated teaching, sections with no new outcome, and adjacent sections with no handoff. do not prescribe a different skeleton merely to create variety.

## verification lenses

choose the ones the artifact earns.

### prior-knowledge audit

find re-teaching, prerequisite recap, analogies over familiar ground, beginner scaffolding, and runway before the actual subject. also find the inverse: promised depth replaced by a summary of the documented surface.

### lost-reader audit

find an introduced term with no anchor, a sentence carrying several new concepts, an instruction with no location, a setup step assumed off-page, or a failure state the reader cannot distinguish from a bug.

### walkthrough

perform every step in order using only declared prerequisites. stop and record the exact divergence when reality and the page disagree. every exercise needs a checkable outcome.

### assessment

verify every question is answerable from the material, distractors are defensibly wrong, grammar does not reveal the answer, assessed surfaces carry no personality beat, and every term appears in the contract.

### container

check whether prose, step, callout, gotcha, table, example, and assessment each hold the kind of content they are meant to hold. reader knowledge can change which container is useful, so cite the contract.

## organic stitching

use the shared stitching method. the knowledge contract controls which links need to be explicit:

- causal or conditional relationships being taught go on the page
- familiar domain relationships can remain compressed
- real procedures earn sequential joins
- a short recognition beat in an opener may stay flat
- never add a gloss or causal bridge only to improve rhythm when the reader already owns it

the default remains relaxed explanatory prose. teaching changes which relationships need stating; it does not require textbook cadence.

## stop condition

the common voice-loop gates must pass, and any promised walkthrough must complete with no unstated prerequisite or failed step. prose that reads beautifully and cannot be followed has failed its job.
