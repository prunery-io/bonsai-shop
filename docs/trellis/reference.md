# Commands and Files

Every command, the settings a repo can change, and where Trellis keeps what it makes.

<!-- kicker: In the prompt -->
## Commands

| Command | What it does |
|---|---|
| `/trellis` | Opens the app, or in a terminal prints where the line stands |
| `/trellis on` | Turns Trellis on without opening a tab |
| `/trellis checks`, `montage`, `toolkits`, `steps`, `tones` | Opens that tab. `checks` is the Work tab |
| `/trellis done` | Finishes the work, or the step that's open |
| `/trellis run` | Starts the line now, runs what you picked, or continues after a pause or a failure |
| `/trellis fix`, `/trellis anyway` | When a check needs you, fixes it and checks again, or moves on |
| `/trellis add <prompt or /command>` | Adds a check at the end of the line. `/trellis:commit` and `/trellis:open-pr` go in as moves |
| `/trellis suggested` | Adds the Pick reviews check |
| `/trellis pipeline` | Adds the Pipeline check |
| `/trellis suggest on`, `/trellis suggest off` | Shows or hides due passes in the status line |
| `/trellis skill <name>: <what it does>` | Drafts a new skill |
| `/trellis tag <skill> <toolkit>` | Adds a skill to a toolkit, and makes the toolkit if there isn't one |
| `/trellis attach` | Attaches this branch's montage to its pull request |
| `/trellis:montage [scope]` | Creates a montage, of a flow, ticket or commit range when you name one |
| `/trellis:commit` | Commits the work in your voice |
| `/trellis:open-pr` | Opens a pull request or merge request |
| `/trellis:pr-status` | Says where it stands |
| `/trellis:handoff` | Leaves the work ready for another session to pick up |
| `/pergola`, `/pergola off` | Makes this session [the pergola](pergola.md), or lets its lanes go |

In plain words, `trellis passes` runs every pass that's due, and `trellis passes a11y and security` runs the ones you name.

<!-- kicker: Claude's side -->
## Claude's Tools

| Tool | What Claude uses it for |
|---|---|
| `done` | Marks the work or the open step done. For a check, it carries the verdict: passed, or found with a line on what's wrong |
| `split` | Splits work into pieces when you ask for several things at once |
| `montage` | Adds steps to a montage. Trellis takes the screenshots |
| `tag` | Adds a skill to a toolkit |
| `handoff` | Saves a handoff |
| `tend` | Leads the lanes. Only on the pergola |
| `tell` | Tells the pergola or another lane something. Only on a lane |

`done` and `split` only exist once the app is open in the session.

<!-- kicker: Settings -->
## Configuration

**On in every session**, in the plugin settings under `/config`, turns Trellis on as each session starts, so its bar and tools are there without `/trellis`. With the setting off, it waits for `/trellis`.

**Follow each lane's win**, under `/config`, is on until you turn it off. It has Haiku read whether the win moved, with one small call for each message you send a lane.

**Sum up what lanes are doing**, in the same place, has Haiku write each job's row on the pergola. It makes at most one small call a minute for each job. It's off by default, and then the rows cost nothing.

### How a Repo Works

Install Trellis once and it works in every repo you open, with nothing added to any of them. A repo that works differently says so in a `.trellis.json` at its root, and only what's different:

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
| `line` | The steps lined up when Trellis turns on. Each is a toolkit step's id, `toolkit:id` when two share one, or a slash command. A slash command, or a step from a toolkit in the repo, waits for you before it runs. The first 12 count | Nothing is lined up |
| `proof` | `pipeline` waits for the pipeline after the last step that pushes | `local` |
| `merge` | What a merge costs here, told to the pergola and to the lanes in this repo | Nothing is said |
| `pergola` | Anything else they should know | Nothing is said |

The **Pipeline** check asks GitHub through `gh`, or GitLab through `glab`, until the commit's checks finish. Waiting costs no tokens. When one fails, the line stops there with its name and link, and Claude reads the log and fixes it without pushing. Once the fix is pushed, press **Retry** to look again.

### Lanes

Every file is in one lane or none, and Trellis goes by its path. The rules it ships with only cover what's true in any repo: a `.tf` file is Infra, a `.sql` file is Data, and anything in `tests/` is a test. A type that could be anything, like a `.js` file outside a telling folder, has no lane.

Your repo can settle the rest in a `.trellis.json` at its root, replacing the usual answer:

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

| Write | What it does |
|---|---|
| A path, like `server/` or `src/**/*.gen.ts` | Settles every file it matches. When two match, the more specific one wins |
| A bare type, like `*.js` | Says what that type is in your repo. Tests stay tests, and installed packages stay out of it |
| `none` | Gives a file no lane |
| `suggests` | Changes the steps a lane suggests, by their ids in a toolkit |

The lanes are `define`, `ux`, `frontend`, `backend`, `data`, `infra`, `tests` and `docs`. Globs take `*` and `**`. If something in the file can't be used, a misspelled setting included, Trellis tells you once and uses the rest. An edit counts from the next turn.

<!-- kicker: On your machine -->
## Where Files Live

Everything Trellis keeps is under `~/.claude/trellis/` (`%USERPROFILE%\.claude\trellis\` on Windows), never in your repo. There are two exceptions: your own tones live in `~/.claude/tones/`, where Shears reads them, and a toolkit you copy to a repo lives there.

| What | Where | How long |
|---|---|---|
| Montage records | `montages/<key>.json` | Until you delete the montage or its branch is gone |
| Montage PDF, GIF and video | `montages/<key>.pdf`, `.gif`, `.mp4` | The newest 10 PDFs, with their GIF and video |
| Screenshots | `scratch/<key>-<session>/` | 3 days, long enough for a scrub to rebuild |
| Who runs each pass | `steps/<name>/` | Kept |
| Your toolkits | `toolkits/<id>.json` | Kept |
| How each skill is sorted | `skill-index.json` | Until the skill's description changes |
| Handoffs | `handoffs/` | 60 days |
| Each session's line | `lines/<session>.json` | 30 days after it last changed |
| Status line setting | `prefs.json` | Kept |

<!-- kicker: How it's built -->
## Under the Hood

The app is a small Node server that listens on `127.0.0.1` only and stops when the session ends. The page opens with the session's token, which becomes a cookie before anything loads, and it runs only its own scripts and styles. PDFs, GIFs, video and scrubbing all use the Chrome or Edge you already have.

The plugin's [ARCHITECTURE.md](https://github.com/prunery-io/bonsai-shop/blob/main/trellis/ARCHITECTURE.md) covers the rest, and its [AGENTS.md](https://github.com/prunery-io/bonsai-shop/blob/main/trellis/AGENTS.md) collects the patterns worth borrowing for your own projects.
