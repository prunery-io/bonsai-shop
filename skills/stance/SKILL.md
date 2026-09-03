---
name: stance
description: >
  Resolve or revise the composable voice contract for human-facing writing: what the reader
  can see and already knows, how the speaker relates to them, whether the prose answers,
  reports, explains, teaches, instructs, or persuades, how uncertainty is expressed, the
  document's vantage, and how ideas are stitched. Use before drafting or restancing prose,
  when output is over-explained or condescending, or when the user names a compatibility
  preset such as shorts, coworker, stranger, suit, learner, customer, or blunt. Pair with
  stop-slop after drafting for pattern enforcement.
metadata:
  trigger: writing or editing human-facing prose; restance; reader knowledge or relationship changes; explanatory posture or document vantage needs tuning; a compatibility preset is named
---

# voice controls

voice is a social and informational situation. resolve that situation, then let the sentences follow.

the old stance names stay available because they are useful shorthand. they are recipes in `references/presets.md`, not closed modes. `coworker` can explain to someone with low project knowledge. `learner` can assume deep domain knowledge. `customer` can carry technical vocabulary. change the control that is wrong and leave the others alone.

read `references/controls.md` before drafting or restancing a long artifact. read `references/presets.md` only when a preset is named or the surface has an obvious recurring recipe.

## the inclusion gate

before a sentence earns its place, compare it with the reader contract:

- visible now or already known: cut it
- missing and required for the task: explain it
- missing but irrelevant to the task: cut it
- project-specific term the reader lacks: gloss it once, inline
- relationship between claims the reader cannot derive: put the link on the page

`A monorepo. Every project lives in its own subfolder.` passes every pattern check and still fails this gate when the reader has the tree open. `nothing in apps/ imports another app` earns the line because the layout cannot show the rule.

## resolve the six controls

write one short sentence for each control that matters. omit any that match the default.

1. **reader knowledge.** what is visible, known from the reader's trade, known from this project or organization, learned from prerequisites, and genuinely missing.
2. **speaker relationship.** who speaks, who owns the artifact, how close the two people are, and what permission the speaker has to advise, challenge, teach, or direct.
3. **explanatory posture.** what the prose is doing: answering, reporting, stating, explaining, teaching, instructing, deciding, or persuading. combine them only when the artifact really has more than one job.
4. **uncertainty.** which claims are known, inferred, likely, preferred, or unknown, and what evidence would change them.
5. **document vantage.** what kind of object the reader is holding. set a document default and declare section exceptions where needed.
6. **organic stitching.** how this voice tends to carry supported relationships between ideas. write a preference in prose, never a quota.

## hard speaker rules

the speaker is never accidentally outside their own artifact.

- on the user's own products, the user is the speaker and never a character
- a product speaks as itself to the person using it
- never narrate an operator's internal work to that system's users
- whoever's name is on the thing is the speaker, never the subject

these rules override every preset and surface inference.

## chrome has no prose budget

a login screen, field, button, nav item, tab, empty state, error, settings row, table header, or badge gets a label. allowed additions are limited to an invisible constraint, an actionable error, a one-line empty state with an action, and a destructive or legal confirmation.

this is a surface constraint, not a low-explanation preset. a training app and a support app follow it too.

## restance

`restance this` means:

1. infer the current six-control contract from the request, surface, source, and governing voice
2. identify the control causing the miss
3. change that control and any dependency it genuinely affects
4. rewrite the artifact under the new contract
5. run `stop-slop` on the result

do not reset every control because one was wrong. the common repair is smaller: keep the reader and voice, change the posture from compressed assertion to relaxed explanation; or keep the teaching goal, raise assumed knowledge to match the prerequisites.

`restance` with no target means the last artifact touched. report the control changes in one line after the rewrite unless the user asked for only the artifact.

## order of operations

1. hard behavior and surface constraints
2. governing voice or brand, nearest-first
3. resolved control contract
4. content selection through the inclusion gate
5. draft
6. `stop-slop` pattern enforcement
7. `voice-loop` when the copy has to survive adversarial review

stop-slop may cut a bad construction. it may not lower the reader's knowledge, change the speaker relationship, flatten a lesson into reference, or erase real uncertainty. voice-loop verifies the contract; it does not choose a new one in secret.

## quick check

- what can the reader see right now?
- what do they know from their trade, this project, and prior material?
- what are they here to get done?
- who is allowed to say what to whom?
- is this claim known, inferred, preferred, or unknown?
- what is the page doing in this section?
- do adjacent ideas need their relationship stated?
- did a preset answer a question the source never asked?

the explaining assumptions that most often leak into clean sentences remain in `references/explaining-tells.md`.
