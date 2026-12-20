# Competence-Transfer Lens

Use this reference when the artifact promises that the reader can do or reason about something afterward. It adds verification to the common loop. It is not a separate learner voice or writer cast.

## Knowledge Contract

Declare what this reader already carries and what this artifact introduces. The labels are free-form facts, not a level bucket.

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

`intro`, `working`, and `advanced` may remain as catalog metadata. They never replace the assumed and introduced lists.

## Terms Ledger

Every term that matters belongs in `assumed` or `introduced`. Use the ledger across the set to find:

- An assumed term defined again
- An introduced term used before its owning section
- A new term with no source-supported anchor
- The same term introduced twice
- A term in neither list that forces the writer to guess the reader's knowledge

A cold reader flags an unknown term. The source owner supplies the gloss.

## Dependency Ledger

For each lesson or section, write two lines:

```text
needs: what the reader must already know
leaves: what the reader can now explain or do
```

Use the ledger to catch late prerequisites, duplicated teaching, sections with no new outcome, and adjacent sections with no handoff. Do not prescribe a different skeleton merely to create variety.

## Verification Lenses

Choose the ones the artifact earns.

### Prior-Knowledge Audit

Find re-teaching, prerequisite recap, analogies over familiar ground, beginner scaffolding, and runway before the actual subject. Also find the inverse: promised depth replaced by a summary of the documented surface.

### Lost-Reader Audit

Find an introduced term with no anchor, a sentence carrying several new concepts, an instruction with no location, a setup step assumed off-page, or a failure state the reader cannot distinguish from a bug.

### Walkthrough

Perform every step in order using only declared prerequisites. Stop and record the exact divergence when reality and the page disagree. Every exercise needs a checkable outcome.

### Assessment

Verify every question is answerable from the material, distractors are defensibly wrong, grammar does not reveal the answer, assessed surfaces carry no personality beat, and every term appears in the contract.

### Container

Check whether prose, step, callout, gotcha, table, example, and assessment each hold the kind of content they are meant to hold. Reader knowledge can change which container is useful, so cite the contract.

## Organic Stitching

Use the shared stitching method. The knowledge contract controls which links need to be explicit:

- Causal or conditional relationships being taught go on the page
- Familiar domain relationships can remain compressed
- Real procedures earn sequential joins
- A short recognition beat in an opener may stay flat
- Never add a gloss or causal bridge only to improve rhythm when the reader already owns it

The default remains relaxed explanatory prose. Teaching changes which relationships need stating; it does not require textbook cadence.

## Stop Condition

The common voice-loop gates must pass, and any promised walkthrough must complete with no unstated prerequisite or failed step. Prose that reads beautifully and cannot be followed has failed its job.
