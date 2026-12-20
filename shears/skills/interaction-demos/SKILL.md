---
name: interaction-demos
description: >
  An animated Claude session for a docs page: the person types a message, Claude runs tools and
  streams an answer, and chapter buttons replay one part at a time. Use when a page needs to SHOW a
  Claude session as a moving picture instead of a static code block. The steps live in a JSON file,
  and a `<!-- demo: name -->` marker in the Markdown source keeps a plain transcript in sync with
  it. Pairs with branded-user-docs, whose build.py writes the markup. Vanilla JS, no dependencies.
---

# Interaction Demos

One component: a Claude session that plays itself inside a page. Use it where a worked example
lands harder animated than as a code block, like a first run of a command or "here's what you ask,
here's what it does". It reinforces the copy-pasteable example. It never replaces it.

## What's in the Box

Everything is in `assets/`.

- `session.js`: plays every `.cs` block on the page. Load once, before `</body>`.
- `session.css`: the `.cs` styles. Every color is a Prunery theme token, so `prunery-theme.css`
  loads first. A page that already loads the branded-user-docs `docs.css` skips this file, since
  `docs.css` carries the same rules.
- `prunery-theme.css`: the theme tokens, so the example renders on its own.
- `example/`: a worked page. `index.md` is the source, `demos/dry-run.json` holds the steps, and
  `index.html` is the page built from them. Open `index.html` in a browser to watch it play.

## The JSON

One file per demo, in a `demos/` folder next to the Markdown page that uses it:

```json
{
  "title": "Add a dry-run flag",
  "height": 380,
  "chapters": [
    {"label": "Ask", "at": 0, "note": "<b>Say what you want in plain words.</b> No need to name the file."},
    {"label": "Edit", "at": 1, "note": "<b>Claude reads the script before it changes it.</b>"}
  ],
  "seq": [
    {"t": "user", "s": "Add a --dry-run flag to tidy.py"},
    {"t": "tool", "label": "Edited tidy.py", "add": 14, "del": 2, "ms": 1100},
    {"t": "claude", "s": "Added `--dry-run`.\n\nTry it on **~/Downloads** first."},
    {"t": "idle"}
  ]
}
```

- `title`: the window bar text and the figure's accessible label.
- `height`: the thread height in pixels. Set it so the full session fits without the first lines
  scrolling out of view too early.
- `seq`: the steps, played in order.
- `chapters`: optional. Each one is a button above the thread.

## Step Types

| Step | Fields | What It Does |
|---|---|---|
| `user` | `s` | Types `s` into the input, then sends it as a message bubble |
| `tool` | `label`, optional `add`, `del`, `ms` | A tool line such as `Ran pytest`. `add` and `del` show a green and red diff count. `ms` is how long it holds, 700 by default |
| `claude` | `s` | Streams Claude's answer. A blank line (`\n\n`) starts a new paragraph. `**bold**` and `` `code` `` render |
| `idle` | none | Claude's mark pulses and the caret blinks, waiting for the next message. End on it |

Tool labels read like Claude Code's own: `Read tidy.py`, `Edited tidy.py`, `Ran pytest`.

## Chapters

Each chapter is `{label, at, note}`. `at` is the index in `seq` where the chapter starts. Clicking a
chapter fills in every earlier step at once, then plays only that chapter's steps and stops. The
active chapter lights up while the session plays. `note` is optional HTML shown in a strip under
the thread while that chapter is active. Skip `chapters` entirely and the button row hides.

## The Markup

build.py writes this from the JSON. Hand-write it only for a page that isn't built:

```html
<div class="cs" data-wpm="110" data-claude-wpm="420" role="figure" aria-label="Animated Claude session: TITLE">
  <div class="cs-window">
    <div class="cs-bar">WINDOW ICON<span class="cs-title">TITLE</span>TERMINAL ICON</div>
    <div class="cs-steps"></div>
    <div class="cs-thread" style="height:380px"></div>
    <div class="cs-note"></div>
    <div class="cs-cmd">
      <div class="cs-input empty" data-ph="Reply to Claude"><span class="cs-typed"></span><span class="cs-caret" hidden></span></div>
      RETURN ICON
    </div>
  </div>
  <div class="cs-ctl"><button type="button" class="cs-replay">Replay</button></div>
  <script type="application/json" data-cs-steps>{"chapters": [...], "seq": [...]}</script>
</div>
```

The icons are the small inline SVGs in `SVG` at the top of build.py. `data-wpm` sets the typing
speed and `data-claude-wpm` the streaming speed, both in words per minute. Escape `</` as `<\/`
inside the JSON so a string can't close the script tag; build.py does this for you.

The session starts when a quarter of it scrolls into view and plays once. Replay runs it again
from the top. Under reduced motion the fades, blinking, and pulse turn off.

## The Demo Marker

In a page built by branded-user-docs' build.py, a demo is one line in the Markdown:

```markdown
<!-- demo: dry-run -->
```

build.py reads `demos/dry-run.json`, puts the animated session in the HTML, and rewrites the fenced
block right after the marker into a plain transcript of the same steps. User lines start with `> `,
tool lines are indented two spaces, and Claude's answers are plain text with the bold and code
marks stripped. GitHub hides the comment and shows the transcript, so the Markdown and the page say
the same thing and can't drift. Edit the JSON, never the transcript; the next build overwrites it.

build.py also loads `assets/session.js` on any page with a demo, so copy `session.js` into the doc
set's `assets/` folder alongside `docs.css`.

## Writing a Good Demo

- Keep it short: one ask, the few tools that matter, one answer, `idle`. Six to ten steps.
- Use a fictional project and fictional file names unless the page documents a real tool.
- Show the real commands the page teaches, so the transcript is copy-pasteable on its own.
- Chapters mark the beats a reader would want to rewatch, usually two or three.

## Verification

- `node --check session.js` passes
- The JSON parses and every `chapters[].at` is a valid index in `seq`
- The page plays in a browser, each chapter button replays its part, and Replay runs the whole thing
- The Markdown transcript matches the JSON after a build
