# Trellis

A Claude Code plugin that gives work something to climb. Line up checks to run after the work, split the work into pieces that run side by side, drag checks between them, and prove the result with a montage.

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

1. Run `/trellis`. The Checks tab opens.
2. Under **Add a check**, pick **Code** and press **Add defaults**. The passes, the gates and a montage land in the **Queue**.
3. Drag a check by its number to change the order, or use its up and down buttons.
4. In **Work**, describe a change and press **Start**. When Claude finishes it marks the work done, or press **Done** yourself, and the checks run one at a time.
5. Press **Create montage** on the bar. Claude walks the change in the browser and each screenshot lands on the Montage tab.

## The Tabs

| Tab | What it's for |
|---|---|
| Checks | Where the work stands, the Work box, the queue and adding checks |
| Montage | Step through a montage, flag steps, scrub, and build the PDF, GIF or video |
| Toolkits | Toolkits of moves, and every skill in the session sorted by kind and lane |
| Steps | Which skill runs each pass: shears' reviewer, or one of yours |
| Tones | Apply a tone to text, or make your own tone |

### Work and Checks

A session moves through Work, Checks and Done. Work ends when you press **Done** or Claude calls `mcp__trellis__done`. Each check then runs as its own turn. A prompt check stays open until Claude marks it done or you press **Next check**, and a slash command check is done when its turn ends. A new prompt after the checks finish reopens the work and resets every check.

Every waiting check can move. Drag it by its number to another spot, onto a piece to send it there, or onto **Then** to run it after the pieces. The up and down buttons do the same from the keyboard. A running or finished check stays put.

### Git

The Code toolkit carries the everyday git steps: **New branch**, **Sync**, **Commit**, **Push**, **Open PR** and **PR status**. Commit, Push and Open PR come onto the queue paused, so nothing leaves the machine until you press **Continue**. Commit writes its message in the repo's own commit style or `VOICE.md` when it has one, else through `/shears:tone brief`. Open PR and PR status use `gh`. None of them is a default check.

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
| `/trellis add <prompt or /command>` | Add a check |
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
    { "id": "gates", "label": "Run the gates", "run": "Run lint, the tests and the build. Report failures only." },
    { "id": "fix", "label": "Fix", "run": "Fix this: {problem}. Find the cause first." },
    { "id": "push", "label": "Push", "run": "Push this branch. Never force-push.", "pause": true }
  ],
  "checks": ["gates"]
}
```

`"pause": true` puts the move on the queue with **Pause before** already on.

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
