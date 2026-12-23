# Commands and Files

Every command, the settings a repo can change, and where Trellis keeps what it makes.

<!-- kicker: In the prompt -->
## Commands

| Command | What it does |
|---|---|
| `/trellis` | Opens the app, or in a terminal prints where the line stands |
| `/trellis checks`, `montage`, `toolkits`, `steps`, `tones` | Opens that tab. `checks` is the Work tab |
| `/trellis done` | Finishes the work, or the step that's open |
| `/trellis run` | Starts the line now, or continues after a pause or a failure |
| `/trellis add <prompt or /command>` | Adds a check at the end of the line. `/trellis:commit` and `/trellis:open-pr` go in as moves |
| `/trellis suggested` | Adds the Passes check |
| `/trellis suggest on`, `/trellis suggest off` | Shows or hides due passes in the status line |
| `/trellis skill <name>: <what it does>` | Drafts a new skill |
| `/trellis tag <skill> <toolkit>` | Adds a skill to a toolkit |
| `/trellis attach` | Attaches this branch's montage to its pull request |
| `/trellis:montage [scope]` | Creates a montage, of a flow, ticket or commit range when you name one |
| `/trellis:commit` | Commits the work in your voice |
| `/trellis:open-pr` | Opens a pull request or merge request |
| `/trellis:pr-status` | Says where it stands |

In plain words, `trellis passes` runs every pass that's due, and `trellis passes a11y and security` runs the ones you name.

<!-- kicker: Claude's side -->
## Claude's Tools

| Tool | What Claude uses it for |
|---|---|
| `done` | Marks the work or the open step done. For a check, it carries the verdict: passed, or found with a line on what's wrong |
| `split` | Splits work into pieces when you ask for several things at once |
| `montage` | Adds steps to a montage. Trellis takes the screenshots |
| `tag` | Adds a skill to a toolkit |

`done` and `split` only exist once the app is open in the session.

<!-- kicker: Settings -->
## Configuration

**On in every session**, in the plugin settings under `/config`, opens the app as each session starts. With the setting off, the app waits for `/trellis`.

### Lanes

Every file is in one lane or none, and Trellis goes by its path. The rules it ships with only cover what's true in any repo: a `.tf` file is Infra, a `.sql` file is Data, and anything in `tests/` is a test. A type that could be anything, like a `.js` file outside a telling folder, has no lane.

Your repo can settle the rest in a `.trellis.json` at its root. What it says replaces the usual answer:

```json
{
  "lanes": {
    "backend": ["*.js", "connectors/"],
    "frontend": ["connectors/ui/"],
    "none": ["legacy/"]
  },
  "suggests": { "data": ["security", "durability"] }
}
```

| Write | What it does |
|---|---|
| A path, like `connectors/` or `src/**/*.gen.ts` | Settles every file it matches. When two match, the more specific one wins |
| A bare type, like `*.js` | Says what that type is in your repo. Tests stay tests, and installed packages stay out of it |
| `none` | Gives a file no lane |
| `suggests` | Changes the passes a lane suggests |

The lanes are `define`, `ux`, `frontend`, `backend`, `data`, `infra`, `tests` and `docs`. Globs take `*` and `**`. If something in the file can't be used, Trellis tells you once and uses the rest. An edit counts from the next turn.

<!-- kicker: On your machine -->
## Where Files Live

Everything Trellis keeps is under `~/.claude/trellis/` (`%USERPROFILE%\.claude\trellis\` on Windows), never in your repo. Your own tones are the exception: they live in `~/.claude/tones/`, next to Shears.

| What | Where | How long |
|---|---|---|
| Montage records | `montages/<key>.json` | Until you delete the montage or its branch is gone |
| Montage PDF, GIF and video | `montages/<key>.pdf`, `.gif`, `.mp4` | The newest 10 PDFs, with their GIF and video |
| Screenshots | `scratch/<key>-<session>/` | 3 days, long enough for a scrub to rebuild |
| Who runs each pass | `steps/<name>/` | Kept |
| Your toolkits | `toolkits/<id>.json` | Kept |
| Status line setting | `prefs.json` | Kept |

<!-- kicker: How it's built -->
## Under the Hood

The app is a small Node server that listens on `127.0.0.1` only and stops when the session ends. The page opens with a one-time token that becomes a cookie before anything loads, and it runs only its own scripts and styles. PDFs, GIFs, video and scrubbing all use the Chrome or Edge you already have.

The plugin's [ARCHITECTURE.md](https://github.com/prunery-io/bonsai-shop/blob/main/trellis/ARCHITECTURE.md) covers the rest, and its [AGENTS.md](https://github.com/prunery-io/bonsai-shop/blob/main/trellis/AGENTS.md) collects the patterns worth borrowing for your own projects.
