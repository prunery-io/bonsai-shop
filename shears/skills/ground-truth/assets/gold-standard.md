# Pruniversity: The Rundown

*What's actually built across content, progress, the web app, and MCP, what's still thin, and what's really left to do about it.*
*Pruniversity and prunery.io deploy separately. Workers have no filesystem for the progress store to write to, so they can't share hosting even though they share a brand package.*

`distilled from 3 source files · internal state check · 2026-09-03`

> **It's spaced repetition for Claude, wired into the tool you're already using.**
>
> It runs as a website and as an MCP server, off one shared content library and one progress file per learner. Content is Markdown with frontmatter: six check kinds that grade offline, plus scenario and code checks a person self-grades against a rubric. Lessons group into tracks, tracks into courses, and courses, paths, and projects assemble into journeys someone can hand a teammate directly.
>
> The point isn't a course, and the project's own state doc says it cleaner than a pitch would: **"when someone works out something non-obvious about Claude, there's an obvious place to put it where the rest of the team will actually meet it again later."**

## The Problem It Actually Solves

- **Non-obvious findings about Claude evaporate the moment the person who found them moves on.** There was nowhere for them to land, so the same thing got rediscovered instead of reused.
- **Claude Code and the docs move fast enough that a lesson written months ago can go stale without anyone noticing.** Every lesson cites its own sources; sync hashes them and flags a lesson when one changes, so staleness has a signal instead of being a guess.
- **A course page can describe a lane with nothing under it and still look finished.** Course bodies were naming lanes no lesson covered, and a reader had no way to tell a real track from a placeholder without opening every lesson in it.
- **A written answer can't be graded honestly without a real rubric or a made-up number.** Freeform checks return `correct: null` and show the rubric and the model answer instead, because a fake score would make the progress data lie, and the progress data is the only thing making spaced review worth anything.

## Pruniversity, in a Nutshell

- **Scope.** One hub, two content families. Claude first, then the wider stack beside it, not ahead of it: another model as reviewer or builder, and building your own (fine-tuning, embeddings, local models, evals).
- **Includes.** Content model, Leitner-scheduled progress, deterministic and self-graded checks, a web app, an MCP server, and journeys, paths, and projects layered on top of lessons.
- **Current.** 34 lessons, 14 courses, 5 paths, 5 journeys, and 2 projects across eight tracks, all through one voice pass against `BRAND.md` and `VOICE.md`.
- **Deferred.** Fuzzy search, more roles, a gotchas index, verified email, a self-serve password reset, leaderboards, and a journey-authoring UI are all named and explicitly not built yet.

## The Reality Check: The Engine Works, the Gap Is Content

**The engine works. What's missing is lessons.**

Content model, grading, scheduling, the web app, the MCP server, and journeys are all built and live. A learner can sign up, get a due queue, answer a check, and have Claude Code hand them a lesson mid-session. That part isn't aspirational.

Confidence split: **high** that anything already scaffolded is solid enough to build the next track on. **Lower, and it's an authoring problem rather than an engineering one,** on whether the eight tracks fill out evenly, because that's gated on someone sitting down and writing lessons, not on anything left to build.

### Already in the Bag
- **Content pipeline.** Markdown plus frontmatter plus a hand-rolled validator, one loader shared by the web app, the API, the MCP server, and the scripts.
- **Progress engine.** Leitner scheduling, already tuned, atomic writes, no separate database to keep in sync.
- **MCP server.** Nine tools already wired, sharing `lib/` with the web app, so a query gives the same answer in a browser and in a terminal.
- **Journeys.** Five seed journeys plus the assign, enroll, and derived-progress machinery, so a curated run works today even where raw track depth is thin.
- **Multi-user and deploy.** Sign-up, Turnstile, the Fly volume, and DNS are all live, not stubbed.

### The Real Blocker
- `HIGH` **Content backlog.** Most tracks carry one lesson, and some course bodies were naming lanes with nothing underneath them. The catalog can point at content that doesn't exist yet.
- **Not external.** Nothing here is blocked on API access or anyone else's calendar the way a vendor integration would be. It's blocked on someone reading a track and writing the next lesson.

### The Unblock
- **Scaffold it.** `npm run new --workspace @prunery/pruniversity -- --track <track> --title "..."` writes the file with placeholder checks. Fill it in, run `npm run validate`, and it's live, no build step, no registration.
- **Let Claude write it.** `pruniversity_add` runs the same validator and refuses to write a broken lesson, so a session in Claude Code can add a lesson directly instead of hand-editing frontmatter.
- **Best case: both.** Scaffold the skeleton, then let either a person or a Claude Code session fill the body in, since both paths run through the same schema check.

### The Hedge
- **Journeys as a hedge.** A journey doesn't need a full track to be worth assigning. Five seed journeys already curate what exists into an ordered run, so a thin track doesn't leave a learner staring at a catalog with three cards in it.
- **Caveat.** That covers the people already on a journey. Anyone browsing tracks directly still meets the gap directly.

### What Can Sink It
- `HIGH` **Quiz regressions.** The option-length and answer-position bias that made the quiz scoreable at 95% by always picking option two got fixed once, by hashing the check id into the answer position. `AGENTS.md` says a stem has to stand alone; it says nothing yet about option weight or answer position, and the natural way to write a check reintroduces both.
- `MED` **Tag drift.** Tags are freeform strings and the staleness matcher keys off them. That works until two people tag the same concept differently, and nothing catches the collision until someone notices a lesson that should have flagged and didn't.
- `MED` **The fallback trap.** Server-side API fallbacks default off because a beta the org hasn't been granted turns every call into a 400, worse than the refusal it guards against on content this benign. Flipping `PRUNIVERSITY_FALLBACKS=1` before confirming the beta is a way to make things worse.

## The Buckets, with Real Work Mapped In

Eight buckets below, grouped by what a learner or a builder actually touches, not by any numbering the docs already use, because the docs don't number capabilities like this.

### Content · Built · Solid
Markdown plus frontmatter is the whole content model, validated by a hand-rolled schema shared by everything that reads a lesson.

*Real work*
- **Six check kinds.** `mcq`, `multi`, `order`, `fill` grade offline; `scenario` and `code` self-grade against a rubric and a model answer.
- **Gotchas.** A `why` and a `do` are required on every gotcha, so a gotcha with no next move is rejected rather than shipped as a complaint.
- **Sources.** First-party only, at least one required; `further` is optional, unmaintained, and every entry needs a label.
- **Audiences.** Six roles in a controlled list; the validator rejects an id it doesn't know, so a typo can't quietly hide a lesson from a role page.
- **Authoring.** `npm run new` scaffolds a lesson file; `pruniversity_add` does the same thing from inside Claude Code, through the same validator.

> **Note:** Check ids are permanent. Progress is keyed on them, so renaming one throws away everyone's history for that check. Add a new check instead.

> **Team note:** In 84 of 100 multiple choice checks the correct option used to be the single longest one, and 95 of 100 had the answer at index 1, so picking the second option every time scored 95%. Fixed now, by hashing the check id into the answer position. Nothing in `AGENTS.md` yet stops the next authored check from drifting back the same way.

### Progress · Built · Solid
Leitner boxes schedule review, and a self-graded check never gets to pretend it has a score.

*Real work*
- **Scheduling.** Leitner boxes over SM-2, on purpose: the intervals are a readable array, and tuning means editing five numbers, not reasoning about decay curves.
- **Streaks and a due queue.** Weighted by what's actually due, not just what exists.
- **Atomic writes.** One progress file per learner, no partial writes to recover from.
- **Self-grade.** A freeform check returns `correct: null` and shows the rubric and the model answer.

> **Note:** Inventing a score would make the progress data lie, and the progress data is the only thing making the spaced review worth anything.

### Web App · Built · Solid
Catalog, lesson pages, quiz, review, progress, and search, all server-rendered, no UI framework.

*Real work*
- **Catalog and lesson pages.** Plus a hub built around paths, projects, and tappable track rows, with a bonsai whose eight branches are the eight tracks.
- **Search.** One ranked engine behind `/search` and the MCP lessons tool, with kind, role, and surface filters.
- **No framework.** Vanilla JS islands, same as the site app; the interactive surface is a form and a check runner.

> **Note:** The app's pages are labels, counts, and state again. The explanatory blurbs under the headings on the catalog, `/journeys`, `/search`, `/for/<role>`, and the project page are gone.

### MCP · Built · Solid
Nine tools, sharing `lib/` with the web app, registered in the repo's `.mcp.json` so it's there in any session.

*Real work*
- **The tool set.** `status`, `lessons`, `read`, `start`, `answer`, `tutor`, `journeys`, `add`, `sync`.
- **Shared logic.** One search engine, one grader, one content loader, whether the caller is a browser or a terminal.
- **In-memory run state.** A restart drops an in-progress run; answered cards are already saved, only the current position is lost.

> **Team note:** A stray `console.log` on a stdio MCP server doesn't actually kill the connection on the SDK version running here. `processReadBuffer` catches the parse error and keeps looping, so the real symptom is a stream of parse errors while tool calls keep working. Stdout is still the protocol, and stderr is still where logging belongs.

### Accounts · Partial · Thin on Purpose
Multi-user sign-in and self sign-up are live. Everything around them is deliberately unfinished.

*Real work*
- **Sign-in.** Username and pin, backed by scrypt hashes on the volume, gated pages and API, one progress file per learner.
- **Single-user mode.** Preserved automatically whenever `PRUNIVERSITY_SECRET` is unset.
- **Self sign-up.** `/register` with a Turnstile check that skips itself when unconfigured, and a per-IP hourly budget.

> **Worth flagging:** No password reset, no verified email, no way to read the sign-up list beyond a username, email, and join date printout. That's the whole CRM.

### Journeys, Paths, and Projects · Built · Solid
Ordered runs, longer builds, and assignable bundles, all layered on lessons that already exist.

*Real work*
- **Paths.** Ordered runs through existing lessons; a path derives its own minutes, question count, and surface from the lessons it names.
- **Projects.** Longer builds with their own steps, ticked off rather than graded, because a build either exists or it doesn't.
- **Journeys.** Assignable bundles of lessons, paths, courses, and projects, with a library that bubbles featured and new ones, per-learner enrollment recording who assigned it, derived progress, and a `follows` chain for what comes next.
- **Assigning one.** `npm run journey` or the `pruniversity_journeys` MCP tool.

> **Team note:** A personal journey is still a file, so it needs a deploy to reach the hosted app. Worth revisiting if assigning a custom journey per person becomes a weekly thing rather than an occasional one.

### Sync and Staleness · Partial · Does Half the Job on Purpose
Sync tells you what moved. It never rewrites what a person already approved.

*Real work*
- **Hashing.** Every tracked source gets hashed; a change flags any lesson that cites it (high confidence) or shares its tags (low confidence).
- **Never edits a published lesson.** A machine can say a lesson looks out of date; a person decides what it now says.
- **Drafting.** `--draft` writes to `content/inbox/`, the only thing in the app or the MCP server that calls the Anthropic API.

> **The catch:** `ANTHROPIC_API_KEY` lives in the vault, for drafts only. Nothing else in the app or the MCP server needs a key.

> **Note:** Only add sources that serve clean Markdown. Hashing a rendered HTML page reports a change every time the nav moves, which spams false staleness flags instead of real ones.

### Content Depth · Not Yet · The Actual Gap
The bucket everything above is waiting on.

*What's thin*
- **Tracks thinner than their courses describe.** Most tracks carry one lesson. `context` describes handoffs and has only `status-bar`; `tools` has a lane no lesson covers; `skill-design` covers naming and nothing else.
- **A gotchas index.** Deferred until enough lessons carry gotchas to make the page worth opening; two lessons carry them as exemplars today.
- **More roles.** Six now, each with at least three lessons and a journey. Splitting further means role pages that are mostly empty, which teaches people the filter is broken.
- **Fuzzy search.** Deferred on purpose; a weighted scan over thirty-odd lessons is a few milliseconds, worth revisiting at a few hundred, not before.

> **Worth flagging:** The wording is honest now, which makes the backlog obvious: write those lessons instead of describing them from the course page.

## The Parts That Are Mostly Air

Named but not built, and not a roadmap promise. These are scope calls rather than commitments.

- **A gotchas index.** Worth doing once enough lessons carry gotchas to make the page worth opening. Backfilling the other lessons is content work, not code work.
- **More roles.** Support, ops, exec, and similar splits would need enough lessons per role first, or the page just teaches people the filter is broken.
- **Fuzzy search.** No typo tolerance, no stemming, no prebuilt index, on purpose. Revisit at a few hundred lessons.
- **Leaderboards and a journey-authoring UI.** Both need infrastructure this doesn't have yet: shared state and hosting for one, and enough personal-journey requests to justify the other.

## What Actually Gates This

- `HIGH` **The vault key.** `npm run sync -- --draft` needs `ANTHROPIC_API_KEY` to turn a changelog entry into a draft lesson. It's the only thing in the app or the MCP server that calls the API, and it lives in the vault, not in this repo.
- `MED` **Source list validity.** Whether the tracked doc list is the right set is an empirical question. The first few `npm run sync` runs will show whether it produces signal or noise.
- `MED` **The surface-split gap.** A `surface: browser` lesson can still hand a reader a workshop needing a checkout. The workshop step says so, but the note at the top of a lesson page only fires when `surface` is `claude-code`, so the warning arrives after they've already started.
- `LOW` **Tag vocabulary.** Tags are freeform, and the staleness matcher keys off them. A controlled tag list is the fix, worth doing once there are enough lessons to see the collisions.

## Gotchas

None are dealbreakers. Each is real work already done, or a real unknown still open.

- `HIGH` **Check ids are permanent.** Renaming one throws away everyone's progress history for that check. Add a new check instead.
- `HIGH` **Quiz gaming, fixed but unfenced.** The 95-of-100 "always pick option two" exploit is fixed by hashing the check id into the answer position, but nothing yet stops the next authored check from drifting back the same way.
- `MED` **Sync source shape.** Only URLs that serve clean Markdown belong in the tracked list. A rendered HTML page reports a change every time the nav moves.
- `MED` **The fallback flag.** Flipping `PRUNIVERSITY_FALLBACKS=1` before the beta is actually granted on the key turns every server-side call into a 400, worse than just refusing.
- `MED` **The MCP stdout rule, mostly forgiving.** Logging to stdout in `mcp/` sounds like a guaranteed kill switch. On the SDK version running here it just spams parse errors while tool calls keep working, which is a quieter failure but still the wrong place to log.
- `LOW` **A personal journey needs a deploy.** Same as a lesson or a path: it's a file, so reaching the hosted app means shipping it.
- `LOW` **A password reset is a person.** Resetting anyone's pin still runs through `npm run account` by hand. There's no self-serve path yet.

---

*Sources: PROJECT.md (state, scope, decisions) · ARCHITECTURE.md (how it's put together and why) · apps/pruniversity/AGENTS.md (how to work on it, lesson by lesson)*
