# Agents

This file is for bots working in this repo, and for bots looking for patterns to use in their own projects. People should start with the [README](README.md). [ARCHITECTURE.md](ARCHITECTURE.md) covers how it's built.

## What This Project Is

Claude Code mod with a local web app. It starts work, splits it into pieces that run side by side, runs moves and checks around it, and records montages. It's one plugin in the bonsai shop, and its passes and tones come from shears.

## Working in This Repo

### Gates

Run all three before you call anything done:

```bash
npm run lint
npm test
npm run app    # Only when you changed the UI: open the printed URL and use what you changed
```

`npm test` runs the node suites, then `claude plugin test .`. A test that times out once under heavy load and passes on a rerun can be left alone. Any other failure is yours to fix.

### Rules

- **Plain `.mjs`.** TypeScript only where a tool requires it (`tests/*.test.ts`, `types/index.d.ts`). No build step, and no new dependencies.
- **`hooks/` reaches the outside only through `$`.** No Node imports there. Anything Node does lives in `ui/` (`server.mjs`, `encode.mjs`, `mp4.mjs`) and `hub/`.
- **Older sessions talk to a newer hub.** Add to what `hub/server.mjs` takes, and keep what's there working. Bump the version in `plugin.json` when `hub/` changes, or the running hub keeps its old code.
- **State goes through `hooks/state.mjs`.** When you change what an atom holds, bump its shape tag and handle the old value.
- **Pure logic goes in modules with no engine calls** (`line.mjs`, `lanes.mjs`, `folders.mjs`, `words.mjs`, `moods.mjs`, `*-files.mjs`) and gets tested under `node --test`. Engine behavior is tested in `tests/*.test.ts`.
- **The page policy forbids inline scripts and style attributes.** Put data-driven geometry in a `data-` attribute and apply it in `app.js` after the paint.
- **A page is a function from state to HTML.** Escape everything that came from the session with `esc`. Give every control a name in words, and keep controls in fixed places across states.
- **This is shared code.** Every comment, string and doc is properly cased. No em or en dashes. Comments say what the code does and why, never what changed.
- **Planning notes, handoffs and session logs stay out of the repo.**

## Patterns Worth Borrowing

These are the decisions in Trellis that would carry over to other projects. Each one names where to look.

### Keep Data Away from the Model When a Script Can Do the Job

Claude never sees a montage screenshot: Trellis takes the shot itself and Claude gets back a file name. A script finds the names, emails and secrets on a page by reading the page itself. A model only gets what needs judgment, and the smallest one that can do it. Haiku checks an image against its caption. That's fewer tokens, nothing sensitive in the context, and the same answer every time. See `hooks/capture.mjs`.

### Record Evidence When It's Captured, Decide When It's Sent

A screenshot is kept as the page looked. Alongside it, the page reports where sensitive values sit, while the live page is still there to read. Redaction happens later, on demand, from those positions, and the original never changes. Deciding at capture time would hide what QA and support need to see, and deciding later without the positions would mean guessing from pixels. See `findSpots` in `hooks/capture.mjs` and `hooks/scrub.mjs`.

### Bake Redaction Into the Output

A box laid over an image in a PDF leaves the real image in the file underneath. Trellis writes the mosaic into the pixels before anything is built, with one routine (`ui/assets/scrub.js`) shared by the PDF, the GIF and the video encoder. Each block gets random noise too, because a plain mosaic of known text can be matched back to the text.

### Use the Browser That's Already Installed as the Runtime

PDFs come from `--print-to-pdf`. GIFs and redaction come from a page run with `--dump-dom` that writes its answer into the DOM. Video comes from WebCodecs, driven over `--remote-debugging-pipe`. Nothing gets installed, and it works the same on macOS and Windows. See `hooks/pdf.mjs`, `hooks/headless.mjs` and `ui/encode.mjs`.

### Inherit, and Store Only the Difference

A tone file holds only what it changes from the tone it starts from. Updates to the base still reach it. A save drops any field that matches what it would inherit anyway. See `hooks/tone-files.mjs`.

### Controls That Never Change Meaning

A button keeps its name and its job in every state. "PDF" opens the PDF, building it first when needed. It never turns into a different button. An action that can't apply isn't drawn at all, and less common actions go in a menu. See the montage header in `ui/assets/page-montage.js`.

### A Local App with a Token, a Cookie and a Strict Policy

The server binds to 127.0.0.1. The URL's token becomes an HttpOnly cookie before the page loads, and the policy allows only the app's own scripts and styles. See `ui/server.mjs`.

### Long Work as Jobs in the State

A press that takes time starts a job, the state carries its progress, and the page draws it. Only one job runs per item at a time, and a second press can't start duplicate work. See `hooks/jobs.mjs`.
