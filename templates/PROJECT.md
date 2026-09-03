# project

Fill in the bracketed parts. Everything unbracketed is the pattern and works as written.

> State, scope, and decisions. What's real, what isn't, and what's waiting on something.
>
> This is the **state** doc. `ARCHITECTURE.md` is the **why** doc. The test: if the answer would
> still be true after you rewrote the code a different way, it belongs in ARCHITECTURE; if it
> changes the next time somebody ships, it belongs here.
>
> A project doc is worth keeping only if a reader can trust it. That means the "not built"
> section has to be as complete as the "built" one, and it has to say why, or the doc turns into
> a brag sheet and people go read the code instead.

## what [project] is now

[Two or three sentences on the current shape, including any restructuring that already happened
and would otherwise confuse somebody reading the tree. Say what moved and why it moved.]

## [surface or app]

[One or two lines: what it is, where it runs, what shape its output is.]

### built

[A flat list of what exists. Specific enough to be checkable, terse enough to scan. Each line is
a thing somebody could go look at.]

- [the thing, and the detail that makes it findable]
- [...]

*Guidance: this list runs long on a real project and that is fine. What kills it is vagueness.
"authentication" is a category; "a username and pin sign-in backed by scrypt hashes on the
volume, gated pages and API, one progress file per user, single-user mode preserved when the
secret is unset" is a state you can verify.*

### not built, deliberately

[The most valuable section in the file. Each entry is bold-led and carries the reason, because
the reason is what stops the same conversation happening every month.]

- **[the thing].** [Why not, in the terms that actually decided it. Cost, timing, a dependency,
  or the fact that the half-built version reads worse than nothing.]
- **[the thing].** [...]

*Guidance: "deliberately" is doing work in that heading. Anything here is a decision, not a
backlog item, and each entry should say what would change the call. Two shapes come up a lot and
both are worth writing plainly: the thing that is cheap to add later but expensive to fill (a
route is cheap, posts are not), and the thing whose partial version teaches people the feature is
broken.*

### deployed

[Where it runs, under what name, on whose account, and what was verified on the live thing
rather than locally. Name the account and the resource, because the next person to touch it needs
that before they need anything else.]

[Then the verification, as a list of what was actually checked in the real environment. This
paragraph is the difference between "deployed" and "deployed and working".]

### open, needs someone with access

[Things that are blocked on a credential, a dashboard toggle, a permission, or a person. Each one
names the fix and why it can't be done from here. This section is why a reader believes the rest
of the file.]

- **[the thing].** [The symptom, the fix, and the reason it needs someone else. If a token or CLI
  lacks the scope, say which scope.]

## decisions worth remembering

[Bold lede, then the explanation and what it cost. These are the calls that would otherwise get
re-argued or silently reversed. The cost sentence is not optional: a decision recorded without
its price reads as a preference and gets overturned by the next person with a preference.]

**[The decision, as a sentence you'd say out loud.]** [Why. Then what it cost, plainly.]

**[The decision.]** [...]

Worked examples of the shape, from a real project doc:

> **Content as markdown files, not a CMS or a database.** Adding a lesson is adding a file,
> lessons review like code, and the same loader serves web, API, MCP, and scripts. The cost is
> no rich authoring UI, which nobody asked for.

> **Self-grade instead of a fake score.** With no key, freeform checks return `correct: null` and
> show the rubric and model answer. Inventing a score would make the progress data lie, and the
> progress data is the only thing making the spaced review worth anything.

## the shape of [the shared module]

*Optional. Use a table when one directory is shared by several consumers and a reader needs to
know who owns what before touching it. State the constraint that keeps it shared, since that
constraint is usually the whole reason the layout looks the way it does.*

| file | owns |
|---|---|
| `[file]` | [the one thing it owns] |

## what just landed

[The most recent substantial pass, with the commit. Then what changed, with the numbers, because
the numbers are the part worth keeping. This section gets replaced each time rather than
appended to.]

- [what was wrong, measured] [what it is now]
- [...]

*Guidance: a measured before-and-after is worth ten lines of description. The real version of
this section reads like "the quiz was scoreable without reading anything: in 84 of 100 multiple
choice checks the correct option was the single longest one, and 95 of 100 had the answer at
index 1, so picking the second option every time scored 95%." That is a finding. "Improved quiz
quality" is not.*

## next up

[Two or three things, each with the reason it is next rather than the reason it is nice. If
writing this section makes the priority obvious, say the obvious thing.]

**[The thing.]** [Why it is next, and what makes it visible now that wasn't before.]

## open questions

[Genuinely open. A question here should name what would answer it, and it is fine for the answer
to be "and equally, nobody may ever need this". Half of these resolve by being ignored, which is
information too.]

- [the question], [what would answer it]
