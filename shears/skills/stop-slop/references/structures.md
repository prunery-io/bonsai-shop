# Structures to Avoid

## Binary Contrasts

These create false drama. State the point directly.

| Pattern | Problem |
|---------|---------|
| "Not because X. Because Y." / "Not because X, but because Y." | Telegraphed reversal |
| "[X] isn't the problem. [Y] is." | Formulaic reframe |
| "The answer isn't X. It's Y." | Predictable pivot |
| "It feels like X. It's actually Y." | Setup/reveal cliche |
| "The question isn't X. It's Y." | Rhetorical misdirection |
| "Not X. But Y." / "not X, it's Y" / "isn't X, it's Y" | Mechanical contrast |
| "It's not this. It's that." | Same formula, different words |
| "Stops being X and starts being Y" | False transformation arc |
| "Doesn't mean X, but actually Y" | Negation-then-assertion crutch |
| "Is about X but not Y" | False distinction |
| "Not just X but also Y" | Additive hedge |

**Instead:** State Y directly. "The problem is Y." "Y matters here." Drop the negation entirely.

## Phantom Concession

A concessive opener stages a limitation, alternative, or opposing view that the source never raised. It is the newer model-friendly way to rebuild a binary contrast without writing `not X, Y`.

| Pattern | Problem |
|---------|---------|
| "While the body can be detailed, the description controls routing." | The first clause supplies a foil the claim does not need |
| "Although this may seem minor, it changes the whole flow." | Manufactured resistance plus significance inflation |
| "Even though both approaches work, scheduled sync is usually cleaner." | Unspecified alternative staged before a recommendation |
| "To be fair, the old path still works." | Simulated reply to an objection nobody made |

**Test:** Delete the concessive clause and read the claim. If no necessary condition, limitation, or tradeoff disappears, the concession was staging.

**Instead:** State the claim. Keep the concession when the tension is real and source-supported, especially where it bounds a recommendation or names a compatibility limit.

## Negative Listing

Listing what something is *not* before revealing what it *is*. A rhetorical striptease.

| Pattern | Problem |
|---------|---------|
| "Not a X... Not a Y... A Z." | Dramatic buildup through negation |
| "It wasn't X. It wasn't Y. It was Z." | Same structure, past tense |

**Instead:** State Z. The reader doesn't need the runway.

## Dramatic Fragmentation

Sentence fragments for emphasis read as manufactured profundity.

| Pattern | Problem |
|---------|---------|
| "[Noun]. That's it. That's the [thing]." | Performative simplicity |
| "X. And Y. And Z." | Staccato drama |
| "This unlocks something. [Word]." | Artificial revelation |

**Instead:** Complete sentences. Trust content over presentation.

## Appositive Triple

The most common AI tell. A main clause followed by two trailing comma-fragments: a claim, a restatement, and a vibe-tag. The last fragment is often "the [adjective] thing."

| Pattern | Problem |
|---------|---------|
| "We shipped it Friday, a clean cutover, the satisfying kind." | Claim + restatement + vibe-tag |
| "The API held, no dropped calls, exactly what we wanted." | Same shape, three beats |
| "It's a proxy, a thin one, the load-bearing piece here." | Restatement adds nothing |

**Trigger:** More than one comma in the sentence. **Instead:** Cut to the main clause plus at most one fragment. "We shipped it Friday, clean cutover."

## Demonstrative Subject

`That` or `this` in the subject slot where a noun belongs, usually carrying a verdict on the sentence before it rather than a new fact.

| Pattern | Problem |
|---------|---------|
| "That is the right scope, and stuffing more in there makes it worse." | Points instead of naming, then grades the prior sentence |
| "This is why the split matters." | Referent is a whole paragraph |
| "That said, the tradeoff holds." | Turn-taking glue with no turn on the other side |

**Instead:** Substitute the noun. If naming the referent takes more than about three words, the pronoun was pointing at a paragraph. Then read what survives: a sentence that only ratifies the one before it is answering an objection nobody made, so cut it. Distinct from **Restating Coda**, which re-labels, and from **Period Splice**, where the second sentence cannot stand alone. This one can stand alone, which is how it gets through both.

## Restating Coda

A standalone, usually verbless fragment dropped after a complete sentence that re-labels what the sentence already said, for fake emphasis. Distinct from the appositive triple because it's a separate period-terminated sentence, so a comma check misses it.

| Pattern | Problem |
|---------|---------|
| "...checked against the allow-list. Three gates in one." | Re-labels the prior sentence |
| "...leaves no trace. The known limit of audit-only." | Verbless summary tag |

**Instead:** Cut it. The sentence already landed.

## Fortune-Cookie Tag

An aphoristic slogan closer that performs profundity. Reads poster-ready or investor-deck-ready.

| Pattern | Problem |
|---------|---------|
| "The record is the source." | Slogan, not a sentence a person barks |
| "The human is the checkpoint." | Performed wisdom |
| "No token, no entry." | Poster copy |

**Instead:** Cut the ones performing wisdom. Keep at most one real hammer, never a redundant one. This is a judgment call: some are a genuine punch a person would say, most aren't.

## Significance Clause

A clause that rates how much a fact matters instead of stating what it does.

| Pattern | Problem |
|---------|---------|
| "...and it is usually the difference between a tool people demo and a tool people use on Fridays." | Rates the fact, adds none |
| "...which is what makes them the part worth getting right first." | Value claim wearing a mechanism |
| "The failures are the whole point." | Importance in place of behaviour |

**Instead:** Delete the clause and read what is left. The sentence before it already carried the fact. Rating importance addresses a reader still deciding whether to care, so it reads as a commercial inside a lesson. `is why` and `is what makes` usually carry real causation: check the right-hand side, and cut only where it lands on a value word.

## Manufactured Specificity

A concrete detail invented because a rule asked for concreteness and no real one was to hand.

| Pattern | Problem |
|---------|---------|
| "Someone has an idea for an integration on Tuesday." | Tuesday does nothing |
| "A tool people use on Fridays" | Friday does nothing |
| "A CLAUDE.md somebody wrote two years ago" | Invented age, and wrong for this reader |

**Instead:** Swap the detail. Tuesday for Thursday, 4:17 for 4:42. If the sentence survives, cut it. A real specific cannot be swapped: `exit status 2`, `.claude/settings.local.json`, `nine rules marked CRITICAL`. The same words can carry a real event, so "we cut over to the new proxy Friday" stays. Where no real detail exists, write the sentence without one.

## Orientation Opener

A scene-setting sentence before the actual point. Cousin of narrator-from-a-distance.

| Pattern | Problem |
|---------|---------|
| "In modern software teams, alignment is hard." | Sets a scene before the point |
| "There's a common problem in distributed systems." | Runway before the runway |

**Instead:** Start at the point. "Distributed systems drop writes on partition."

## Symmetric Setup-Payoff

Balanced frames that sound composed but describe nothing directly.

| Pattern | Problem |
|---------|---------|
| "From a prototype to a platform" | Symmetric arc for effect |
| "Between what we planned and what we shipped" | Balanced setup, empty |
| "Whether A or B" | False either/or framing |
| "This is the tradeoff: how fast and how safe" | Colon-payoff dressing |

**Instead:** Describe it directly. Pick one side, or just say A and B.

## Inline Lists

Two or more items strung through a sentence as prose.

| Pattern | Fix |
|---------|-----|
| "We fixed the auth bug, the retry logic, and the stale cache." | Render as bullets if it's a real list |

**Instead:** Bullet it. Prose that's secretly a list reads as a list anyway.

## Transition Glue

Connective phrases that fake logical progression between paragraphs that don't actually connect.

| Pattern | Problem |
|---------|---------|
| "With that in mind," | Fake handoff |
| "Against this backdrop," | Manufactured continuity |
| "Taken together," | Pretends the prior points sum to something |
| "Zooming out," / "Building on this," | Glue over a real gap |
| "That said," / "That being said," / "Having said that," | Reflexive pivot, usually empty |

**Instead:** Cut the phrase and check whether the paragraphs connect. If they don't, fix the logic, not the transition.

## Weak Verb Constructions

A weak verb plus an abstract noun instead of the strong verb directly.

| Pattern | Fix |
|---------|-----|
| "Work to ensure" | Ensure |
| "Seek to address" | Address |
| "Take steps to" | (Just do the thing) |
| "Begin to understand" | Understand |

**Instead:** Collapse to the real verb.

## Nominalization Stack

Several abstract nouns packed into one phrase make the reader unpack a hidden sentence before they can understand the claim.

| Pattern | Fix |
|---------|-----|
| "Implementation readiness assessment process" | "Assess whether the implementation is ready" |
| "Configuration management strategy decision" | "Decide how the team will manage configuration" |
| "Workflow execution failure handling behavior" | "How the workflow handles a failed run" |

**Test:** Underline the nouns. If the phrase contains an action or decision but no verb names it, unpack the actor and action.

**Guard:** Technical compound names are allowed when the declared reader uses them as one unit, such as `request body validation`, `connection pool limit`, or an exact product label. Do not expand a familiar term into a tutorial.

## Enumerated Non-Lists

Turning a continuous argument into numbered or bulleted items where the points connect causally and prose would carry them better.

**Instead:** If the items are steps in one argument, write the argument. Reserve lists for things that are genuinely parallel and independent.

## The Summary That Restates

A closing paragraph that paraphrases the opening under "Ultimately," "In the end," or "Taken together." Paragraph-level cousin of the restating coda.

**Instead:** The final paragraph has to add something the body earned, or it doesn't exist.

## Transformation Chains

Words linked end to end to manufacture momentum.

| Pattern | Problem |
|---------|---------|
| "X became Y. Y became Z." | Artificial momentum |
| "Friction becomes flow. Flow becomes speed." | Chain-linking for effect |
| "Bottlenecks become opportunities. Opportunities become growth." | Manufactured causation |

**Instead:** State the outcome directly. "The process is faster now."

## Before/After Framing

False historical contrast to manufacture significance.

| Pattern | Problem |
|---------|---------|
| "Before X, it was Y." | Manufactured history |
| "Before AI, it was manual." | False transformation arc |
| "Before this framework, teams struggled." | Exaggerated contrast |

**Instead:** Describe the current state. Skip the invented history.

## Corrective Reveals

A theatrical "truth-telling" setup positioning the writer as the enlightened one.

| Pattern | Problem |
|---------|---------|
| "You've been told X. Here's the truth: Y." | Theatrical setup |
| "Everyone says X. They're wrong." | Contrarian posturing |

**Instead:** State Y directly, no runway.

## Forced Cohesion

Artificially binding separate ideas to sound profound.

| Pattern | Problem |
|---------|---------|
| "You can't have X without Y." | False interdependence |
| "These two things are linked." | Vague binding |

**Instead:** If they're truly linked, the connection shows from context.

## Rhetorical Setups

These announce insight rather than deliver it.

| Pattern | Problem |
|---------|---------|
| "What if [reframe]?" | Socratic posturing |
| "Here's what I mean:" | Redundant preview |
| "Think about it:" | Condescending prompt |
| "And that's okay." | Unnecessary permission |

**Instead:** Make the point. Let readers draw conclusions.

## Formulaic Constructions

| Pattern | Problem |
|---------|---------|
| "By the time X, I was Y." | Narrative template |
| "X that isn't Y" | Indirect. Say "X is broken" |

## False Agency

Flag agency when the grammar hides the real actor or causal mechanism. Complaints do not fix themselves, decisions do not emerge without someone deciding, and data does not form an opinion. Systems may correctly `return`, `reject`, `store`, or `retry`; those verbs describe actual behavior rather than borrowed personality.

| Pattern | Problem |
|---------|---------|
| "A complaint becomes a fix" | The complaint did nothing. Someone fixed it. |
| "A bet lives or dies in days" | Bets don't have lifespans. Someone kills the project or ships it. |
| "The decision emerges" | Decisions don't emerge. Someone decides. |
| "The culture shifts" | Cultures don't shift on their own. People change behavior. |
| "The conversation moves toward" | Conversations don't move. Someone steers. |
| "The data tells us" | Data sits there. Someone reads it and draws a conclusion. |
| "The market rewards" | Markets don't reward. Buyers pay for things. |

**Instead:** Name the actor when the actor matters. When the mechanism is the useful subject, name the mechanism and what it does. Do not force `you` or a human subject into reference prose.

## Narrator-from-a-Distance

Floating above the scene instead of putting the reader in it.

| Pattern | Problem |
|---------|---------|
| "Nobody designed this." | Disembodied observation |
| "This happens because..." | Lecturer voice |
| "This is why..." | Same |
| "People tend to..." | Armchair sociologist |

**Instead:** Put the reader in the room. "You don't sit down one day and decide to..." Beats "Nobody designed this."

## Passive Voice

Passive voice is a suspect when it hides responsibility, source, or causality the reader needs. It is normal in technical reference prose when the actor is unknown, irrelevant, or less important than the state of the system.

| Pattern | Judgment |
|---------|----------|
| "Mistakes were made." | Hides responsibility. Name who made them. |
| "It is believed that the cache caused it." | Hides the source of the belief. Name the evidence or person. |
| "The request was rejected after validation failed." | Fine when the system behavior is the point. |
| "The key is stored in the system keychain." | Fine when storage location matters and the writer does not. |

**Test:** Ask whether naming the actor changes trust, ownership, or the reader's next move. If yes, name the actor. If no, keep the passive sentence when it is the clearest account of state or behavior.

## Sentence Starters to Avoid

| Pattern | Fix |
|---------|-----|
| Sentences starting with What, When, Where, Which, Who, Why, How | Restructure. Lead with the subject or the verb. |
| Paragraphs starting with "So" | Start with content |
| Sentences starting with "Look," | Remove |

Wh- openers become a crutch. "What makes this hard is..." Becomes "The constraint is..." Or better, name the specific constraint.

## Rhythm Patterns

| Pattern | Fix |
|---------|-----|
| Three-item lists | Use two items or one |
| Questions answered immediately | Let questions breathe or cut them |
| Every paragraph ends punchily | Vary endings |
| Em-dashes | Remove. Use commas or periods. No em dashes at all. |
| Staccato fragmentation | Don't stack short punchy sentences |
| "Not always. Not perfectly." | Hedging disguised as reassurance |
| Uniform sentence weight (every sentence the same medium length) | Vary it. A one-word sentence beats two medium ones. |

## Word Patterns

| Pattern | Problem |
|---------|---------|
| Lazy extremes (every, always, never, everyone, everybody, nobody) | False authority. Use specifics instead of sweeping claims. |
| Adverbs used as empty emphasis ("really," "literally," "genuinely," "honestly," "simply," "actually") | Cut or replace with the fact. Preserve adverbs carrying real uncertainty, frequency, time, or manner. See phrases.md. |

## Formatting Slop

AI tells show up in shape, not just words. Applies to chat, docs, and markdown.

| Pattern | Fix |
|---------|-----|
| Emoji section headers ("## 🚀 Getting Started") | Plain headers, no decorative emoji |
| Bold sprayed on every other phrase | One bolded thing per paragraph at most, or none |
| Everything is a bullet | Prose for connected ideas; bullets only for genuinely parallel items |
| Decorative emoji in prose (✅ 💡 🔥) | Cut them |
| "Here's a breakdown:" then a table for two facts | Say the two facts in a sentence |
| "Key Takeaways" / "TL;DR" appended to short content | If it's short enough to summarize, it didn't need one |

**Instead:** Match the formatting to the content's real structure. Most chat and short docs are prose, not dashboards.

## Don't Over-Fire (Technical Prose)

Most of these rules are tuned for casual and argumentative prose. Technical writing (commits, MR/PR descriptions, PRDs, ADRs, API docs, code comments) has legitimate patterns that look like slop but aren't. Don't "fix" these:

| Pattern | OK when | Still slop in |
|---------|---------|---------------|
| `robust`, `comprehensive` | Describing real system qualities: test coverage, error handling | Marketing copy |
| Passive voice | The actor is unknown or irrelevant ("the request is retried," "the token is rotated") | Most other prose |
| 3+ item lists | API params, config options, enum values, dependencies | Narrative prose |
| Hedging (`may`, `might`, `typically`) | Genuine uncertainty: platform differences, edge cases, spec compliance | False modesty |
| `simply`, `just` | A genuinely one-step operation ("just call the method") | Downplaying real complexity |
| `actually` | Correcting a prior statement ("actually returns an array, not an object") | Empty emphasis |

Also leave alone regardless of register:

- **Direct quotes.** Quoting a hedging speaker verbatim is not slop. Never rewrite a quote.
- **Lists, tables, param specs.** Structural repetition is the point. Don't vary rhythm inside a parameter list.
- **First-person voice.** "You"/"I" is fine. Don't strip the writer out in the name of directness.

Still fire on the real tells even in technical docs: throat-clearing, binary contrasts, dramatic fragmentation, empty intensifiers, false agency ("the code decides"), narrator-from-a-distance.

## Consequence tail

"X does Y, so Z happens" where Z is what a capable reader would conclude alone. Same shape with ", which means" and ", since". Newer models put one on nearly every fact, and it reads as talking down. Search every draft for ", so" and count them. The target is zero, and each one left has to add a fact, a condition, or a move. Splitting it into "X does Y. Z happens." keeps the problem. Cut Z when it is obvious. Keep it as its own sentence or after a colon only when it adds a fact, a condition, or a move.

> The extension bundles its own copy of the CLI, so the standalone install is a separate step you haven't done yet.

> The bundled CLI only drives the panel. The standalone install is a separate step.

