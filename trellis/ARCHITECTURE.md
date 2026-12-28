# Architecture

Trellis is a Claude Code mod: plain ES modules that Claude Code loads into its own engine, plus a small local web app for the pages. There is no build step and nothing to install beyond Node and a Chromium browser already on the machine.

## The Plugin

One plugin in the bonsai shop's marketplace: the mod in `hooks/`, the app in `ui/`, the montage, commit and pull request skills in `skills/`, the built-in toolkits in `toolkits/` and the lanes in `lanes/lanes.json`. The passes and tones come from [shears](../shears), which Trellis runs but doesn't ship. Without shears a pass goes as a plain prompt and the Tones tab is empty.

## The Mod

`hooks/hooks.json` names one module, `hooks/register.mjs`, which wires the engine's events to the features. Every hook receives `$`, the engine's interface for state, files, processes, the browser tools, model calls and the UI. Nothing in `hooks/` touches Node directly.

### State

Every value the mod keeps between events is an atom declared in `hooks/state.mjs` and read and written only through its functions. Each atom carries a shape tag (`line-5`, `view-11`, `work-5`). A plugin reload runs `register` again with module variables reset and atoms kept. A changed shape is how new code recognizes and migrates an old value.

| Atom | Holds |
|---|---|
| `line` | The session's work, its moves and checks, and its pieces |
| `view` | Whether the app is open, the picked montage, the montage's motion, the last notice |
| `work` | The lanes the work has touched, what each lane suggests, and the bar's mark |
| `place` | The checkouts the work has been in, and the one the checks run in |
| `doing`, `words`, `lanes` | What each job was last doing, the words between the pergola and its lanes, and the lanes on the pergola's bar |
| `door`, `jobs` | Where the app's server listens, and long work as progress rows |
| `kits`, `skills`, `steps`, `tones`, `montages` | What each page lists, refreshed from disk. Each skill carries its kind, lanes and role |

Files that outlive a session live under `~/.claude/trellis/`. Modules named `*-files.mjs` own those files and are pure apart from the reads and writes, which keeps their logic testable without the engine.

### The Line

`line.mjs` is pure: making a step, finding the current one, blanks, the montage motion option, and `dropStep`, which places a dragged step before another waiting one or at the end of a piece or the main line. A step dropped before one that has started since goes next after it. A step is a move or a check (`kind`). `checksOf` is derived, never stored: the rows between a move and the move before it in its group, where a group is a piece, the moves before the work, or the main line after it. A Fix made by `fixAndRecheck` carries `repairs` and doesn't start a group, which keeps it from waiting on the finding it fixes. `rowView` and `stepsView` word each row for the page, and `insertStep` puts a new step before a waiting one. `checks.mjs` drives it. A check's verdict comes from the `done` tool's `verdict` and `note`, or a clean end for a slash command, except the ones `callsDone` names (`/trellis:commit`, `/trellis:open-pr`): they go out with `--step`. When the turn of a step that calls `done` ends without it, the step waits on `open` if Claude ended on a question or a commit step made no commit. Otherwise it's over, and its note says Claude never said how it went. `sendNext` pauses on `found` in front of a move whose checks hold a finding. Work started from the Work box waits in `pendingWork` while the moves marked `before` run. A step marked `own` holds words the person wrote, and only those change after they're added (`retext`); `partsOf` splits a prompt at its blanks for the page to mark what was filled in. Work ends through the `done` tool or a press, and each `turn.complete` advances to the next check, sending prompt checks as prompts and command checks as commands. A double click never finishes two checks, because a press made against an older line is dropped. A turn belongs to the running step unless it opens with something the person typed while the checks ran (`typed`), and that turn's id is kept as `theirs`. Its end never finishes a step.

### Pieces

`pieces.mjs` splits work into up to four background agents through `$.agent.spawn`. Each agent asks the `done` tool for its next item and is handed a check, a stop or the finish. A check added to a running piece still runs. A piece that shares a lane with an earlier unfinished one waits. When every piece is in, their reports ride on the first main-line check after the merge. A piece's checks end with a verdict through the same `done` tool, and a finding holds the piece in front of its next move until the person continues it, which runs it anyway.

### Plan Limits

`limits.mjs` is pure: `overLimit` takes a budget and the next step's name, and answers with the limit that step would run past and why, or null. The budget is the [Quota](../quota) plugin's `budget` value in `$.state`, which any plugin can read and only Quota writes:

```ts
type Budget = {
  limits: { kind: string; label: string; left: number; resetsAt: number | null }[]
  prices: { typical: number | null; byLabel: Record<string, number> }
}
```

`label` reads mid-sentence, like `5-hour` or `weekly`. `left` is in points of that limit and prices are in points of the `five_hour` one. Only that limit is compared with a price. The rest stop the line when they're nearly out. `limitAhead` in `checks.mjs` asks before each main-line step, before work that waited behind its moves, before pieces start, and before a piece's next check. The main line waits on `limit` and a piece is held with its own `limit`. Going past one keeps its reset time in `passedLimit`, which is how the steps after it know not to stop. With no budget to read, every answer is null.

### Lanes

`lanes.mjs` is pure: `lanesOf` gives a path one lane or none. The repo's own `.trellis.json` answers first, then the repo's entry in lanes.json's `projects`, then the generics, and the first that knows the file is the whole answer. The generics are tried by how sure they are: `names`, `places` (folders that settle what's in them, such as `tests`), `types`, `papers` (folders that speak only for documents, such as `specs`), `folders` (which only lean one way), then `loose` types any lane could hold. `shared` files have no lane. Add a generic rule only when it's true in any repo. `repo.mjs` reads lanes.json once and `.trellis.json` on each look, and says once what's wrong with it. Lanes do three things: a lane's `suggests` decides the passes the work calls for, pieces that share a lane run one after another, and a piece's prompt names its lanes, which keeps its agent out of the other pieces' files.

### Suggestions

A Pick reviews check (`/trellis suggested`) is never sent. When `checks.mjs` reaches it, `work.mjs` reads the lanes of the files git says changed and takes what each lane `suggests` in lanes.json, or the repo's `.trellis.json`, plus the passes `library.mjs` has as due. A pass is left out only when `library.mjs` knows it ran since the last change, because what it has as due is lost on a reload. The step keeps what was left out and why. A pass no toolkit has a move for runs by its own command. With no person at the session the lanes give the passes too. `expandSuggested` in `line.mjs` marks the placeholder done and puts the new checks after it, each marked with `from`. The line waits on `pick` there, where `togglePick` leaves one out, and `joinPicks` turns the reviews still in into one step, so they run in one turn with one report. Only the four in `REVIEWERS` come up, acceptance only when `goalOf` finds what says what to build (a ticket, a plan, a handoff, requirements or a list in the prompt), and housekeeping always follows. `reset` drops every check with a `from`, and the next round suggests again.

Each step on the main line keeps a mark of how the code looked when it ended, from `lookNow` in `place.mjs`, which only asks git. When the code no longer matches, `lineUpAgain` in `line.mjs` puts housekeeping back in front of the next move.

`skill-files.mjs` sorts skills into kinds, lanes and roles, first by the skill's own name and then by its description. A skill the words can't sort goes to Haiku in one batch from `toolkits.mjs`, off the clock. The answers are kept by a fingerprint of the description.

### Steps and Tones

A step is a role. `step-files.mjs` lists the five roles and the shears skill that fills each (`ROLES`), and reads what the person gave them: a skill of theirs for the whole role in `~/.claude/trellis/steps/<name>/use.json`, or for one lane in `lanes.json` beside it. `routeText` in `steps.mjs` catches a role's shears command and runs that skill when the work is all in its lanes. When the work spans more lanes, it sends a prompt that splits the role between the skills (`splitPlan`). Trellis never writes into the person's skills.

`tone-files.mjs` resolves a tone from its file, the tone it starts from and the built-in with its id, three levels at most. Built-ins come from shears beside Trellis in a checkout of the shop, else from its newest install in the plugin cache, and personal tones live in `~/.claude/tones/`, where `/shears:tone` reads them the same way. `CATCHES` in that module is the plain-words list of what Deslop scrubs, which the Tones tab compares and a tone's `allow` refers to.

## The App

`ui/server.mjs` is a separate Node process that `bridge.mjs` starts for each Desktop session. It listens on 127.0.0.1 only and exits with the session. A page opens with the session's token, which the server swaps for an HttpOnly cookie before the page loads. The page policy allows no inline scripts or style attributes. Anything placed by data, such as a box on a screenshot or an aspect ratio, rides in a `data-` attribute that `app.js` applies after each paint.

The mod and the page talk three ways:

| Way | Path | Answer |
|---|---|---|
| Press | The page posts to `/api/act`, and the server passes it to the mod as a line on its stdout | The next state |
| Question | The page posts to `/api/ask` and waits | The mod's reply, posted to `/api/reply` |
| Job | A press starts it | Progress rows in the state, with cancel |

The mod posts each new state to `/api/state` and pages long-poll `/api/poll`. A page is one module in `ui/assets/page-<name>.js` that turns state into HTML. `app.js` repaints only when a page's own slice changed, and puts focus and the caret back on the control with the same key. Shared helpers are in `dom.js`. Colors come from `tokens.css` and `theme.css`, and `trellis.css` uses only their names. `native.css` loads last and sets the app's look over them: the system font, neutral grounds and borderless fills.

## The Pergola

`/pergola` makes one session the pergola over up to four others. Each lane still runs its own line. The pergola only sees it and presses on it.

`hub/server.mjs` carries both. It's one Node process for the computer, started by `hub/start.mjs`, and no session owns it. It writes its port and token to `~/.claude/trellis/pergola/hub.json`, which only this person can read. A hub that can't have its old port back makes a new token too, and so does each session's page server: whatever took the port has been sent the old one. Sessions look for that file every 20 seconds. The hub stops ten minutes after the last session leaves. `hub/board.mjs` holds the rules on who has which place, with no files or HTTP in it.

| Way | What goes |
|---|---|
| Lane to pergola | The same slices its own Work page draws, each time `publish` runs and something changed |
| Pergola to lane | A press, handed to `onAct` as if it came from the lane's own page |
| Pergola to lane | A note, from its `tend` tool or the page |
| Lane to pergola | That a note was read, once it's in front of Claude, and the `Got it:` line that answers it |
| Lane to pergola, or to another lane | A word, from its `tell` tool |

The hub takes only the presses in `PRESSES`, and only from the pergola. A press carries the line key it was made against. When two people press at once, or a page is behind, the lane drops the older press like it does on its own page.

`hand` in `pergola.mjs` puts a note in front of Claude. A running turn takes it beside its next tool result, or gets a turn for it once it's over. An idle session gets a turn of its own only when the note can't wait, because that turn reads the whole context again. Anything else is held and goes in beside the next prompt. What a pergola or a lane is told (`prompts/pergola.md`, `prompts/lane.md`) goes in the same way, once, and again after a compaction. `words.mjs` holds the wording.

A lane's answer to a question or a strike starts a turn on the pergola. Without that, a lane that got a wrong strike would argue with nobody listening.

Notes and words wait on the board until the session they're for says it has them. A hub restart or a pergola that's away doesn't lose them.

A strike needs no model to count it: the hub does. Strikes are left out of what the page draws, and `look` gives them to the pergola's Claude.

A fresh lane is `claude --bg` in the old lane's folder, with its permission mode. `--bg` picks the session's id and prints the first eight characters. The pergola marks the lane as `starting` first, then tells the hub to `expect` those characters, and the hub gives that session the old lane's place when it joins. A session with nobody at it asks the hub if it's `expected` before joining, which keeps `claude -p` scripts off the page. After a third strike this happens by itself, once per job.

`doing.mjs` listens to each step of the session and its piece agents, and keeps what each one is doing, in the words Claude gave the tool call. A look at a file never replaces a label that says more. It's saved with the session, so a reload doesn't blank a row. A lane sends that with its line, so showing it costs no model call. With `sumUp` on, Haiku writes that row from the agent's latest words instead, once a minute at most for each job. The card gives each job one row, and nothing an agent says can change its height. Of what an agent writes, only what `saidIn` makes of it goes up: one short status and up to five short points for each update. The rest stays in the session. A push adds one of its own: `shipped.mjs` asks git for the commit and sends up its subject and bullets. `moods.mjs` marks each one as a checkpoint, good news, a snag or none of them from its words, with no model call. The page's marks filter that list, and `app.js` keeps what's picked in the browser.

The win isn't fixed. `followWin` in `pergola.mjs` sends Haiku the talk, cut to what the person said and the last answer before each, with the win so far. It answers who really decides, what they'd call won, and whether the work is on it. It runs once for each message from the person, never for a turn, and `followWin` in the plugin's settings turns it off. A lane's own `Win:` line only stands until the person's words have been read. A session taken on in the middle of a turn hears `prompts/lane.md` beside its next tool result.

A name the person gives a lane is kept on the board as `name`, over whatever its session calls itself, and a fresh lane carries it on.

`laneParts` in `page-checks.js` draws a lane's line with the Work page's own rows, add sheet and presses. Everything inside a card belongs to its `data-lane`. `app.js` sends a press from there to that lane, and `ui.at` keeps what's open to one lane at a time.

`sidebar.mjs` files a session under Pergola in Desktop's sidebar. Each session moves only itself, because Desktop can ask before one session moves another. A pinned session leaves its section, which is why the pergola gets to the top by name.

`pergola-bar.mjs` words the pergola's own bar from the board, and `register.mjs` draws it in place of the usual one. `ui/assets/lane-status.js` says where a lane stands, for the bar and the page both. `ui/assets/docs-link.js` holds the docs page behind each help link, for the bars and the app's header.

The pergola has no button that answers a permission prompt. Claude can drive the browser panel the page sits in, and could press it for itself.

## Montages

The `montage` tool adds steps. A capture never goes through Claude:

1. `capture.mjs` calls the browser Claude is driving (the preview pane, the Claude Browser pane or Claude in Chrome) through its MCP server for the screenshot.
2. A page script, `findSpots`, reports where people and credentials sit. It checks inputs by type, name and label, table and grid columns by header, and labeled values. It also finds emails, phone numbers, tokens and key-value pairs anywhere in the text, code blocks included. It reads the page and never changes it.
3. The screenshot is written to a scratch folder owned by this session, with a lock and a heartbeat that keep parallel sessions from clearing each other's.
4. Haiku checks the image against the caption.

The outputs are built by the Chrome or Edge already installed:

| Output | How |
|---|---|
| PDF | `pdf.mjs` writes one self-contained HTML page and prints it headless |
| Slideshow GIF | `gif.mjs` runs `ui/assets/gif.js` in a page through `headless.mjs`, which loads it with `--dump-dom` and reads the answer back out of the page |
| Scrubbed screenshots | `scrub.mjs` does the same with `ui/assets/scrub.js`, which turns each spot to mosaic, with noise in every block, in the pixels |
| Video | `record.mjs` screenshots the driven tab a few times a second while Claude walks. `ui/encode.mjs` runs Chrome over a DevTools pipe, encodes H.264 with WebCodecs, captions each frame and runs the same mosaic, then `ui/mp4.mjs` writes the MP4 |

## Tests

| Suite | Covers |
|---|---|
| `tests/*.test.mjs` under `node --test` | The pure modules, the pages rendered to HTML and in a real browser, the servers, real git checkouts, lanes, montage files and tones |
| `tests/*.test.ts` under `claude plugin test` | The mod end to end against stubbed engine events: the line, pieces, where the work is, montages, steps, toolkits, tones and the pergola |

`npm run app` serves the pages on a sample session from `scripts/app.mjs`, which plays the mod's part, for checking the UI in a browser.

## Files

| File | Owns |
|---|---|
| `register.mjs` | Wiring events to features, and the bar |
| `app.mjs` | Turning Trellis on, the snapshot, and the routers for presses, questions and jobs |
| `bridge.mjs` | Starting the server, posting state and answers, opening pages |
| `pergola.mjs`, `sidebar.mjs` | The pergola and its lanes, the words between them, and their place in Desktop's sidebar |
| `words.mjs`, `handoff.mjs` | What a note, a handoff and a fresh lane's first prompt say, and saving a handoff |
| `hub/` | The process that carries lines and presses between sessions |
| `doing.mjs`, `command-words.mjs` | What a session and its pieces are doing and last said, and the words for a command Claude ran without describing it |
| `moods.mjs`, `shipped.mjs` | The mark beside an update, and what a push sends up |
| `state.mjs` | Every atom |
| `background.mjs` | What the session left running, so a step isn't over before it's back |
| `keep.mjs` | A session's line on disk, so a resumed session has it back |
| `place.mjs`, `folders.mjs` | Which checkout the work is in, and which folders a shell command works in |
| `line.mjs`, `checks.mjs` | The line, moves and their checks, and how it advances |
| `attach.mjs` | Posting a montage to its pull request, through `gh` or `glab` |
| `summary.mjs` | The words for where the line stands, on the bar and the Work page |
| `pergola-bar.mjs` | The words and the press on the pergola's bar |
| `system.mjs` | Which system this is, and opening a file or link in it |
| `pieces.mjs` | Pieces and their agents |
| `limits.mjs` | Whether the next step fits in what's left of the plan's limits |
| `lanes.mjs`, `repo.mjs` | Lanes, the repo root and its settings file |
| `ways.mjs` | How the repo works, in the one shape everything else reads. A company's build can fill it from somewhere other than the file |
| `pipeline.mjs`, `pipeline-reports.mjs` | Waiting for a commit's checks, and what each host's answer means |
| `toolkits.mjs`, `kit-files.mjs` | Toolkits, their shelves, skills |
| `skill-files.mjs` | The skill index: kinds, lanes and roles |
| `work.mjs` | The lanes the work touched, and what Pick reviews turns into |
| `steps.mjs`, `step-files.mjs` | Step roles, edits and merges |
| `tones.mjs`, `tone-files.mjs` | Tones and how they inherit |
| `montage.mjs`, `montage-files.mjs` | The montage tool, its page and its records |
| `capture.mjs`, `scratch.mjs` | Screenshots, spots and scratch folders |
| `pdf.mjs`, `gif.mjs`, `scrub.mjs`, `record.mjs` | The PDF, GIF, mosaic and recording |
| `headless.mjs` | Running a page in the installed browser and reading its answer back |
| `jobs.mjs` | Long work as progress rows |

`library.mjs` and `library-match.mjs` read `library/skills.json` and rank the tools a session has for the work at hand: only a tool the person's last prompt or an edited file calls for is ranked, and the lanes the work touched add one to break ties. Entries marked `pass` are kept apart: a pass is due once an edit calls for it, by its files or by a lane of the file whose `suggests` names it (`passesForLanes`), all due passes show uncapped, and `takePasses` takes them off when a prompt runs them by command or with "trellis passes". Edits made after a prompt that ran passes call for no pass. `takePasses` runs on the `prompt.submit` path, behind a cheap check for a `/` or the word trellis, because the list it returns rides on that prompt as context; it is the only time the library adds to Claude's context. The bar's Run passes button sends `passesAsk` for every pass due, which names the skill each step is given to. The engine doesn't tell a plugin of its own prompts, so `sendText` takes off the passes a prompt of Trellis's runs. The status line shows the passes and picks once, clears when none are left, and shows nothing while `suggestOn` is false (`TRELLIS_SUGGEST`, then `~/.claude/trellis/prefs.json`). Other matching runs only in interactive sessions and after the prompt or edit has gone through, off the hook's path. Results go to the bar, the status line, `/trellis` and a `library` toolkit, which is never written back.
