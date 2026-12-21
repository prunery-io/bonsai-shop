# Trellis

A Claude Code plugin that gives work something to climb. Line up the moves and checks that come before and after the work, split the work into pieces that run side by side, and prove the result with a montage.

## Install

```text
/plugin marketplace add prunery-io/bonsai-shop
/plugin install trellis@bonsai-shop
/plugin install shears@bonsai-shop
```

Trellis runs shears' reviewers as its passes and shears' tones on its Tones tab. It works without shears, but then a pass goes as a plain prompt and there are no tones. Start a new session after installing.

| Needed for | What |
|---|---|
| The app | Node 18 or later on the `PATH` |
| PDFs, GIFs, video and scrubbing | Chrome or Edge, already installed |
| Stitch with GPT on a tone | `codex`, signed in |

## Open the App

`/trellis` opens the app for the session, in the side panel's browser on Claude Desktop. Until then there's no bar and no `done` or `split` tool. **On in every session** in the plugin settings (`/config`) opens it at session start. In a terminal nothing draws, and `/trellis` answers in text.

## Try It

1. Run `/trellis`. The Work tab opens.
2. Press **Add defaults** above the **Queue**. The passes, the gates and a montage land in it.
3. Press **Add** under the queue, or hover the gap between two rows and press **+**, to add something right there. Add **Commit** at the end and the checks above it become its checks.
4. In **Work**, describe a change and press **Start**. When Claude finishes it marks the work done, or press **Done** yourself, and the line runs one step at a time.
5. Press **Create montage** on the bar. Claude walks the change in the browser and each screenshot lands on the Montage tab.

## The Tabs

| Tab | What it's for |
|---|---|
| Work | Where the work stands, the Work box, and the line of moves and checks |
| Montage | Step through a montage, flag steps, scrub, and build the PDF, GIF or video |
| Toolkits | Toolkits of moves, and every skill in the session sorted by kind and lane |
| Steps | Which skill runs each pass: shears' reviewer, or one of yours |
| Tones | Apply a tone to text, or make your own tone |

### Moves and Checks

The line is moves and checks in the order they run. A move changes something: the work itself, a fix, a commit, a push. A check looks: a pass, the gates, a review, a montage. Moves draw square with their icon and checks draw round with their number.

The checks between a move and the move before it are that move's checks, tied into it by a stem. A check ends with a verdict through `mcp__trellis__done`: passed, or found something it couldn't fix. A finding doesn't stop the line on the spot. The rest of that move's checks still run, then the line stops in front of the move, which reads **Blocked**. **Fix and recheck** puts a Fix in after the finding, its blank filled with what was found, then the check again. **Run anyway** goes ahead and keeps the finding on its check. A slash command check that ends clean has passed.

A session moves through Work, Checks and Done. Work ends when you press **Done** or Claude calls `mcp__trellis__done`, and the line after it runs one step at a time, each as its own turn. A prompt step stays open until Claude marks it done or you press **Next check**. A new prompt after the line finishes reopens the work and resets every step, except the moves that ran before the work.

### Adding Where It Runs

**Add** at the end of the line, and at the end of each piece, opens a row in the line right there. Hovering the timeline between two waiting rows shows a **+** that opens it in that gap, and from the keyboard, **A** on any control of a waiting row opens it just above that row. The row lists what's due at that spot: a pass the work's lanes call for, housekeeping again once a move above it edited the code, the checks the move below usually wants, and Fix. **All moves and checks** shows the whole toolkit, checks on one side and moves on the other, and the filter narrows every toolkit by name. With nothing due there, it starts on the whole toolkit. Nothing is grayed out for having run; it says where it last ran. **Write your own…** at the foot of the list turns the row into a box for a prompt or a /command. The arrows walk the picks, Enter adds one, and **x**, Escape or a click off the row cancels and puts focus back where it was.

Words you wrote, a prompt of your own or what you filled into a blank, show in blue in the step's prompt line. Press them while the step is waiting to change them; a toolkit's prompt stays as the toolkit wrote it.

Every waiting step can move. Drag it by its marker to another spot, onto a piece to send it there, or onto **Then** to run it after the pieces. The up and down buttons do the same from the keyboard. A running or finished step stays put.

### Git

The Code toolkit carries the everyday git steps: **New branch**, **New worktree**, **Sync**, **Commit**, **Push**, **Open PR** and **PR status**. New branch, New worktree and Sync run ahead of the work: start the work from the Work box and they go first. New worktree makes a second checkout beside the repo on a new branch and does the work there. Commit, Push and Open PR come onto the line paused, so nothing leaves the machine until you press **Continue**. Commit writes its message in the repo's own commit style or `VOICE.md` when it has one, else through `/shears:tone brief`. Open PR and PR status use `gh`. None of them is a default check.

### Pieces

Work made of separate changes can split into up to four pieces that run at the same time. Each piece is a background agent told which lanes are its own. It does its part, then runs its own checks. The checks under **Then** wait for every piece and run once on the combined work, and pieces that share a lane run one after another. In **Work**, write each part, open **Lanes** to pick its lanes, press **Add lane**, then **Start lanes**. Claude also splits work itself with `mcp__trellis__split` when you ask for several things at once.

### Passes

| Pass | Runs |
|---|---|
| Acceptance | `/shears:simon-cowell` |
| Housekeeping | `/shears:housekeeping` |
| Accessibility | `/shears:helen-keller` |
| Security | `/shears:paul-blart` |
| Durability | `/shears:gordon-ramsay` |

Each lane suggests the passes that suit it: accessibility and acceptance for UX and frontend, security and durability for backend, data and infra, a tone pass for docs. Housekeeping is due after any edit. The **Passes** check stands in the queue until the work is done, then turns into the passes the changed files call for. `trellis passes` in a prompt runs every pass due, and `trellis passes a11y and security` runs the ones it names.

On the Steps tab, give a pass to a skill of your own, for all work or for one lane. An API reviewer of yours can take Security for Backend while shears keeps the rest. Trellis only records the name and never writes into your skills.

### Tones

The Tones tab lists shears' tones and yours. Paste text, pick a tone and press **Apply tone**, or **Add as a check** to run it on the prose the work touched. Your own tones live in `~/.claude/tones/`, where `/shears:tone` reads them too, and keep only what they change from the tone they start from.

### Montages

A montage is a step-by-step walkthrough that proves a change did its job. Claude drives the browser and Trellis takes each screenshot itself, so the images never cost Claude tokens. Haiku checks each image against its caption, and commits, tickets and notes join as steps of their own.

- **How it moves.** The montage check's toggle picks a GIF slideshow (the default), a captioned video, or pictures only. Every montage keeps a PDF.
- **Scrub.** Each screenshot records where names, emails, phone numbers, logins and secrets sat. **Scrub** rebuilds the outputs with those spots turned to mosaic in the pixels. **Edit scrub boxes** adds, moves or removes boxes by hand.
- **QA checklist.** The QA checklist move writes one a tester can run without reading the code, and it goes in the PDF.

## Commands

| Command | What it does |
|---|---|
| `/trellis` | Open the app, or print where the line stands in a terminal |
| `/trellis checks`, `montage`, `toolkits`, `steps`, `tones` | Open that tab |
| `/trellis done` | Finish the work, or the open check |
| `/trellis run` | Start the checks now, or continue after a pause or a failure |
| `/trellis add <prompt or /command>` | Add a check at the end of the line |
| `/trellis suggested` | Add the Passes check |
| `/trellis suggest on`, `/trellis suggest off` | Status line suggestions on or off |
| `/trellis skill <name>: <what it does>` | Draft a new skill |
| `/trellis tag <skill> <toolkit>` | Add a skill to a toolkit |
| `/trellis:montage [scope]` | Create a montage |

## Configuration

### Lanes

Lanes live in `lanes/lanes.json`. A file is placed by its project's globs first, then `anyLane`, then every lane's globs, and a file nothing matches has no lane. A repo changes what a lane suggests in its own `.trellis.json`:

```json
{ "suggests": { "data": ["security", "durability"] } }
```

### Toolkits

A toolkit is one JSON file, and where it lives decides who has it. When two share an id, the closest wins.

| Shelf | Folder | Who gets it |
|---|---|---|
| This repo | `.claude/trellis/toolkits/` | Everyone working in that repo |
| Personal | `~/.claude/trellis/toolkits/` | You |
| Built in | `toolkits/` in this plugin | Everyone with Trellis |

```json
{
  "id": "code",
  "label": "Code",
  "about": "Gates, review and proof for any repo",
  "moves": [
    { "id": "gates", "label": "Run the gates", "group": "Review", "run": "Run lint, the tests and the build. Report failures only." },
    { "id": "branch", "label": "New branch", "kind": "move", "at": "before", "group": "Git", "run": "Create a branch for the work and switch to it." },
    { "id": "fix", "label": "Fix", "kind": "move", "group": "Change", "run": "Fix this: {problem}. Find the cause first." },
    { "id": "commit", "label": "Commit", "kind": "move", "group": "Git", "pause": true, "wants": ["gates"], "run": "Commit this work." }
  ],
  "checks": ["gates"]
}
```

A move is a check unless it says `"kind": "move"`. `"at": "before"` runs it ahead of the work, `"wants"` names the checks the add row offers in front of it, `"group"` is the heading it shows under, and `"pause": true` puts it on the line with **Pause before** already on.

## Where Files Live

Everything Trellis keeps is under `~/.claude/trellis/` (`%USERPROFILE%\.claude\trellis\` on Windows), never in your repo. Personal tones are the exception, in `~/.claude/tones/` beside shears.

| What | Where | How long |
|---|---|---|
| Montage records | `montages/<key>.json` | Until you delete the montage or its branch is gone |
| Montage PDF, GIF and video | `montages/<key>.pdf`, `.gif`, `.mp4` | The newest 10 PDFs, and the GIF and video with them |
| Screenshots | `scratch/<key>-<session>/` | 3 days, so a scrub can rebuild |
| Who runs each pass | `steps/<name>/` | Kept |
| Your toolkits | `toolkits/<id>.json` | Kept |

## Development

```bash
npm run lint   # Validate the plugin and syntax-check the app, the encoder and the demo
npm test       # The node suites, then claude plugin test
npm run app    # The app on a sample session, no Claude needed
```

How it's built is in [ARCHITECTURE.md](ARCHITECTURE.md), and the rules for bots working here are in [AGENTS.md](AGENTS.md).
