# The controls

These are behavioral controls, not style labels. Write them in ordinary language and make them specific to the artifact. A compact contract gives the writer room to use its ear while keeping the social situation stable.

## Reader knowledge

Reader knowledge has five parts. Never collapse them into novice, expert, learner, or customer.

- **Visible.** What the reader is looking at: UI, diff, file tree, table, error, draft, or nothing.
- **Domain.** Trade vocabulary and ordinary practices they already own.
- **Local.** Project, product, company, decision history, and coined terms they already know.
- **Prior instruction.** Prerequisites or earlier sections they have completed.
- **Missing.** The facts, mechanisms, steps, and consequences they need for this task.

The contract can be one sentence:

> Knows integration work and the company; has not seen this connector or the customer's freshness requirement; the thread already shows the proposed schedule.

Knowledge controls what exists, not only how terms are defined. If the reader already owns the mechanism, cut the mechanism. If they need one dependency to act, explain that dependency and leave the rest alone.

For a course or doc set, a small ledger may be worth keeping:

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

The ledger is optional. Use it when first-use order matters across files, not as mandatory frontmatter for every explanation.

## Speaker relationship

Relationship answers four questions:

- Who speaks here?
- What shared ground exists between speaker and reader?
- How much authority or ownership does the speaker have?
- What social permission exists to advise, challenge, teach, direct, or commiserate?

Examples:

> One practitioner giving another their current read; shared company context; advice is welcome and disagreement is ordinary.

> The product speaking to a user who needs to recover a failed sync; calm authority over the product, no authority over the user's job.

> An instructor working beside an experienced practitioner; permission to teach this mechanism, none to reteach their trade.

Relationship controls distance, direct address, warmth, and the right kind of first person. It does not decide knowledge. A peer can know less about the project, and an instructor can teach an advanced reader.

## Explanatory posture

Posture names the job the prose is doing. Choose the smallest useful job for each section.

- **Answer.** Give the requested result. Explain only what the reader needs to trust or act on it.
- **Report.** Say what changed, failed, or remains. Evidence before commentary.
- **State.** Describe current behavior. The system or rule is usually the subject.
- **Explain.** Expose the relationship between facts the reader already understands individually.
- **Teach.** Change what the reader can reason about afterward. Mechanisms and failure modes matter.
- **Instruct.** Move the reader through actions in a real order. Imperatives and success checks belong.
- **Decide.** Surface the choice, the dependency that changes it, and the current recommendation.
- **Persuade.** Make a supported case. Use only when persuasion is the artifact's actual job.

Postures compose locally. A lesson can state a mechanism, explain its dependency, then instruct a short exercise. A README can state what the system does and include one procedure. Declare a document default and let sections earn exceptions.

`relaxed explanatory prose` is a useful default for explanation. It removes the urge to land every claim as a thesis while keeping technical nouns intact.

## Uncertainty

Uncertainty belongs to claims, not to the whole voice.

- **Known.** Observed, checked, or authoritative. State it.
- **Inferred.** Evidence points here but does not prove it. Name the inference only where it affects trust.
- **Likely.** Ordinary expectation with a real chance of being wrong. `pretty sure`, `probably`, and `usually` are valid in a casual register.
- **Judgment.** Preference or recommendation. Use `I'd prefer`, `I think`, or the equivalent instead of dressing it as fact.
- **Unknown.** Say what is unknown and the one thing that would settle it.

Attach the marker to the claim it qualifies:

> Pretty sure the calendar connector supports writes.

Do not pull uncertainty into a disclaimer paragraph. Do not manufacture a hedge to sound human, and do not strip one that carries real epistemic status.

## Document vantage

Vantage is the reader's relationship to the document, not the reader's identity.

- **Reference.** The reader looks something up. State current behavior, use the system as subject, and keep connective budget low.
- **Procedure.** The reader performs a task. Use imperatives, real order, locations, and success checks.
- **Lesson.** The reader must understand or perform something afterward. Spend words on the mechanism and concrete failure the knowledge prevents.
- **Decision.** The reader needs a choice. Lead with the current answer, then the dependency, tradeoff, and evidence that can change it.
- **Update.** The reader needs state and movement. Lead with what changed, what is blocked, and what happens next.
- **Interface.** The reader operates the product directly. Labels carry the work; prose is exceptional.
- **Persuasion.** The reader is deciding whether to adopt or approve something. Claims need evidence, but presentation language and fake objections still fail.

Vantage is a default, not a prison. A reference page may contain a procedure. A lesson may end with an assessment. An update may include one explanation. Switch only where the section's job changes.

## Organic stitching

Stitching says how supported relationships travel through the prose.

- **Logical.** Cause, consequence, condition, qualification: because, so, since, which means, unless.
- **Conversational.** Continuation or qualification carried through ordinary speech: and, but, while, a pronoun, or absorption.
- **Compressive.** Supporting detail becomes a relative clause, appositive, participle, or short phrase inside the main claim.
- **Sequential.** Time or order: once, until, then, when, after. Use only when order is real.
- **Rhetorical.** Emphasis, reversal, escalation, payoff. Opt in only when the governing voice and artifact purpose support it.

The default directive is:

> Relaxed explanatory prose; favor conversational and compressive joins, use logical joins where the reader needs the dependency made explicit, use sequential joins only for real order, and keep rhetorical stitching rare.

This is a preference, never a quota. The relationship in the source chooses the available stitch. Do not invent causality, sequence, or contrast for rhythm.

Stitching also includes restraint:

- Leave two sentences alone when both stand up and the pause is useful
- Preserve a deliberate short punch
- Split sprawl where one sentence carries several relationships
- Vary repairs by meaning, never by cycling connectives
- Keep uncertainty attached to its claim while joining

The full-document stitch pass lives in `tone`, in its `stitch.md`. It runs after subtractive pattern cleanup so it can repair the joins that cleanup damaged.

## Surface constraints

Surface is not another voice control. It adds hard affordances after the contract is resolved:

- Chat may be reactive and short
- Commits and MR bodies follow the repo's own rules when it has them
- UI chrome is labels
- Assessment text carries no jokes or personality beats
- Legal, security, and destructive actions state consequences plainly

Surface constraints can narrow an expression. They do not rewrite the reader's knowledge or the speaker's relationship.

## A complete compact contract

```yaml
voice:
  reader: "working engineer; knows skills and frontmatter from the prereq; allowed-tools is new"
  relationship: "experienced instructor beside a practitioner, no beginner theater"
  posture: "teach the routing mechanism, then instruct one checkable exercise"
  uncertainty: "none in the mechanism; mark the routing recommendation as judgment"
  vantage: "lesson, with a short procedure for the exercise"
  stitching: "relaxed explanatory prose; logical where routing depends on context, conversational elsewhere"
```


