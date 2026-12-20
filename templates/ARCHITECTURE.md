# Architecture

How [project] is put together and why. Anything that would otherwise have been a comment in
the code belongs here.

> **What earns a section here**: a decision somebody would otherwise re-litigate, a constraint
> that doesn't show up in the code, a tension that got resolved a particular way. It is never a
> description of what a file does, restated state that will drift the moment work lands, or
> anything the code already says plainly on its own. If a paragraph only lists what exists, cut
> it or move it.
>
> **The boundary with `PROJECT.md`**: this file is why, `PROJECT.md` is what's built and what
> isn't yet. One test covers most of it: if the sentence stays true after a week where nothing
> shipped, it's architecture; if it depends on what landed this week, it's project state.
>
> **A section about a tradeoff should say what it cost.** "We chose X" is half of it. "We chose
> X, which means Y has to happen by hand" is the half that makes the doc worth trusting six
> months from now, once nobody remembers the meeting where X got decided.

## The Repo Shape

```
[repo]/
  apps/               [only if there's more than one surface; otherwise skip this level entirely]
    [app-a]/          [one line: what it is]
    [app-b]/          [one line: what it is]
  packages/
    [shared]/         [one line: what it holds and who uses it]
```

> A single-app project has no tree worth drawing. Say what runs and how, in a sentence or two,
> and skip straight to that app's own section below.

[language/runtime and version], [module system], [package manager and workspace layout if any].
Run things from the root: `[command]`, `[command]`.

### Example, for Shape Only (from a Real Repo, Delete This)

> The shape below is Prunery's, not the template's. It's here to show what "one line per
> folder, then the toolchain, then straight into why" looks like in practice.

```
prunery/
  apps/
    site/           the public site, plus a set of scripted demo pages
    pruniversity/   interactive training, web + mcp
  packages/
    brand/          the locked palette + fonts, shared by every app
```

## [surface or app name]

> Repeat this section once per major surface or app. Inside it, break out a subsection for
> every decision worth defending later, one per file or component is too many. Name the subsection
> after the tension it resolves ("surfaces have a direction", "why nothing calls the api",
> "content is files, not a database"), never after the thing itself ("the database layer",
> "the token system"). The second kind of title is the one you'll write by default, and it
> produces an inventory instead of an explanation, which is the one failure mode this whole
> file exists to avoid.

### [name the decision, phrased as the tension it resolves]

[what the tension actually was, one or two sentences.] [what was chosen and why it beats the
obvious alternative.] [what it costs, stated plainly, not buried in a subordinate clause.]

### Worked Examples (from Prunery's `ARCHITECTURE.md`, Delete Before You Ship)

**Surfaces have a direction.** The source's best subsection: a real tension, a resolution, and
the cost, in that order.

> The derived surfaces are the one part of the token set that cannot be written theme-agnostically.
> `color-mix(var(--ink) 4%, var(--bg))` reads as "slightly off the background" and does the right
> thing on the near-black ground, where a card should lift toward the ink. On the cream ground it
> does the opposite: every card lands slightly darker than the page, and three nested surfaces
> collapse into one flat wash.
>
> So `--surface` and `--surface-2` are defined per theme, lifting toward white on cream and toward
> the ink on near-black, and `--sunk` goes the other way for anything recessed. A prompt block
> inside a card is sunk, and the prompt text inside that is the brightest surface on the page,
> because it's the thing you came to read.

**Why nothing calls the API.** Short, and the cost is a real design constraint, not an
afterthought.

> Nothing in the web app or the MCP server calls the Anthropic API. Deterministic checks grade
> locally. Written answers return the rubric and the model answer, and the person marks
> themselves: `correct: null` until they do, never a fabricated score.
>
> The reason is whose job this is. The study app has no key to hold, no key to leak, and nothing
> to explain. This is why a model answer is required on every freeform check: it's the whole
> reference a reader gets.

**Why the schema validator is hand-rolled.** Shows a library-vs-hand-rolled call with the payoff
stated instead of assumed.

> The validator doesn't use a general-purpose schema library. Its whole job is producing errors a
> person can act on without opening the validator: "lesson x, check 2: answer 4 is outside options
> 0..3" rather than a schema path and a type mismatch. It runs on every lint pass, and the
> scaffolder uses the same rules, so a broken lesson can't get committed.

## Voice

`[VOICE.md / BRAND.md / style guide]` governs how anything in this project reads, and it applies
to every surface: [list the surfaces it covers, e.g. page copy, error messages, commit messages].

[one or two] rules matter more than the rest, because they're the ones that actually break
things when skipped:

- **[rule]**. [what breaks when it's skipped, stated concretely]
- **[rule]**. [what breaks when it's skipped, stated concretely]

> Only list rules that have caused a real miss. A restated style preference isn't worth the
> slot; a rule that's bitten you once is.

## Conventions

> The flat list of things that apply everywhere, no exceptions, no section needed to justify
> them. One line each.

- [convention]
- [convention]
- [convention]
