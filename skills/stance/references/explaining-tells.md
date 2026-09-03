# explaining tells

the shapes that exist only because the writer assumed the reader was slow. none of them is a bad *sentence*, which is why the shape-based list in `stop-slop` never caught them. each one is a bad *assumption* wearing a clean sentence.

none of this is enforceable after the fact. a regex that catches "basically" also catches a quoted source, and a doc-level judge blocks the write and buys a rewrite pass. so this list is read before writing, not run against the result.

## narrating the visible

the reader has the artifact open. the folder tree, the UI, the diff, the code, the table right above the sentence.

- "This is a monorepo."
- "Every project lives in its own subfolder."
- "As you can see in the tree above, there are three packages."
- "The sidebar lists your projects."
- "The table below shows the supported fields."

fix: delete, or replace with the rule the layout does not state. `nothing in apps/ imports another app` is worth a line. `apps/ contains the apps` is not.

## defining the common noun

if the reader's job requires the word, the reader has the word. this is the single most condescending pattern and it is fully mechanical to catch.

- "A monorepo is a single repository containing multiple projects."
- "Git is a version control system."
- "An API endpoint is a URL that accepts requests."
- "JSON stands for JavaScript Object Notation."

fix: delete. the exception is a project-coined term (a hearing gate, a source token, a bind window), which gets a gloss on first use in EVERY stance. general trade vocabulary never does.

## the gloss-of-the-obvious connective

each of these announces that the previous sentence was too hard for the reader. it was not.

- in other words
- essentially / basically / fundamentally
- put simply / simply put / to put it simply
- think of it like / think of it as / it's kind of like
- at a high level / conceptually
- what this means is / that is to say

fix: delete the connective AND the restatement it drags behind it. if the first version genuinely was unclear, rewrite the first version and delete the second. two passes at the same idea is the tell.

## tour guide

the doc has headings. they do the navigating.

- "In this section we'll cover..."
- "Let's take a look at how this works."
- "First we'll set up the environment, then we'll configure the connector."
- "Now that we've done X, we can move on to Y."
- "As mentioned above / as we saw earlier."

fix: delete. a heading and a step list carry all of it.

## consequence narration

second person is legitimate for a step the reader performs (`run X`), never for narrating what they will experience.

- "You'll see a green check when it finishes."
- "This allows you to configure the sync."
- "What this means for you is fewer failed jobs."
- "Break one and it asks you to confirm."

fix: make the system the subject. "a failed job retries three times, then parks." same information, no narration.

## reassurance

nobody was worried until it was brought up.

- don't worry / no need to worry
- nothing to configure / no setup required
- rest assured / rest easy
- that's totally fine / and that's okay
- no rush / no clock

fix: delete outright. never softened, never relocated.

## restating the ask

opening a reply by describing the request that was just made, so the reader reads their own question back before getting an answer.

- "You're asking whether the sync handles deletes."
- "Great question. So the way this works is..."
- "To answer your question about batching..."

fix: start at the answer. "deletes are handled, soft only" is the whole opener.

## explaining a decision back to the person who made it

the worst one on a project you know well, and it is invisible to every other check because the sentences are true and specific.

- "Since you chose a monorepo, all packages share one lockfile, which keeps versions aligned."
- "The two-PRM sync model means we hold the deal record, which is why the mini-MDM proxy exists."

fix: delete. they picked it. report what changed inside the decision, never the merits of the decision.

## the pre-emptive caveat

hazard-flagging a competent reader already accounts for. distinct from a real warning, which names a specific consequence they cannot see.

- "Note that this will overwrite the existing file."  (they know what `>` does)
- "Keep in mind that this is a destructive operation."
- "Be aware that API keys should be kept secret."

keep it when the consequence is genuinely non-obvious and specific: "this also drops the NVS partition, so the slot bindings go with it."

## the recap paragraph

a closing paragraph that restates what the doc just said, so a reader who read it reads it twice.

- "To summarise, the connector syncs on a schedule, retries on failure, and logs to the audit table."
- "And that's the whole flow."

fix: end on the last useful sentence. no bow.

## worked example, all of it at once

before, a README opener that trips six tells and zero stop-slop checks:

> ## Structure
>
> This is a monorepo. A monorepo is a single repository that holds multiple projects. Every project lives in its own subfolder under `apps/`, with shared code in `packages/`. In this section we'll walk through the layout. Don't worry if it looks like a lot, you'll only ever touch one app at a time.

after:

> ## structure
>
> `apps/*` are independent, nothing in one imports another. shared code goes in `packages/` and gets a version bump, so a breaking change there is a two-step release.

the entire before block is either visible in the file tree or a definition the reader does not need. the after block says the two things the tree cannot say.
