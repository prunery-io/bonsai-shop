# Architecture

Trellis is a Claude Code mod: plain ES modules that Claude Code loads into its own engine, plus a small local web app for the pages. There is no build step and nothing to install beyond Node and a Chromium browser already on the machine.

## The Plugin

One plugin in the bonsai shop's marketplace: the mod in `hooks/`, the app in `ui/`, the montage, commit and pull request skills in `skills/`, the built-in toolkits in `toolkits/` and the lanes in `lanes/lanes.json`. The passes and tones come from [shears](../shears), which Trellis runs but doesn't ship. Without shears a pass goes as a plain prompt and the Tones tab is empty.

## The Mod

`hooks/hooks.json` names one module, `hooks/register.mjs`, which wires the engine's events to the features. Every hook receives `$`, the engine's interface for state, files, processes, the browser tools, model calls and the UI. Nothing in `hooks/` touches Node directly.

### State

Every value the mod keeps between events is an atom declared in `hooks/state.mjs` and read and written only through its functions. Each atom carries a shape tag (`line-5`, `view-9`, `work-4`). A plugin reload runs `register` again with module variables reset and atoms kept, so a changed shape is how new code recognizes and migrates an old value.

| Atom | Holds |
|---|---|
| `line` | The session's work, its moves and checks, and its pieces |
| `view` | Whether the app is open, the picked montage, the montage's motion, the last notice |
| `work` | The lanes the work has touched, what each lane suggests, and the bar's mark |
| `kits`, `skills`, `steps`, `tones`, `montages` | What each page lists, refreshed from disk. Each skill carries its kind, lanes and role |

Files that outlive a session live under `~/.claude/trellis/`. Modules named `*-files.mjs` own those files and are pure apart from the reads and writes, which keeps their logic testable without the engine.

### The Line

`line.mjs` is pure: making a step, finding the current one, blanks, the montage motion option, and `dropStep`, which places a dragged step before another waiting one or at the end of a piece or the main line. A step is a move or a check (`kind`). `checksOf` is derived, never stored: the rows between a move and the move before it in its group, where a group is a piece, the moves before the work, or the main line after it. A Fix made by `fixAndRecheck` carries `repairs` and doesn't start a group, which keeps it from waiting on the finding it fixes. `rowView` and `stepsView` word each row for the page, and `insertStep` puts a new step before a waiting one. `checks.mjs` drives it. A check's verdict comes from the `done` tool's `verdict` and `note`, or a clean end for a slash command, except the ones `callsDone` names (`/trellis:commit`, `/trellis:open-pr`): they go out with `--step`, and a turn that ends without `done` waits on `open`. `sendNext` pauses on `found` in front of a move whose checks hold a finding. Work started from the Work box waits in `pendingWork` while the moves marked `before` run. A step marked `own` holds words the person wrote, and only those change after they're added (`retext`); `partsOf` splits a prompt at its blanks so the page can mark what was filled in. Work ends through the `done` tool or a press, and each `turn.complete` advances to the next check, sending prompt checks as prompts and command checks as commands. A double click never finishes two checks, because a press made against an older line is dropped. A turn belongs to the running step unless it opens with something the person typed while the checks ran (`typed`), and that turn's id is kept as `theirs`. Its end never finishes a step.

### Pieces

`pieces.mjs` splits work into up to four background agents through `$.agent.spawn`. Each agent asks the `done` tool for its next item and is handed a check, a stop or the finish, so a check added to a running piece still runs. A piece that shares a lane with an earlier unfinished one waits. When every piece is in, their reports ride on the first main-line check after the merge. A piece's checks end with a verdict through the same `done` tool, and a finding holds the piece in front of its next move until the person continues it, which runs it anyway.

### Plan Limits

`limits.mjs` is pure: `overLimit` takes a budget and the next step's name, and answers with the limit that step would run past and why, or null. The budget is the [Quota](../quota) plugin's `budget` value in `$.state`, which any plugin can read and only Quota writes:

```ts
type Budget = {
  limits: { kind: string; label: string; left: number; resetsAt: number | null }[]
  prices: { typical: number | null; byLabel: Record<string, number> }
}
```

`label` reads mid-sentence, like `5-hour` or `weekly`. `left` is in points of that limit and prices are in points of the `five_hour` one, so only that limit is compared with a price. The rest stop the line when they're nearly out. `limitAhead` in `checks.mjs` asks before each main-line step, before work that waited behind its moves, before pieces start, and before a piece's next check. The main line waits on `limit` and a piece is held with its own `limit`. Going past one keeps its reset time in `passedLimit`, which is how the steps after it know not to stop. With no budget to read, every answer is null.

### Lanes

`lanes.mjs` is pure: `lanesOf` gives a path one lane or none. The repo's own `.trellis.json` answers first, then the repo's entry in lanes.json's `projects`, then the generics, and the first that knows the file is the whole answer. The generics are tried by how sure they are: `names`, `places` (folders that settle what's in them, such as `tests`), `types`, `papers` (folders that speak only for documents, such as `specs`), `folders` (which only lean one way), then `loose` types any lane could hold. `shared` files have no lane. Add a generic rule only when it's true in any repo. `repo.mjs` reads lanes.json once and `.trellis.json` on each look, and says once what's wrong with it. Lanes do three things: a lane's `suggests` decides the passes the work calls for, pieces that share a lane run one after another, and a piece's prompt names its lanes so its agent leaves other files to the other pieces.

### Suggestions

A Passes check (`/trellis suggested`) is never sent. When `checks.mjs` reaches it, `work.mjs` takes the passes due from `passesNow` in `library.mjs`, then reads the lanes of the files git says changed and adds their other suggestions through each lane's `suggests` in lanes.json, or the repo's `.trellis.json`. A pass no toolkit has a move for runs by its own command. With no person at the session the lanes give the passes too. `expandSuggested` in `line.mjs` marks the placeholder done and puts the new checks after it, each marked with `from`. In review the first of them is held. `reset` drops every check with a `from`, so the next round suggests again.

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

## Montages

The `montage` tool adds steps. A capture never goes through Claude:

1. `capture.mjs` calls the browser Claude is driving (the preview pane, the Claude Browser pane or Claude in Chrome) through its MCP server for the screenshot.
2. A page script, `findSpots`, reports where people and credentials sit. It checks inputs by type, name and label, table and grid columns by header, and labeled values. It also finds emails, phone numbers, tokens and key-value pairs anywhere in the text, code blocks included. It reads the page and never changes it.
3. The screenshot is written to a scratch folder owned by this session, with a lock and a heartbeat so parallel sessions never clear each other's.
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
| `tests/*.test.mjs` under `node --test` | The pure modules, the pages rendered to HTML, the server, lanes, montage files and tones |
| `tests/trellis.test.ts` under `claude plugin test` | The mod end to end against stubbed engine events: the line, pieces, montages, steps and tones |

`npm run app` serves the pages on a sample session from `scripts/app.mjs`, which plays the mod's part, for checking the UI in a browser.

## Files

| File | Owns |
|---|---|
| `register.mjs` | Wiring events to features, and the bar |
| `app.mjs` | Turning Trellis on, the snapshot, and the routers for presses, questions and jobs |
| `bridge.mjs` | Starting the server, posting state and answers, opening pages |
| `state.mjs` | Every atom |
| `line.mjs`, `checks.mjs` | The line, moves and their checks, and how it advances |
| `attach.mjs` | Posting a montage to its pull request, through `gh` or `glab` |
| `summary.mjs` | The words for where the line stands, on the bar and the Work page |
| `pieces.mjs` | Pieces and their agents |
| `limits.mjs` | Whether the next step fits in what's left of the plan's limits |
| `lanes.mjs`, `repo.mjs` | Lanes, the repo root and its settings file |
| `toolkits.mjs`, `kit-files.mjs` | Toolkits, their shelves, skills |
| `skill-files.mjs` | The skill index: kinds, lanes and roles |
| `work.mjs` | The lanes the work touched, and what the Passes check turns into |
| `steps.mjs`, `step-files.mjs` | Step roles, edits and merges |
| `tones.mjs`, `tone-files.mjs` | Tones and how they inherit |
| `montage.mjs`, `montage-files.mjs` | The montage tool, its page and its records |
| `capture.mjs`, `scratch.mjs` | Screenshots, spots and scratch folders |
| `pdf.mjs`, `gif.mjs`, `scrub.mjs`, `record.mjs` | The PDF, GIF, mosaic and recording |
| `headless.mjs` | Running a page in the installed browser and reading its answer back |
| `jobs.mjs` | Long work as progress rows |

`library.mjs` and `library-match.mjs` read `library/skills.json` and rank the tools a session has for the work at hand: only a tool the person's last prompt or an edited file calls for is ranked, and the lanes the work touched add one to break ties. Entries marked `pass` are kept apart: a pass is due once an edit calls for it, by its files or by a lane of the file whose `suggests` names it (`passesForLanes`), all due passes show uncapped, and `takePasses` takes them off when a prompt runs them by command or with "trellis passes". Edits made after a prompt that ran passes call for no pass. `takePasses` runs on the `prompt.submit` path, behind a cheap check for a `/` or the word trellis, because the list it returns rides on that prompt as context; it is the only time the library adds to Claude's context. The bar's Run passes button sends `passesPrompt` for every pass due. The status line shows the passes and picks once, clears when none are left, and shows nothing while `suggestOn` is false (`TRELLIS_SUGGEST`, then `~/.claude/trellis/prefs.json`). Other matching runs only in interactive sessions and after the prompt or edit has gone through, off the hook's path. Results go to the bar, the status line, `/trellis` and a `library` toolkit, which is never written back.
