---
name: voice-loop
description: Adversarially verify and revise human-facing copy against a resolved voice contract, governing voice, surface rules, and deterministic pattern gates. One writer holds the pen while fresh evidence-bound readers test reader fit, document coherence, task success, edit damage, and whether the prose still reads machine-made. Includes the off-model organic stitching pass. Use when copy has to land, a pass was rejected, a document set needs cross-file review, or the user asks to loop, audit, grade, or keep going until clean. Not for a single sentence or code.
metadata:
  trigger: run the voice loop; loop until clean; audit copy or course material; pass against BRAND.md or VOICE.md; a copy pass was rejected; multi-file human-facing prose needs adversarial verification
---

# Voice Loop

The loop verifies a voice contract. It does not choose one by vibes after the draft exists.

One writer holds the pen. You triage. Every reader is fresh, sees only the current artifact and the inputs needed for its lens, and never edits. A quoted finding tied to a rule can reach the writer. A reaction with no evidence dies in triage.

## Inputs

Freeze these before round 1:

1. **Scope.** Every file in, every file out, and what may not move.
2. **Governing voice.** Nearest `VOICE.md` or `BRAND.md`, never a blend.
3. **Voice contract.** Reader knowledge, speaker relationship, explanatory posture, uncertainty, document vantage, and organic stitching.
4. **Surface rules.** UI chrome, MR rules, assessment constraints, layout or twin-pair requirements.
5. **Facts.** Source material, checkable claims, prohibited inventions, and unresolved `<VERIFY>` items. A voice guide is never a factual source; its examples may not be transplanted into the artifact.
6. **History.** Prior rejected lines and why they missed.

If any control is ambiguous enough to produce different artifacts, settle it before the writer starts. If a preset supplied the starting point, expand it into the actual controls so every reader grades the same thing.

Use the prompts in `references/briefs.md`. Use the optional competence-transfer lens in `references/lessons.md` when the artifact must leave the reader able to do or reason about something.

## The Split That Makes It Work

- **Writer.** One agent for the whole run, resumed every round, with full editorial latitude inside scope.
- **Triage.** You read the artifact and decide which findings are real. Never forward a raw reader report.
- **Pattern enforcement.** `stop-slop` and the deterministic gates catch named shapes. Hard hits fail; heuristic hits get local judgment.
- **Organic stitching.** A fresh off-model pass performs closed-world relationship repair after subtraction. It receives the resolved stitching directive and every file in scope. It is not a second creative or voice-writing pass.
- **Cold readers.** Fresh agents test one independent lens each. They report and quote; they never fix.

The writer never grades its own work. A reader never inherits the writer's explanations or earlier drafts.

## Round 0: Establish the Contract

Record the controls in plain language. Short is better:

```yaml
voice:
  reader: "knows the trade and company; this code and the customer's freshness requirement are new"
  relationship: "peer giving a current read, with room for preference and doubt"
  posture: "answer first, explain the dependency that changes the design"
  uncertainty: "connector writes are likely; schedule preference is judgment"
  vantage: "decision note"
  stitching: "relaxed explanatory prose; conversational and compressive first, logical where the dependency needs to be explicit"
```

The contract stays fixed during ordinary rounds. A reader may expose a bad contract, but changing it is an explicit round-level decision, not a sentence edit hidden inside cleanup.

## The Loop

Each round:

1. Read every file yourself in reader order
2. Run the deterministic and stop-slop scans
3. Choose the cold-reader lens that can still expose something new
4. Reject findings without an exact quote, a broken contract clause, a factual mismatch, or a failed task
5. Send one numbered list to the writer: quote, file, violated contract or rule, and delete or rewrite
6. Reread the changed files, because fixes create orphaned pronouns, stale headings, repeated moves, and missing premises

Three standing writer instructions:

- Delete where deletion is the answer
- Do not replace a cut aphorism or quip with a new one
- Do not invent a fact, relationship, example, metric, step, or source to fill a slot

Voice is a constraint on expression, not a source of content. It may shape wording already supported by the artifact and its sources. It may not supply an anecdote, scene, metaphor, day, duration, sample company, user behavior, failure mode, or colorful detail. Examples inside a voice guide demonstrate register only; they are prohibited copy unless the factual source independently supports them.

If a slot has been rewritten three times and still misses, cut the slot or revisit the contract. Another synonym is not the answer.

## When Organic Stitching Runs

Run `stitch/stitch.py` after the subtractive rounds stop finding structural cuts and before final acceptance.

The pass receives:

- The current full files, together and in order
- The governing voice
- The resolved organic-stitching directive
- The hard pattern constraints it must not reintroduce

The default is relaxed explanatory prose. The pass repairs supported relationships, varies joins by meaning, splits real sprawl, preserves deliberate short punches, and leaves already-flowing prose alone. It may not change facts, stance, uncertainty, headings, structure, code, or frontmatter. It may not add content-bearing specificity or mine the voice guide for lines.

Metrics from the runner are evidence. Burst, sentence length, connective spread, and join counts never become quotas. The read is the method. `stitch/rules.md` is the self-contained contract the off-model editor sees.

After stitching, compare the result to the factual source, then run stop-slop and every deterministic gate again. This final enforcement happens after the last mutating pass. A clean result certifies only the exact text inspected: any later edit invalidates it and sends the artifact back through truth review, stop-slop, and the deterministic gates. The final read is read-only; if it finds a needed edit, make the edit and rerun final enforcement.

## Cold-Reader Lenses

Pick lenses independently from the artifact. No cast bundles.

### Reader-Fit

Grade the resolved reader knowledge and speaker relationship. Find visible narration, re-teaching, missing local glosses, wrong authority, outside narration of the owner, or explanation below or above the declared reader.

### Document Job

Grade explanatory posture and vantage. Find a reference section selling, a procedure narrating instead of instructing, a lesson that states without teaching, an update burying the state, or a decision note with no decision.

### Structure

Read the files as one document in order. Count duplicated ideas and repeated moves. Find prerequisites introduced late, adjacent sections with no handoff, stale headings, and sections that can move anywhere because nothing depends on them.

### Uncertainty and Truth

Check each hedge and firm claim against the source. Find confidence manufactured for tone, judgment presented as fact, a disclaimer detached from its claim, invented causality, invented exhibits, and numbers that do not match the repo or source.

### Task Completion

When the artifact promises action or competence, perform it. Follow the procedure, take the course in order, answer the assessment from the lesson, or use the interface copy to complete the task. A failure in reality outranks a clean voice score.

### Proof and Edit Damage

Run last. Check broken referents, deleted premises, stale cross-links, contradictions, missing objects, damaged markup, and claims whose qualifier disappeared during a join.

### Blind Gag

Run after the contract readers. This reader gets no rubric, voice file, or earlier findings. It only reacts to machine regularity and loss of thread, with an exact quote for every reaction. It may pass.

The blind reader exists because rule-complete prose can still sound generated. Its report is evidence, not authority. Triage every line.

## Evidence Rules

A finding reaches the writer only when it contains at least one of:

- Exact quoted text and the contract clause it violates
- A count of a repeated phrase, move, frame, or claim
- A source mismatch
- A failed step or unanswerable assessment item
- A concrete reader task that the artifact did not support

`this feels off` does not ship. Neither does a reader inventing a definition for a term it does not know.

## Stop Conditions

Stop when:

- Truth review, stop-slop, and the hard pattern gates pass on the exact final text
- The newest contract-aware reader has no finding you accept
- Organic stitching ran and the full read found no relationship damage
- Proof and task-completion checks pass where applicable
- Two consecutive fresh blind readers produce no new finding you accept as real
- No mutation occurred after final enforcement

Zero heuristic flags is not the goal. Convergence is. A reader will often find something because it was asked to look; accepted findings must still clear the evidence rule.

## Verification

Verify copy in the form the reader receives:

- Rendered visitor order, not source order alone
- Real commands, steps, or exercises where the artifact promises them
- Lint, tests, and production build when copy lives in a product
- Twin parity where Markdown and HTML carry the same content
- Source checks for every checkable number and capability

## Report

Lead with structural movement and unresolved source questions. Do not lead with round count or self-scores. Name any gap nobody could fix without inventing, flatly.
