---
name: stop-slop
description: Enforce the phrase and sentence-pattern rules that make human-facing prose read synthetic, dense, or corporate. Use after the voice contract is resolved and a draft exists, or when reviewing text for AI tells. Owns hard bans, local sentence shapes, substitutions, and pattern examples. Does not choose reader knowledge, speaker relationship, explanatory posture, uncertainty, document vantage, or organic stitching; those belong to stance and voice-loop.
metadata:
  trigger: drafting, editing, or reviewing human-facing prose for banned phrases, repeated sentence frames, dense syntax, AI patterns, or consultant language
---

# stop slop

this is pattern enforcement. it catches what can be named in a phrase, sentence, or small local window. it does not decide what the prose should mean or who it is talking to.

resolve `stance` first. draft under that contract. run this pass on the result. if the scrub damages the relationships between ideas, `voice-loop` repairs them during organic stitching without changing the contract, then returns the edited artifact here for final enforcement.

## certification boundary

a clean result applies only to the exact text this skill and the deterministic gates inspected. any later mutation, including a voice, warmth, humor, polish, or stitching pass, invalidates that result. rerun the full hard and heuristic scan after the last edit. nothing may rewrite the artifact after final enforcement and still call it clean.

voice never outranks a hard pattern. a governing voice may help choose among clean phrasings, but it cannot authorize banned vocabulary, a rejected sentence shape, or manufactured specificity. if personality requires unsupported content, leave the personality slot empty.

## ownership boundary

this skill owns:

- literal hard bans and substitutions in `references/phrases.md`
- sentence and local paragraph shapes in `references/structures.md`
- the before and after calibrations in `references/examples.md`
- local repetition such as template echo, repeated openings, and connective monoculture
- readability defects visible in the sentence itself: stacked ideas, vague referents, sprawl, and compressed noun labels

this skill does not own:

- whether the reader already knows or can see a fact
- whether the speaker is a peer, instructor, product, operator, or outside narrator
- whether a section answers, explains, teaches, instructs, updates, or persuades
- whether uncertainty is factual, inferred, judgment, or unknown
- whether the page is reference, procedure, lesson, decision, update, or interface
- how the full document carries relationships between ideas

when a finding requires one of those decisions, return it to the resolved voice contract. do not invent a local pattern rule to cover it.

## two classes of finding

### hard patterns

these fail when they appear in authored prose outside quoted material, code, paths, or exact source text:

- em dash or en dash
- literal no-synonym AI vocabulary in the deterministic gate subset
- chatbot preambles, sign-offs, and trailing offers
- reassurance phrases on the hard list
- a staged `not X, Y` contrast used as rhetoric
- a recap paragraph or aphoristic closer that adds no fact
- a sentence over 30 words
- a writer note about sources in reader-facing text: "the docs don't say", "the docs this lesson draws on", "my call", "my judgment". give the reader the move ("check X before you rely on it") or cut it

deterministic hooks enforce the subset they can see. keep those hooks and their wiring unchanged.

### heuristic patterns

these are suspects, not automatic defects:

- three parallel items
- passive voice
- more than one comma
- an adverb
- a demonstrative subject
- repeated sentence frames
- a long sentence
- a common connective used several times
- a day, time, or concrete detail that may be manufactured

inspect the local window. technical prose, real enumerations, deliberate parallel formats, direct quotes, and lived specifics can be correct. a grep points at the line; judgment decides whether the pattern is doing bad work.

## the pass

1. protect exact material: code, commands, paths, URLs, names, numbers, quoted source, frontmatter, and facts.
2. run the hard-pattern scan. fix every authored hit.
3. run the heuristic scan. inspect every hit in context and keep the ones that earn their shape.
4. read each edited paragraph once for damage: missing subject, orphaned pronoun, deleted premise, broken step order, or uncertainty detached from its claim.
5. hand the full draft to organic stitching when the subtractive edits left chopped mechanism prose.
6. after stitching or any other wording pass, rerun this entire pass and every deterministic gate on the exact final text.

## the default repair

most pattern fixes are subtractive. cut the foil, teaser, third beat, restatement, mood tag, or performative closer. do not swap one tell for a synonym.

four things are protected because they carry meaning:

- a gloss the reader contract requires
- a causal or conditional link the reader cannot derive
- a real step, location, success check, or consequence
- uncertainty attached to the claim it qualifies

preserve a voice-bearing line when it carries a true observation and fits the governing voice. a manufactured quip built to fill a personality slot still goes.

## high-yield suspects

full definitions and guards live in `references/structures.md`; phrase substitutions and contextual suspects live in `references/phrases.md`.

- consequence tail
- contrast cascade
- phantom concession
- appositive triple
- restating coda
- manufactured quip
- fortune-cookie tag
- orientation opener
- empty opener
- period splice
- demonstrative subject
- abstraction-noun label
- nominalization stack
- significance clause
- manufactured specificity
- template echo
- uniform sentence weight
- inline list hiding real structure
- transition glue
- narrator at a distance
- formatting slop

do not reproduce the full bench here. the references are canonical so the lists cannot drift across layers again.

## local readability

the voice contract decides what explanation belongs. this pass only checks whether the sentence can be read once.

- one sentence should not carry several independent claims
- a project term that the contract says is unknown needs a correct gloss from the source owner
- a stacked noun phrase needs a verb and an actual claim
- a pronoun needs a nearby, nameable referent
- a causal claim needs its supported link when the reader contract says the link is missing
- a rewrite should not preserve every claim by compressing them harder

an editor without source knowledge flags an unknown term. it never invents the definition.

## repetition needs a window

template echo is locally detectable and still needs judgment. search repeated openings, clause frames, punctuation patterns, and connectives across nearby paragraphs. exempt real steps, rubrics, parameter docs, and deliberate comparisons.

keep the clearest instance and recast or cut the rest around the actual claim. do not manufacture variety with synonyms or punctuation swaps.

## quick scan

- hard phrase or dash hit?
- throat-clear before the point?
- staged contrast or negative list?
- concessive opener staging a foil the source never raised?
- sentence ending in a restatement, vibe tag, or slogan?
- three rhetorical beats where one or a list would do?
- pronoun or demonstrative pointing at a whole paragraph?
- abstract label standing where the real noun belongs?
- abstract noun pile hiding an actor and verb?
- repeated local frame after only swapping nouns?
- transition announcing a relationship the paragraphs should carry themselves?
- formatting shaped by a template rather than the information?
- edit damaged a real link, step, gloss, qualification, or uncertainty marker?

## acceptance

zero hard violations in the exact final text. every heuristic hit inspected in context. no accepted hit gets changed merely to make a count reach zero. no mutating pass runs after acceptance; if one does, acceptance is void and the full scan runs again.

then read the result once as the declared reader. if it still fails because it explains the visible, teaches below the reader's knowledge, uses the wrong speaker, or holds the wrong document vantage, return to `stance`. if every sentence passes alone and the document still feels chopped or machine-regular, run `voice-loop` and its organic stitching pass.

## fix it silently

when a gate catches a tell, return only the clean result. the reader does not need to watch the gate work.
