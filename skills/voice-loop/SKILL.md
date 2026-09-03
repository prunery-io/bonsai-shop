---
name: voice-loop
description: Adversarially verify and revise human-facing copy against a resolved voice contract, governing voice, surface rules, and deterministic pattern gates. One writer holds the pen while fresh evidence-bound readers test reader fit, document coherence, task success, edit damage, and whether the prose still reads machine-made. Includes the off-model organic stitching pass. Use when copy has to land, a pass was rejected, a document set needs cross-file review, or the user asks to loop, audit, grade, or keep going until clean. Not for a single sentence or code.
metadata:
  trigger: run the voice loop; loop until clean; audit copy or course material; pass against BRAND.md or VOICE.md; a copy pass was rejected; multi-file human-facing prose needs adversarial verification
---

# voice loop

the loop verifies a voice contract. it does not choose one by vibes after the draft exists.

one writer holds the pen. you triage. every reader is fresh, sees only the current artifact and the inputs needed for its lens, and never edits. a quoted finding tied to a rule can reach the writer. a reaction with no evidence dies in triage.

## inputs

freeze these before round 1:

1. **scope.** every file in, every file out, and what may not move.
2. **governing voice.** nearest `VOICE.md` or `BRAND.md`, never a blend.
3. **voice contract.** reader knowledge, speaker relationship, explanatory posture, uncertainty, document vantage, and organic stitching.
4. **surface rules.** UI chrome, MR rules, assessment constraints, layout or twin-pair requirements.
5. **facts.** source material, checkable claims, prohibited inventions, and unresolved `<VERIFY>` items. a voice guide is never a factual source; its examples may not be transplanted into the artifact.
6. **history.** prior rejected lines and why they missed.

if any control is ambiguous enough to produce different artifacts, settle it before the writer starts. if a preset supplied the starting point, expand it into the actual controls so every reader grades the same thing.

use the prompts in `references/briefs.md`. use the optional competence-transfer lens in `references/lessons.md` when the artifact must leave the reader able to do or reason about something.

## the split that makes it work

- **writer.** one agent for the whole run, resumed every round, with full editorial latitude inside scope.
- **triage.** you read the artifact and decide which findings are real. never forward a raw reader report.
- **pattern enforcement.** `stop-slop` and the deterministic gates catch named shapes. hard hits fail; heuristic hits get local judgment.
- **organic stitching.** a fresh off-model pass performs closed-world relationship repair after subtraction. it receives the resolved stitching directive and every file in scope. it is not a second creative or voice-writing pass.
- **cold readers.** fresh agents test one independent lens each. they report and quote; they never fix.

the writer never grades its own work. a reader never inherits the writer's explanations or earlier drafts.

## round 0: establish the contract

record the controls in plain language. short is better:

```yaml
voice:
  reader: "knows the trade and company; this code and the customer's freshness requirement are new"
  relationship: "peer giving a current read, with room for preference and doubt"
  posture: "answer first, explain the dependency that changes the design"
  uncertainty: "connector writes are likely; schedule preference is judgment"
  vantage: "decision note"
  stitching: "relaxed explanatory prose; conversational and compressive first, logical where the dependency needs to be explicit"
```

the contract stays fixed during ordinary rounds. a reader may expose a bad contract, but changing it is an explicit round-level decision, not a sentence edit hidden inside cleanup.

## the loop

each round:

1. read every file yourself in reader order
2. run the deterministic and stop-slop scans
3. choose the cold-reader lens that can still expose something new
4. reject findings without an exact quote, a broken contract clause, a factual mismatch, or a failed task
5. send one numbered list to the writer: quote, file, violated contract or rule, and delete or rewrite
6. reread the changed files, because fixes create orphaned pronouns, stale headings, repeated moves, and missing premises

three standing writer instructions:

- delete where deletion is the answer
- do not replace a cut aphorism or quip with a new one
- do not invent a fact, relationship, example, metric, step, or source to fill a slot

voice is a constraint on expression, not a source of content. it may shape wording already supported by the artifact and its sources. it may not supply an anecdote, scene, metaphor, day, duration, sample company, user behavior, failure mode, or colorful detail. examples inside a voice guide demonstrate register only; they are prohibited copy unless the factual source independently supports them.

if a slot has been rewritten three times and still misses, cut the slot or revisit the contract. another synonym is not the answer.

## when organic stitching runs

run `stitch/stitch.py` after the subtractive rounds stop finding structural cuts and before final acceptance.

the pass receives:

- the current full files, together and in order
- the governing voice
- the resolved organic-stitching directive
- the hard pattern constraints it must not reintroduce

the default is relaxed explanatory prose. the pass repairs supported relationships, varies joins by meaning, splits real sprawl, preserves deliberate short punches, and leaves already-flowing prose alone. it may not change facts, stance, uncertainty, headings, structure, code, or frontmatter. it may not add content-bearing specificity or mine the voice guide for lines.

metrics from the runner are evidence. burst, sentence length, connective spread, and join counts never become quotas. the read is the method. `stitch/rules.md` is the self-contained contract the off-model editor sees.

after stitching, compare the result to the factual source, then run stop-slop and every deterministic gate again. this final enforcement happens after the last mutating pass. a clean result certifies only the exact text inspected: any later edit invalidates it and sends the artifact back through truth review, stop-slop, and the deterministic gates. the final read is read-only; if it finds a needed edit, make the edit and rerun final enforcement.

## cold-reader lenses

pick lenses independently from the artifact. no cast bundles.

### reader-fit

grade the resolved reader knowledge and speaker relationship. find visible narration, re-teaching, missing local glosses, wrong authority, outside narration of the owner, or explanation below or above the declared reader.

### document job

grade explanatory posture and vantage. find a reference section selling, a procedure narrating instead of instructing, a lesson that states without teaching, an update burying the state, or a decision note with no decision.

### structure

read the files as one document in order. count duplicated ideas and repeated moves. find prerequisites introduced late, adjacent sections with no handoff, stale headings, and sections that can move anywhere because nothing depends on them.

### uncertainty and truth

check each hedge and firm claim against the source. find confidence manufactured for tone, judgment presented as fact, a disclaimer detached from its claim, invented causality, invented exhibits, and numbers that do not match the repo or source.

### task completion

when the artifact promises action or competence, perform it. follow the procedure, take the course in order, answer the assessment from the lesson, or use the interface copy to complete the task. a failure in reality outranks a clean voice score.

### proof and edit damage

run last. check broken referents, deleted premises, stale cross-links, contradictions, missing objects, damaged markup, and claims whose qualifier disappeared during a join.

### blind gag

run after the contract readers. this reader gets no rubric, voice file, or earlier findings. it only reacts to machine regularity and loss of thread, with an exact quote for every reaction. it may pass.

the blind reader exists because rule-complete prose can still sound generated. its report is evidence, not authority. triage every line.

## evidence rules

a finding reaches the writer only when it contains at least one of:

- exact quoted text and the contract clause it violates
- a count of a repeated phrase, move, frame, or claim
- a source mismatch
- a failed step or unanswerable assessment item
- a concrete reader task that the artifact did not support

`this feels off` does not ship. neither does a reader inventing a definition for a term it does not know.

## stop conditions

stop when:

- truth review, stop-slop, and the hard pattern gates pass on the exact final text
- the newest contract-aware reader has no finding you accept
- organic stitching ran and the full read found no relationship damage
- proof and task-completion checks pass where applicable
- two consecutive fresh blind readers produce no new finding you accept as real
- no mutation occurred after final enforcement

zero heuristic flags is not the goal. convergence is. a reader will often find something because it was asked to look; accepted findings must still clear the evidence rule.

## verification

verify copy in the form the reader receives:

- rendered visitor order, not source order alone
- real commands, steps, or exercises where the artifact promises them
- lint, tests, and production build when copy lives in a product
- twin parity where Markdown and HTML carry the same content
- source checks for every checkable number and capability

## report

lead with structural movement and unresolved source questions. do not lead with round count or self-scores. name any gap nobody could fix without inventing, flatly.
