---
name: stance
description: "Resolve the voice contract for human-facing writing: what the reader already knows, how the speaker relates to them, what the prose is doing, how sure it is, what kind of document it is, and how ideas join"
allowed-tools: Read
---

# Voice Controls

Voice is a social and informational situation. Resolve that situation, then let the sentences follow.

Named tones are useful shorthand. They live with `tone`, as recipes rather than closed modes: a peer tone can explain to someone with low project knowledge, and a teaching tone can assume deep domain knowledge. Change the control that is wrong and leave the others alone.

Read `references/controls.md` before drafting or restancing a long artifact.

## The Inclusion Gate

Before a sentence earns its place, compare it with the reader contract:

- Visible now or already known: cut it
- Missing and required for the task: explain it
- Missing but irrelevant to the task: cut it
- Project-specific term the reader lacks: gloss it once, inline
- Relationship between claims the reader cannot derive: put the link on the page

`A monorepo. Every project lives in its own subfolder.` passes every pattern check and still fails this gate when the reader has the tree open. `nothing in apps/ imports another app` earns the line because the layout cannot show the rule.

## Resolve the Six Controls

Write one short sentence for each control that matters. Omit any that match the default.

1. **Reader knowledge.** What is visible, known from the reader's trade, known from this project or organization, learned from prerequisites, and genuinely missing.
2. **Speaker relationship.** Who speaks, who owns the artifact, how close the two people are, and what permission the speaker has to advise, challenge, teach, or direct.
3. **Explanatory posture.** What the prose is doing: answering, reporting, stating, explaining, teaching, instructing, deciding, or persuading. Combine them only when the artifact really has more than one job.
4. **Uncertainty.** Which claims are known, inferred, likely, preferred, or unknown, and what evidence would change them.
5. **Document vantage.** What kind of object the reader is holding. Set a document default and declare section exceptions where needed.
6. **Organic stitching.** How this voice tends to carry supported relationships between ideas. Write a preference in prose, never a quota.

## Hard Speaker Rules

The speaker is never accidentally outside their own artifact.

- A product speaks as itself to the person using it
- Never narrate an operator's internal work to that system's users
- Whoever's name is on the thing is the speaker, never the subject

These rules override every tone and surface inference.

## Chrome Has No Prose Budget

A login screen, field, button, nav item, tab, empty state, error, settings row, table header, or badge gets a label. Allowed additions are limited to an invisible constraint, an actionable error, a one-line empty state with an action, and a destructive or legal confirmation.

This is a surface constraint, not a low-explanation tone. A training app and a support app follow it too.

## Restance

`restance this` means:

1. Infer the current six-control contract from the request, surface, source, and governing voice
2. Identify the control causing the miss
3. Change that control and any dependency it genuinely affects
4. Rewrite the artifact under the new contract
5. Run `stop-slop` on the result

Do not reset every control because one was wrong. The common repair is smaller: keep the reader and voice, change the posture from compressed assertion to relaxed explanation; or keep the teaching goal, raise assumed knowledge to match the prerequisites.

`restance` with no target means the last artifact touched. Report the control changes in one line after the rewrite unless the user asked for only the artifact.

## Order of Operations

1. Hard behavior and surface constraints
2. Governing voice or brand, nearest-first
3. Resolved control contract
4. Content selection through the inclusion gate
5. Draft
6. `stop-slop` pattern enforcement
7. A stitching pass when the subtractive edits left chopped prose

Stop-slop may cut a bad construction. It may not lower the reader's knowledge, change the speaker relationship, flatten a lesson into reference, or erase real uncertainty. Stitching repairs joins under the contract; it does not choose a new one in secret.

## Quick Check

- What can the reader see right now?
- What do they know from their trade, this project, and prior material?
- What are they here to get done?
- Who is allowed to say what to whom?
- Is this claim known, inferred, preferred, or unknown?
- What is the page doing in this section?
- Do adjacent ideas need their relationship stated?
- Did a tone answer a question the source never asked?

The explaining assumptions that most often leak into clean sentences remain in `references/explaining-tells.md`.
