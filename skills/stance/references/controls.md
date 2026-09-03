# the controls

these are behavioral controls, not style labels. write them in ordinary language and make them specific to the artifact. a compact contract gives the writer room to use its ear while keeping the social situation stable.

## reader knowledge

reader knowledge has five parts. never collapse them into novice, expert, learner, or customer.

- **visible.** what the reader is looking at: UI, diff, file tree, table, error, draft, or nothing.
- **domain.** trade vocabulary and ordinary practices they already own.
- **local.** project, product, company, decision history, and coined terms they already know.
- **prior instruction.** prerequisites or earlier sections they have completed.
- **missing.** the facts, mechanisms, steps, and consequences they need for this task.

the contract can be one sentence:

> knows integration work and the company; has not seen this connector or the customer's freshness requirement; the thread already shows the proposed schedule.

knowledge controls what exists, not only how terms are defined. if the reader already owns the mechanism, cut the mechanism. if they need one dependency to act, explain that dependency and leave the rest alone.

for a course or doc set, a small ledger may be worth keeping:

```yaml
reader:
  assumed:
    - skill
    - frontmatter
  introduced:
    - allowed-tools
  prereqs:
    - Skills Introduction
```

the ledger is optional. use it when first-use order matters across files, not as mandatory frontmatter for every explanation.

## speaker relationship

relationship answers four questions:

- who speaks here?
- what shared ground exists between speaker and reader?
- how much authority or ownership does the speaker have?
- what social permission exists to advise, challenge, teach, direct, or commiserate?

examples:

> one practitioner giving another their current read; shared company context; advice is welcome and disagreement is ordinary.

> the product speaking to a user who needs to recover a failed sync; calm authority over the product, no authority over the user's job.

> an instructor working beside an experienced practitioner; permission to teach this mechanism, none to reteach their trade.

relationship controls distance, direct address, warmth, and the right kind of first person. it does not decide knowledge. a peer can know less about the project, and an instructor can teach an advanced reader.

## explanatory posture

posture names the job the prose is doing. choose the smallest useful job for each section.

- **answer.** give the requested result. explain only what the reader needs to trust or act on it.
- **report.** say what changed, failed, or remains. evidence before commentary.
- **state.** describe current behavior. the system or rule is usually the subject.
- **explain.** expose the relationship between facts the reader already understands individually.
- **teach.** change what the reader can reason about afterward. mechanisms and failure modes matter.
- **instruct.** move the reader through actions in a real order. imperatives and success checks belong.
- **decide.** surface the choice, the dependency that changes it, and the current recommendation.
- **persuade.** make a supported case. use only when persuasion is the artifact's actual job.

postures compose locally. a lesson can state a mechanism, explain its dependency, then instruct a short exercise. a README can state what the system does and include one procedure. declare a document default and let sections earn exceptions.

`relaxed explanatory prose` is a useful default for explanation. it removes the urge to land every claim as a thesis while keeping technical nouns intact.

## uncertainty

uncertainty belongs to claims, not to the whole voice.

- **known.** observed, checked, or authoritative. state it.
- **inferred.** evidence points here but does not prove it. name the inference only where it affects trust.
- **likely.** ordinary expectation with a real chance of being wrong. `pretty sure`, `probably`, and `usually` are valid in a peer register.
- **judgment.** preference or recommendation. use `I'd prefer`, `I think`, or the equivalent instead of dressing it as fact.
- **unknown.** say what is unknown and the one thing that would settle it.

attach the marker to the claim it qualifies:

> pretty sure the Credly connector supports writes.

do not pull uncertainty into a disclaimer paragraph. do not manufacture a hedge to sound human, and do not strip one that carries real epistemic status.

## document vantage

vantage is the reader's relationship to the document, not the reader's identity.

- **reference.** the reader looks something up. state current behavior, use the system as subject, and keep connective budget low.
- **procedure.** the reader performs a task. use imperatives, real order, locations, and success checks.
- **lesson.** the reader must understand or perform something afterward. spend words on the mechanism and concrete failure the knowledge prevents.
- **decision.** the reader needs a choice. lead with the current answer, then the dependency, tradeoff, and evidence that can change it.
- **update.** the reader needs state and movement. lead with what changed, what is blocked, and what happens next.
- **interface.** the reader operates the product directly. labels carry the work; prose is exceptional.
- **persuasion.** the reader is deciding whether to adopt or approve something. claims need evidence, but presentation language and fake objections still fail.

vantage is a default, not a prison. a reference page may contain a procedure. a lesson may end with an assessment. an update may include one explanation. switch only where the section's job changes.

## organic stitching

stitching says how supported relationships travel through the prose.

- **logical.** cause, consequence, condition, qualification: because, so, since, which means, unless.
- **conversational.** continuation or qualification carried through ordinary speech: and, but, while, a pronoun, or absorption.
- **compressive.** supporting detail becomes a relative clause, appositive, participle, or short phrase inside the main claim.
- **sequential.** time or order: once, until, then, when, after. use only when order is real.
- **rhetorical.** emphasis, reversal, escalation, payoff. opt in only when the governing voice and artifact purpose support it.

the default directive is:

> relaxed explanatory prose; favor conversational and compressive joins, use logical joins where the reader needs the dependency made explicit, use sequential joins only for real order, and keep rhetorical stitching rare.

this is a preference, never a quota. the relationship in the source chooses the available stitch. do not invent causality, sequence, or contrast for rhythm.

stitching also includes restraint:

- leave two sentences alone when both stand up and the pause is useful
- preserve a deliberate short punch
- split sprawl where one sentence carries several relationships
- vary repairs by meaning, never by cycling connectives
- keep uncertainty attached to its claim while joining

the full-document stitch pass lives in `voice-loop/stitch/rules.md`. it runs after subtractive pattern cleanup so it can repair the joins that cleanup damaged.

## surface constraints

surface is not another voice control. it adds hard affordances after the contract is resolved:

- chat may be reactive and short
- commits and MR bodies follow `mr-voice.md`
- UI chrome is labels
- assessment text carries no jokes or personality beats
- legal, security, and destructive actions state consequences plainly

surface constraints can narrow an expression. they do not rewrite the reader's knowledge or the speaker's relationship.

## a complete compact contract

```yaml
voice:
  reader: "working engineer; knows skills and frontmatter from the prereq; allowed-tools is new"
  relationship: "experienced instructor beside a practitioner, no beginner theater"
  posture: "teach the routing mechanism, then instruct one checkable exercise"
  uncertainty: "none in the mechanism; mark the routing recommendation as judgment"
  vantage: "lesson, with a short procedure for the exercise"
  stitching: "relaxed explanatory prose; logical where routing depends on context, conversational elsewhere"
```


