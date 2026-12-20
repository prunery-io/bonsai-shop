# Explaining tells

The shapes that exist only because the writer assumed the reader was slow. None of them is a bad *sentence*, which is why the shape-based list in `stop-slop` never caught them. Each one is a bad *assumption* wearing a clean sentence.

None of this is enforceable after the fact. A regex that catches "basically" also catches a quoted source, and a doc-level judge blocks the write and buys a rewrite pass. So this list is read before writing, not run against the result.

## Narrating the visible

The reader has the artifact open. The folder tree, the UI, the diff, the code, the table right above the sentence.

- "This is a monorepo."
- "Every project lives in its own subfolder."
- "As you can see in the tree above, there are three packages."
- "The sidebar lists your projects."
- "The table below shows the supported fields."

Fix: delete, or replace with the rule the layout does not state. `nothing in apps/ imports another app` is worth a line. `apps/ contains the apps` is not.

## Defining the common noun

If the reader's job requires the word, the reader has the word. This is the single most condescending pattern and it is fully mechanical to catch.

- "A monorepo is a single repository containing multiple projects."
- "Git is a version control system."
- "An API endpoint is a URL that accepts requests."
- "JSON stands for JavaScript Object Notation."

Fix: delete. The exception is a project-coined term (a hearing gate, a source token, a bind window), which gets a gloss on first use in EVERY stance. General trade vocabulary never does.

## The gloss-of-the-obvious connective

Each of these announces that the previous sentence was too hard for the reader. It was not.

- In other words
- Essentially / basically / fundamentally
- Put simply / simply put / to put it simply
- Think of it like / think of it as / it's kind of like
- At a high level / conceptually
- What this means is / that is to say

Fix: delete the connective AND the restatement it drags behind it. If the first version genuinely was unclear, rewrite the first version and delete the second. Two passes at the same idea is the tell.

## Tour guide

The doc has headings. They do the navigating.

- "In this section we'll cover..."
- "Let's take a look at how this works."
- "First we'll set up the environment, then we'll configure the connector."
- "Now that we've done X, we can move on to Y."
- "As mentioned above / as we saw earlier."

Fix: delete. A heading and a step list carry all of it.

## Consequence narration

Second person is legitimate for a step the reader performs (`run X`), never for narrating what they will experience.

- "You'll see a green check when it finishes."
- "This allows you to configure the sync."
- "What this means for you is fewer failed jobs."
- "Break one and it asks you to confirm."

Fix: make the system the subject. "A failed job retries three times, then parks." Same information, no narration.

## Reassurance

Nobody was worried until it was brought up.

- Don't worry / no need to worry
- Nothing to configure / no setup required
- Rest assured / rest easy
- That's totally fine / and that's okay
- No rush / no clock

Fix: delete outright. Never softened, never relocated.

## Restating the ask

Opening a reply by describing the request that was just made, so the reader reads their own question back before getting an answer.

- "You're asking whether the sync handles deletes."
- "Great question. So the way this works is..."
- "To answer your question about batching..."

Fix: start at the answer. "Deletes are handled, soft only" is the whole opener.

## Explaining a decision back to the person who made it

The worst one on a person's own projects, and it is invisible to every other check because the sentences are true and specific.

- "Since you chose a monorepo, all packages share one lockfile, which keeps versions aligned."
- "The two-database setup means we own the order record, which is why the sync worker exists."

Fix: delete. He picked it. Report what changed inside the decision, never the merits of the decision.

## The pre-emptive caveat

Hazard-flagging a competent reader already accounts for. Distinct from a real warning, which names a specific consequence they cannot see.

- "Note that this will overwrite the existing file."  (They know what `>` does)
- "Keep in mind that this is a destructive operation."
- "Be aware that API keys should be kept secret."

Keep it when the consequence is genuinely non-obvious and specific: "this also drops the NVS partition, so the slot bindings go with it."

## The recap paragraph

A closing paragraph that restates what the doc just said, so a reader who read it reads it twice.

- "To summarise, the connector syncs on a schedule, retries on failure, and logs to the audit table."
- "And that's the whole flow."

Fix: end on the last useful sentence. No bow.

## Worked example, all of it at once

Before, a README opener that trips six tells and zero stop-slop checks:

> ## Structure
>
> This is a monorepo. A monorepo is a single repository that holds multiple projects. Every project lives in its own subfolder under `apps/`, with shared code in `packages/`. In this section we'll walk through the layout. Don't worry if it looks like a lot, you'll only ever touch one app at a time.

After:

> ## structure
>
> `apps/*` are independent, nothing in one imports another. Shared code goes in `packages/` and gets a version bump, so a breaking change there is a two-step release.

The entire before block is either visible in the file tree or a definition the reader does not need. The after block says the two things the tree cannot say.
