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
| Open PR, PR status and attaching a montage | `gh` or `glab`, signed in. Attaching on GitHub takes `gh` 2.99 or later |

## Open the App

`/trellis` opens the app for the session, in the side panel's browser on Claude Desktop. Until then there's no bar and no `done` or `split` tool. **On in every session** in the plugin settings (`/config`) turns Trellis on at session start. In a terminal `/trellis` answers in text, and one line shows above the prompt when the line waits on you, with what for and what to type.

## Try It

1. Run `/trellis`. The Work tab opens.
2. Press **Add defaults** above the **Queue**. The passes, a code review and a montage land in it.
3. Press **Add** under the queue, or hover the gap between two rows and press **+**, to add something right there. Add **Commit** at the end and the checks above it become its checks.
4. In **Work**, describe a change and press **Start**. When Claude finishes it marks the work done, or press **Done** yourself, and the line runs one step at a time.
5. Press **Create montage** on the bar. Claude walks the change in the browser and each screenshot lands on the Montage tab.

## The Tabs

| Tab | What it's for |
|---|---|
| Pergola | A quiet view of every lane on one page. Only in the session that ran `/pergola` |
| Work | Where the work stands, the Work box, and the line of moves and checks |
| Montage | Step through a montage, flag steps, scrub, and build the PDF, GIF or video |
| Toolkits | Toolkits of moves, and every skill in the session sorted by kind and lane |
| Steps | Which skill runs each pass: shears' reviewer, or one of yours |
| Tones | Apply a tone to text, or make your own tone |

### Moves and Checks

The line is moves and checks in the order they run. A check ends with a verdict: a pass, the gates, a review, a montage. It may fix what it finds on the way. A move just does its thing: the work itself, a fix, a commit, a push. Moves draw square with their icon and checks draw round with their number.

The checks between a move and the move before it are that move's checks, tied into it by a stem. A check ends with a verdict through `mcp__trellis__done`: passed, or found something it couldn't fix. When it couldn't, the line stops there and nothing after it runs until you choose. **Fix and recheck** puts a Fix in after the finding, its blank filled with what was found, then the check again. **Move on anyway** goes on and keeps the finding on its check. A slash command check that ends clean has passed.

A session moves through Work, Checks and Done. Work ends when you press **Done** or Claude calls `mcp__trellis__done`. When it's Claude, the line waits for your yes. Then it runs one step at a time, each as its own turn. A prompt step is done when Claude marks it done or its turn ends. When that turn ends on a question, the step waits for you to answer or press **Next step**. A new prompt after the line finishes reopens the work and resets every step, except the moves that ran before the work.

### Pausing Near a Plan Limit

With [Quota](../quota) installed too, Trellis pauses before a step that would run past your plan's usage limit. Quota is a separate plugin in the shop: `/plugin install quota@bonsai-shop`. There's nothing to turn on, and without it the line never checks a limit.

The line stops when the next step usually takes more of the 5-hour limit than you have left, or when the 5-hour or weekly limit is down to its last 2%. The card says how much is left, what the step usually takes and when the limit resets. **Continue** goes ahead, and that limit doesn't stop the line again until it resets. Pieces draw on the limit together, and a piece's next check has to fit with every running piece counted. A piece that stops there reads **Near your limit**.

### Why It Works This Way

Trellis is for managing work you're part of. It has no autopilot, and it holds four lanes because that's about what one person can really look after. [The thinking behind it](../docs/trellis/why.md) covers the win, why you tend a lane and why it stays so quiet.

### What It Costs

Trellis keeps about 1,600 tokens in a conversation with everything on, and all of it came to about 1.5% of what real sessions used in a 200k context. Installed and not open, it adds nothing we could measure. Haiku is the only model it calls by itself, and watching lanes is free. The checks you line up run on your own model and cost what they'd cost typed by hand. [The numbers](../docs/trellis/tokens.md) say how that was measured.

### The Pergola

Start something in a terminal, then bring it into the pergola when you'd rather watch than scroll. The session carries on where it is, and you get the short version: what it's after, where it stands and what mattered while you were away.

Run `/pergola` in a session to make it the pergola. After that, running `/trellis` in another session puts it under the pergola as a lane, on any project. It holds four. The **Pergola** tab also lists the other sessions you have open, and you can add one from there.

Each lane's line is there with its own buttons. Press **+** between two steps to add a check there, press a step to change it, drag a waiting step to another spot, or press **Fix and recheck** when something was found. The lane does the work, and you never leave the pergola. **Open** takes you to that session.

On Claude Desktop the lanes file themselves under a **Pergola** section on the left, with the pergola on top. Taking a lane off puts it back where it was.

There's one pergola at a time. Running `/pergola` somewhere else moves the lanes there, and `/pergola off` lets them go. A session waiting for your approval says so, and you answer it in that session.

Other sessions show up within about 20 seconds. A session in a terminal can be a lane, but the pergola needs Desktop.

#### Tending a Lane

The pergola's Claude leads the lanes, and you can too. Ask it in your own words, or press **Tend** on a lane. When a lane has a question, the button reads **Answer**.

| Kind | What the lane gets |
|---|---|
| Answer | What it asked for |
| Encourage | Something true it can use when it doubts itself, or did well |
| Ask | "Do you know what went wrong?" |
| Bonk | A light nudge for a silly slip |
| Strike | The rule it knew and broke. The third one hands the job to a fresh lane |
| Side quest | A job near what it already knows. It sends a Sonnet and keeps going |
| Hand off | It writes the work up and stops |

Lanes speak up when they're blocked, done, changing the plan or touching another lane's work. Each card shows the lane's win, whether the work is on it, and where the lane stands. **More** opens its last updates, marked as checkpoints, snags, what went well and work steps, and the marks filter the list. Your notes are in there too, each with whether it was read and what the lane said back. Double-click a lane's name, or press F2 on it, to rename it. Only the pergola's Claude sees the strikes. They clear when the job is done, and it can take back one that was wrong.

#### Handing Off

`/trellis:handoff` works in any session, with or without a pergola. Claude writes down the problem, where it stands and the next move, and Trellis adds the branch, the changed files and the line. Handoffs are saved in `~/.claude/trellis/handoffs`.

**Start fresh** on a lane that handed off or closed starts a new session in the same folder, with the same permission mode, and gives it the lane's place. It runs in the background with nobody there. Its card has the command that opens it in a terminal. After a third strike it starts by itself, once per job. The folder has to be one you've trusted in Claude Code.

### The Slim View

In a panel up to 560 pixels wide, the Work tab is the whole line at a glance, and each lane on the Pergola tab is that same list: one row per step, with what each check said and the next press on the step it's about. Press a name to open that row's full controls. A wider panel gets the full view.

### Adding Where It Runs

A due step shows up in the line by itself, dashed, at the spot it would run and with its reason: a pass the changed files call for, housekeeping after an edit, or a check the move below it usually wants. Press it to add it, or **x** for not now, which holds until there's new work or a new reason. Two show at most, never one that's already waiting, and none before the work starts or after the line is done.

For anything else, press **Add** at the end of the line or of a piece, hover the timeline between two waiting rows and press **+**, or press **A** on any control of a waiting row to add just above it. **Add here** marks the spot, and a sheet opens at the foot of the panel without moving the line. The sheet opens on **Passes**, a card for each of the five and one for the montage. What that spot calls for comes first, lit and with the reason, and the rest say what they cover. Each toolkit has a tab beside it, checks on one side and moves on the other. Its filter searches every toolkit by name. Nothing is grayed out for having run; it says **Ran above**, or **Already above** while it waits. **Write your own**, in the sheet's footer, takes a prompt or a /command. While the sheet is open, every other spot shows its **+**, and pressing one moves the sheet there. The arrows walk the picks, Enter adds one, and **x**, Escape or a click off the sheet cancels and puts focus back where it was.

Words you wrote, a prompt of your own or what you filled into a blank, show in blue in the step's prompt line. Press them while the step is waiting to change them; a toolkit's prompt stays as the toolkit wrote it.

Every waiting step can move. Drag it by its marker to another spot, onto a piece to send it there, or onto **Then** to run it after the pieces. The up and down buttons do the same from the keyboard. A running or finished step stays put.

### Git

The Code toolkit carries the everyday git steps: **New branch**, **New worktree**, **Sync**, **Commit**, **Push**, **Open PR** and **PR status**. New branch, New worktree and Sync run ahead of the work: start the work from the Work box and they go first. New worktree makes a second checkout beside the repo on a new branch and does the work there. Commit, Push and Open PR come onto the line paused, and nothing leaves the machine until you press **Continue**. **Commit**, **Open PR** and **PR status** also work outside the line, as `/trellis:commit`, `/trellis:open-pr` and `/trellis:pr-status`. Commit and Open PR write in the first voice that has something to say: the repo's own rules, then yours from your `CLAUDE.md` and the voice file it points to, then the habit of recent commits, then `/shears:tone brief`. Open PR and PR status use `gh` on GitHub and `glab` on GitLab, self-hosted too, and give you the link anywhere else. A commit or pull request that doesn't go through stops the line there, and one that ends on a question, or a commit step that made no commit, waits for you. None of them is a default check.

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

Each lane suggests the passes that suit it: accessibility for UX and frontend, security for frontend too, and security and durability for backend, data and infra. A goal that's written down, such as a ticket, a plan or a handoff, adds acceptance. The **Pick reviews** check stands in the queue until the work is done, then lists the ones the changed files call for. You pick, they go in as one round, and housekeeping always follows. `trellis passes` in a prompt runs every pass due, and `trellis passes a11y and security` runs the ones it names.

On the Steps tab, give a pass to a skill of your own, for all work or for one lane. An API reviewer of yours can take Security for Backend while shears keeps the rest. Trellis only records the name and never writes into your skills.

### Tones

The Tones tab lists shears' tones and yours. Paste text, pick a tone and press **Apply tone**, or **Add as a check** to run it on the prose the work touched. Your own tones live in `~/.claude/tones/`, where `/shears:tone` reads them too, and keep only what they change from the tone they start from.

### Montages

A montage is a step-by-step walkthrough that proves a change did its job. Claude drives the browser and Trellis takes each screenshot itself. The images never cost Claude tokens. Haiku checks each image against its caption, and commits, tickets and notes join as steps of their own.

- **How it moves.** The montage check's toggle picks a GIF slideshow (the default), a captioned video, or pictures only. Every montage keeps a PDF.
- **Scrub.** Each screenshot records where names, emails, phone numbers, logins and secrets sat. **Scrub** rebuilds the outputs with those spots turned to mosaic in the pixels, and leaves the image check's note and each address past its path out of the PDF. Captions and the QA checklist print as written. **Edit scrub boxes** adds, moves or removes boxes by hand.
- **Attach.** Posts the montage to its branch's pull request as one comment, and attaching again replaces your own earlier one. GitLab gets the PDF and the video or GIF. GitHub gets only the video or GIF, since it takes no PDFs. When the repo is public, or its host won't say, the first press stops and warns you that anyone may be able to see the screenshots. Anywhere else the PDF shows in its folder for you to add.
- **QA checklist.** The QA checklist move writes one a tester can run without reading the code, and it goes in the PDF.

## Commands

| Command | What it does |
|---|---|
| `/trellis` | Open the app, or print where the line stands in a terminal |
| `/trellis checks`, `montage`, `toolkits`, `steps`, `tones` | Open that tab |
| `/trellis done` | Finish the work, or the open step |
| `/trellis run` | Start the line now, run what you picked, or continue after a pause or a failure |
| `/trellis fix`, `/trellis anyway` | When a check needs you: fix it and check again, or move on |
| `/trellis add <prompt or /command>` | Add a check at the end of the line |
| `/trellis suggested` | Add Pick reviews |
| `/trellis pipeline` | Add the Pipeline check |
| `/trellis suggest on`, `/trellis suggest off` | Status line suggestions on or off |
| `/trellis skill <name>: <what it does>` | Draft a new skill |
| `/trellis tag <skill> <toolkit>` | Add a skill to a toolkit, making it if there isn't one |
| `/trellis attach` | Attach this branch's montage to its pull request |
| `/trellis:montage [scope]` | Create a montage |
| `/trellis:commit`, `/trellis:open-pr`, `/trellis:pr-status` | Commit in your voice, open the pull request, see where it stands |
| `/trellis:handoff` | Leave the work ready for another session to pick up |

## Configuration

### Lanes

A file is in one lane or none, by its path. The generic rules in `lanes/lanes.json` hold only what's true in any repo: `.tf` is Infra, `.sql` is Data, a file in `tests/` is a test. A type that could be anything, such as a `.js` outside a telling folder, has no lane.

A repo settles its own files in a `.trellis.json` at its root, and what it says replaces the generic answer:

```json
{
  "lanes": {
    "backend": ["*.js", "server/"],
    "frontend": ["server/admin/"],
    "none": ["legacy/"]
  },
  "suggests": { "data": ["security", "durability"] }
}
```

- **A path**, such as `server/`, `apps/api/` or `src/**/*.gen.ts`, is the last word on everything it matches. The most specific one wins.
- **A bare type**, such as `*.js`, says what that type is in this repo. A test is still a test, and installed packages still have no lane.
- **`none`** gives a file no lane.
- **`suggests`** changes what a lane suggests, by step ids.

Globs take `*` and `**`. A mistake in the file is said once, and the rest of it still counts.

### How a Repo Works

Trellis works on install, and adds nothing to a repo. A repo that works differently says so in the same `.trellis.json`, and only what's different:

```json
{
  "merge": "Safe any time. Releasing is its own step.",
  "line": ["suggested", "commit", "push"],
  "proof": "pipeline",
  "pergola": "The server goes out before its apps."
}
```

| Setting | What it does | Without it |
|---|---|---|
| `line` | The steps lined up when Trellis turns on. Each is a toolkit step's id, `toolkit:id` when two share one, or a slash command. A slash command, or a step from a toolkit in the repo, waits for you before it runs | Nothing is lined up |
| `proof` | `pipeline` waits for the pipeline after the last step that pushes | `local` |
| `merge` | What a merge costs here, told to the pergola and to the lanes in this repo | Nothing is said |
| `pergola` | Anything else they should know | Nothing is said |

The **Pipeline** check asks GitHub through `gh`, or GitLab through `glab`, until the commit's checks finish. Waiting costs no tokens. When one fails, the line stops there with its name and link, and Claude reads the log and fixes it without pushing. Once the fix is pushed, press **Retry** to look again.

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
    { "id": "commit", "label": "Commit", "kind": "move", "group": "Git", "pause": true, "wants": ["gates"], "run": "/trellis:commit" }
  ],
  "checks": ["gates"]
}
```

A move is a check unless it says `"kind": "move"`. `"at": "before"` runs it ahead of the work, `"wants"` names the checks offered in front of it, `"group"` is the heading it shows under, `"icon"` is an icon's name or one emoji, and `"pause": true` puts it on the line with **Pause before** already on.

## Where Files Live

Everything Trellis keeps is under `~/.claude/trellis/` (`%USERPROFILE%\.claude\trellis\` on Windows), never in your repo. Personal tones are the exception, in `~/.claude/tones/` beside shears.

| What | Where | How long |
|---|---|---|
| Montage records | `montages/<key>.json` | Until you delete the montage or its branch is gone |
| Montage PDF, GIF and video | `montages/<key>.pdf`, `.gif`, `.mp4` | The newest 10 PDFs, and the GIF and video with them |
| Screenshots | `scratch/<key>-<session>/` | 3 days, in case a scrub needs to rebuild |
| Handoffs | `handoffs/` | 60 days |
| Each session's line | `lines/<session>.json` | 30 days after it last changed |
| Who runs each pass | `steps/<name>/` | Kept |
| Your toolkits | `toolkits/<id>.json` | Kept |
| How each skill is sorted | `skill-index.json` | Until the skill's description changes |
| Status line setting | `prefs.json` | Kept |

## Development

```bash
npm run lint   # Validate the plugin and syntax-check the servers, the encoder and the demo
npm test       # The node suites, then claude plugin test
npm run app    # The app on a sample session, no Claude needed
```

How it's built is in [ARCHITECTURE.md](ARCHITECTURE.md), and the rules for bots working here are in [AGENTS.md](AGENTS.md).

## License

Copy it, change it and use it anywhere. You can't sell Trellis, or sell something that's mostly Trellis. The full terms are in [`LICENSE`](LICENSE): MIT with the Commons Clause.
