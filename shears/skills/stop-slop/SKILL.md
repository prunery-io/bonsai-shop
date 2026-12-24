---
name: stop-slop
description: "Strip the phrases and sentence shapes that make prose read synthetic, dense or corporate. Run after a draft exists, or on any text that reads like AI wrote it"
allowed-tools: Read
---

# Stop Slop

This is pattern enforcement. It catches what can be named in a phrase, sentence, or small local window. It does not decide what the prose should mean or who it is talking to.

Resolve `stance` first. Draft under that contract. Run this pass on the result. If the scrub damages the relationships between ideas, the stitching pass in `tone` repairs them without changing the contract, then returns the edited text here for final enforcement.

## Certification Boundary

A clean result applies only to the exact text this skill inspected. Any later mutation, including a voice, warmth, humor, polish, or stitching pass, invalidates that result. Rerun the full hard and heuristic scan after the last edit. Nothing may rewrite the artifact after final enforcement and still call it clean.

Voice never outranks a hard pattern. A governing voice may help choose among clean phrasings, but it cannot authorize banned vocabulary, a rejected sentence shape, or manufactured specificity. If personality requires unsupported content, leave the personality slot empty.

## Ownership Boundary

This skill owns:

- Literal hard bans and substitutions in `references/phrases.md`
- Sentence and local paragraph shapes in `references/structures.md`
- The before and after calibrations in `references/examples.md`
- Local repetition such as template echo, repeated openings, and connective monoculture
- Readability defects visible in the sentence itself: stacked ideas, vague referents, sprawl, and compressed noun labels

This skill does not own:

- Whether the reader already knows or can see a fact
- Whether the speaker is a peer, instructor, product, operator, or outside narrator
- Whether a section answers, explains, teaches, instructs, updates, or persuades
- Whether uncertainty is factual, inferred, judgment, or unknown
- Whether the page is reference, procedure, lesson, decision, update, or interface
- How the full document carries relationships between ideas

When a finding requires one of those decisions, return it to the resolved voice contract. Do not invent a local pattern rule to cover it.

## Two Classes of Finding

### Hard Patterns

These fail when they appear in authored prose outside quoted material, code, paths, or exact source text:

- Em dash or en dash
- Literal AI vocabulary with no honest synonym: delve, a testament to, in the realm of, navigating the complexities, it's worth noting that, fast-paced world, a symphony of, rich tapestry, underscores the importance, pivotal role
- Chatbot preambles, sign-offs, and trailing offers
- Reassurance phrases on the hard list
- A staged `not X, Y` contrast used as rhetoric
- A recap paragraph or aphoristic closer that adds no fact
- A sentence over 30 words
- A ", so" that hands the reader a conclusion they already had. Newer models put one on nearly every fact. Search the draft for ", so" and keep one only when the sentence breaks or loses a fact without it
- A writer note about sources in reader-facing text: "the docs don't say", "the docs this lesson draws on", "my call", "my judgment". Give the reader the move ("check X before you rely on it") or cut it

### Heuristic Patterns

These are suspects, not automatic defects:

- Three parallel items
- Passive voice
- More than one comma
- An adverb
- A demonstrative subject
- Repeated sentence frames
- A long sentence
- A common connective used several times
- A day, time, or concrete detail that may be manufactured

Inspect the local window. Technical prose, real enumerations, deliberate parallel formats, direct quotes, and lived specifics can be correct. A grep points at the line; judgment decides whether the pattern is doing bad work.

## The Pass

1. Protect exact material: code, commands, paths, URLs, names, numbers, quoted source, frontmatter, and facts.
2. Run the hard-pattern scan. Fix every authored hit.
3. Run the heuristic scan. Inspect every hit in context and keep the ones that earn their shape.
4. Read each edited paragraph once for damage: missing subject, orphaned pronoun, deleted premise, broken step order, or uncertainty detached from its claim.
5. Hand the full draft to organic stitching when the subtractive edits left chopped mechanism prose.
6. After stitching or any other wording pass, rerun this entire pass on the exact final text.

## The Default Repair

Most pattern fixes are subtractive. Cut the foil, teaser, third beat, restatement, mood tag, or performative closer. Do not swap one tell for a synonym.

Four things are protected because they carry meaning:

- A gloss the reader contract requires
- A causal or conditional link the reader cannot derive
- A real step, location, success check, or consequence
- Uncertainty attached to the claim it qualifies

Preserve a voice-bearing line when it carries a true observation and fits the governing voice. A manufactured quip built to fill a personality slot still goes.

## High-Yield Suspects

Full definitions and guards live in `references/structures.md`; phrase substitutions and contextual suspects live in `references/phrases.md`.

- Consequence tail
- Contrast cascade
- Phantom concession
- Appositive triple
- Restating coda
- Manufactured quip
- Fortune-cookie tag
- Orientation opener
- Empty opener
- Period splice
- Demonstrative subject
- Abstraction-noun label
- Nominalization stack
- Significance clause
- Manufactured specificity
- Template echo
- Uniform sentence weight
- Inline list hiding real structure
- Transition glue
- Narrator at a distance
- Formatting slop

Do not reproduce the full bench here. The references are canonical so the lists cannot drift across layers again.

## Local Readability

The voice contract decides what explanation belongs. This pass only checks whether the sentence can be read once.

- One sentence should not carry several independent claims
- A project term that the contract says is unknown needs a correct gloss from the source owner
- A stacked noun phrase needs a verb and an actual claim
- A pronoun needs a nearby, nameable referent
- A causal claim needs its supported link when the reader contract says the link is missing
- A rewrite should not preserve every claim by compressing them harder

An editor without source knowledge flags an unknown term. It never invents the definition.

## Repetition Needs a Window

Template echo is locally detectable and still needs judgment. Search repeated openings, clause frames, punctuation patterns, and connectives across nearby paragraphs. Exempt real steps, rubrics, parameter docs, and deliberate comparisons.

Keep the clearest instance and recast or cut the rest around the actual claim. Do not manufacture variety with synonyms or punctuation swaps.

## Quick Scan

- Hard phrase or dash hit?
- Throat-clear before the point?
- Staged contrast or negative list?
- Concessive opener staging a foil the source never raised?
- Sentence ending in a restatement, vibe tag, or slogan?
- Any ", so" that can go?
- A title or label that opens with "The" for effect? It's "Map", not "The Map"
- Three rhetorical beats where one or a list would do?
- Pronoun or demonstrative pointing at a whole paragraph?
- Abstract label standing where the real noun belongs?
- Abstract noun pile hiding an actor and verb?
- Repeated local frame after only swapping nouns?
- Transition announcing a relationship the paragraphs should carry themselves?
- Formatting shaped by a template rather than the information?
- Edit damaged a real link, step, gloss, qualification, or uncertainty marker?

## Acceptance

Zero hard violations in the exact final text. Every heuristic hit inspected in context. No accepted hit gets changed merely to make a count reach zero. No mutating pass runs after acceptance; if one does, acceptance is void and the full scan runs again.

Then read the result once as the declared reader. If it still fails because it explains the visible, teaches below the reader's knowledge, uses the wrong speaker, or holds the wrong document vantage, return to `stance`. If every sentence passes alone and the document still feels chopped or machine-regular, run the stitching pass in `tone`.

## Fix It Silently

When a gate catches a tell, return only the clean result. The reader does not need to watch the gate work.
