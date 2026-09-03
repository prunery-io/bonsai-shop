---
name: interaction-demos
description: >
  Three animated demo components for putting a live interaction on a page: a fake Claude terminal
  (a user "types" a command and Claude "replies" streamed), a fake Teams/Slack chat (a DM, a
  channel thread, or the Claude Code desktop skin, with confidence chips, the feedback row, and a
  "where's this from?" source card), and a review-queue card played on strings (a cursor sets a
  scope axis, adds one, merges a sibling, opens the glossary, and hits Keep). Use when a page needs
  to SHOW a Claude session, a chat exchange, or a review flow as a moving picture instead of a
  static code block. Vanilla JS, no deps, no build step, and it ships its own stylesheet, so it
  drops into an Astro page, a lesson, or a standalone HTML file.
---

# Interaction demos

Three vanilla-JS components for showing an interaction as a moving picture: a fake Claude terminal
session, a fake chat exchange, and a review-queue card someone works on strings. All three are a
"show, don't tell" device. Use one where a worked example lands harder animated than as a code
block: a first run of a command, a support walkthrough, "here's what you'd type", "here's what it
says back", "here's how you clear a card". They are reinforcement, not a replacement for the
copy-paste sample the page still needs.

## What's in the box

Everything in `assets/`, self-contained. `demos.css` carries the `.ft` (terminal) and `.fc` (chat)
styles, `board.css` carries `.fb` under `@scope`. Both hold their own frozen dark cut of the
prunery palette, so a demo looks right with no token sheet behind it and the chrome stays dark
even when the page around it goes cream. `--fig` (Figtree) is the only face they name, with a
system fallback.

- `terminal.js` + `demos.css`: the animated terminal.
- `chat.js` + `demos.css`: the chat component (DM, channel thread, and the Claude Code desktop
  skin).
- `chat-demo.html`: a worked page using the chat component. Copy from it rather than hand-writing
  the markup.
- `board.js` + `board.css`: the review-queue card and its stylesheet.
- `board-demo.html`: a worked page for the board component. Copy the card markup from it rather
  than hand-writing it.

The chat demo points at `avatar.png` for the assistant's mark, the prunery leaf. That's per
project; point the `fc-ava` img src (DM) and `data-fc-avatar` (channel) at whatever mark the page
uses, or drop them and the monogram fallback takes over.

If the page has a plain-markdown twin, that twin can't animate. Put the same interaction in it as
a `bash`/`text` code block so the pair still says the same thing.

## In pruniversity

The prunery monorepo already carries this kit: `apps/pruniversity/public/demos/{terminal,chat}.js`
and `src/styles/demos.css`, loaded per lesson by `hasDemos()` in `lib/markdown.mjs`. Lesson authors
don't hand-write the markup at all, they write a ```` ```claude-code ```` or ```` ```claude-desktop ````
fence and the renderer emits it. Fixes belong here first, then get copied down.

`apps/site` has an older parallel implementation on `.fct` / `.fchat` with the same step vocabulary,
written Astro-native in TypeScript. Different lineage, same idea. Don't try to reconcile them.

## Terminal demo

An animated Claude session inside a doc: a user types a command and Claude replies streamed, with
a spinner that counts seconds.

Load the script once per page (next to `demos.css`), before `</body>`:

```html
<script src="terminal.js" defer></script>
```

Then drop one block per demo. Everything is `ft-` prefixed so it never collides with `.cmd`,
`.pill`, or `.step`:

```html
<div class="ft" data-ft data-ft-wpm="95" data-ft-claude-wpm="240">
  <div class="ft-term">
    <div class="ft-bar">
      <span class="ft-dot ft-d1"></span><span class="ft-dot ft-d2"></span><span class="ft-dot ft-d3"></span>
      <span class="ft-t"><b>pruniversity</b> &middot; assigning a journey</span>
    </div>
    <div class="ft-steps" data-ft-steps></div>   <!-- walkthrough pills; drop this line to skip it -->
    <div class="ft-body" data-ft-screen></div>
    <div class="ft-note" data-ft-note></div>     <!-- per-step content strip, inside the window; drop to skip -->
  </div>
  <div class="ft-ctl">
    <button class="ft-replay" data-ft-replay>&#8635; replay</button>
    <span class="ft-cap">plays on scroll &middot; or click a step</span>
  </div>
  <script type="application/json" data-ft-scenarios>
  [{"label":"teach a fact",
    "chapters":[
      {"label":"you ask","at":0,"note":"<b>Plain English, no flags to remember.</b> The journey name and the person."},
      {"label":"it checks","at":2,"note":"<b>It resolves the journey</b> and the person before it writes anything."},
      {"label":"it assigns","at":3,"note":"<b>Enrollment lands in the progress file</b>, and the stops are named, not copied."}
    ],
    "seq":[
    {"t":"type","s":"assign the day-one journey to weston"},
    {"t":"enter"},
    {"t":"spin","label":"resolving the journey","ms":2400},
    {"t":"stream","mk":"⏺","s":"done. day-one is four stops:"},
    {"t":"block","h":"  <span class='ft-path'>journeys / day-one</span>  <span class='ft-amb'>4 stops</span>"},
    {"t":"stream","mk":"⏺","cls":"ok","s":"weston is enrolled."},
    {"t":"idle"}
  ]}]
  </script>
</div>
```

Notes:

- **Step types** live at the top of `terminal.js`: `type` (user, typed), `enter`, `spin`
  (label + `ms`, shows a counting timer), `stream` (Claude reply, optional `mk` marker and `cls`
  of `ok`/`amb`/`dim`), `block` (a tool-output line that fades in), `gap`, `idle`.
- **`choice`** — a select-one menu: `{"t":"choice","q":"...","options":["a","b","c"],"pick":1}`.
  A `❯` cursor walks the numbered options and lands on `pick`, then the menu settles into a
  persisted "answered" state — the picked row goes `●` green with a faint tint, the rest `○` dim,
  and an "answered · captured your choice" receipt line drops under it. Use it for an
  option-select decision point (a plan-approval / route / confirm prompt) where you want it to
  stay clear the user made the call, not collapse away.
- **`work`** — a long heads-down window: `{"t":"work","label":"...","mins":8,"ms":2600,"done":"..."}`.
  A spinner with a minute counter that ramps toward `mins` over `ms`, so a few seconds on screen
  reads as ~N minutes of work. Unlike `spin`, it doesn't vanish — it settles into a dim `⏺ done`
  line (`done` overrides the label), so several `work` steps stack and you feel the churn.
- **`celebrate`** — a completion flourish: `{"t":"celebrate","title":"...","tier":"💎 ...","line":"🏆 ...","ms":2200}`.
  Two rows of sparkles flicker like fireworks around a centered banner (title, quality tier,
  achievement line), then settle. Keep it generic; the strings are yours to set.
- **Walkthrough (optional).** Add a `chapters` array of `{label, at, note}` and the two mounts,
  both inside `.ft-term`: `data-ft-steps` above the body, `data-ft-note` below it. Each chapter is
  a step-pill in the window's top strip; `at` is the seq index it starts at. A reader clicks a pill
  and it prefills the earlier lines, animates just that segment, and stops. `note` (may be html,
  takes an `<img>`) shows in a strip at the bottom of the window. A chapter can also carry `more`
  (a url) and optional `moreLabel` to add a "learn more →" link; use `"#"` as a placeholder that
  goes nowhere for now. Drop both mounts and the `chapters` array for a plain autoplay demo.
- **`block` html uses `ft-` classes** for tint: `ft-path` and `ft-mk` (motion cyan), `ft-amb`
  (amber), `ft-ok` (green), `ft-dim` (slate). A bare span is plain ink.
- **Two or more scenarios** in the array auto-render a pill switcher above the window; one
  scenario shows none. Give each a plain `label`.
- **Speeds are real words-per-minute.** `data-ft-wpm` is the user typing (~90 reads well in a
  doc), `data-ft-claude-wpm` is the reply streaming (faster, ~240). Both optional.

## Chat demo

The same buildout as the terminal, but a chat pane: ask the assistant something and watch the
answer come back with a confidence read, the 👍 👎 👊 Bonk feedback row, and the "where's this
from?" source card. Two layouts: a DM (default) and a channel thread.

Load the script once per page (next to `demos.css`), before `</body>`:

```html
<script src="chat.js" defer></script>
```

The bundled `chat-demo.html` is the worked reference: it has both layouts and every step
type wired up. Copy the block you want from there. The DM shape:

```html
<div class="fc" data-fc data-fc-wpm="150" data-fc-claude-wpm="460">
  <div class="fc-pills" role="group" aria-label="pick a flow"> …one button per scenario… </div>
  <div class="fc-app">
    <div class="fc-head">
      <img class="fc-ava" src="avatar.png" alt="">
      <span class="fc-title">the assistant</span>
      <span class="fc-tabs"><b>Chat</b></span>
    </div>
    <div class="fc-steps" data-fc-steps></div>          <!-- optional walkthrough pills -->
    <div class="fc-thread" data-fc-screen></div>
    <div class="fc-note" data-fc-note></div>            <!-- optional walkthrough note -->
    <div class="fc-compose">
      <div class="fc-input fc-empty" data-fc-input data-ph="Type a message">
        <span data-fc-input-tx></span><span class="fc-caret" data-fc-caret></span>
      </div>
      <div class="fc-send" data-fc-send aria-hidden="true">&#10148;</div>
    </div>
  </div>
  <div class="fc-ctl"><button class="fc-replay" data-fc-replay>&#8635; replay</button></div>
  <script type="application/json" data-fc-scenarios>[ …scenarios… ]</script>
</div>
```

A scenario is `{ "label": "...", "seq": [ step, … ], "chapters": [ {label, at}, … ] }`. The step
types are documented at the top of `chat.js`; the ones you'll reach for:

- **`{"t":"user","s":"…","at":"6/30 11:40 AM"}`** — the user types it into the box, then sends.
- **`{"t":"typing","ms":1800}`** — the assistant's "…" typing bubble for `ms`.
- **`{"t":"reply","s":"…","conf":"confident","at":"…"}`** — an assistant bubble, streamed, with a
  confidence chip and the action row. `s` supports `**bold**` and `\n\n` paragraphs. `conf` is
  `confident` / `hedge` / `guess`, or omit for none. An optional `tr` (a translation) adds a 🌐
  button that reveals it inline; `trLabel` names the language.
- **`{"t":"source","items":[…]}`** — the "where's this from?" card. An item is a taught fact
  (`{"taught":"alex","s":"…"}`), a doc (`{"src":"the docs","url":"…","s":"…","internal":"Internal doc","public":"Public doc"}`),
  or a plain note (`{"s":"…"}`) for core knowledge. Optional `lead` sets the card's intro line.
- **`{"t":"act","btn":"bonk","correction":"…"}`** — someone clicks an action on the last assistant
  message. `btn` is `up` / `down` / `bonk` / `more` / `globe`. `bonk` + `correction` opens the
  correction form and sends it. `data-fc-correct-q` on the root rewords the form's ask. `more` opens the ⋯ menu and takes a
  `pick` of `source` or `challenge`. `globe` reveals that message's `tr` (with `trLabel`). An
  optional `note` drops a small system line instead.
- **`{"t":"idle"}`** — leave the compose caret blinking at the end.

### Report handoff (the `/report` roll-up)

For a summary-report flow: the assistant posts a compact report card, its "Full write-up" button reveals
the deep-link handoff, and a Claude session builds the artifact.

- **`{"t":"report","title":"…","lead":"…","stats":[{"v":"6","l":"incidents"}],"days":"…X..X…","incidents":[{"date":"06-09","sev":"High","incident":"…","status":"…"}],"more":3,"shoutouts":[{"who":"…","what":"…"}],"writeup":"Full write-up","at":"…"}`**
  — a compact stand-in for the Teams report card: title, lead, stat tiles, a month-at-a-glance dot
  map (`days` is one glyph per day: `.` quiet, `X` incident, `m` maintenance, `?` ambiguous), a
  trimmed incident table with a `+N more` note, and shout-outs. `sev` colors the row dot
  (`major`/`high`/`medium`/`low`).
- **`{"t":"writeup","lead":"…","desktop":"Open in Claude Desktop","cli":"Open in Terminal (CLI)","note":"Already in a Claude session? Paste this prompt:","copyPrompt":"…"}`**
  — reveals the deep-link handoff under the last report card (two buttons and the raw prompt to
  paste into a session). Mirrors the card's `Action.ShowCard`.
- **`{"t":"claude","s":"…","from":"Claude","at":"…"}`** — a plain Claude turn, for the Desktop
  handoff. Streams the same way, with no confidence chip and no feedback row (those belong to the chat
  assistant).
  Set the header to Claude with a `<span class="fc-ava fc-ava-claude">✳</span>` avatar (renders as an
  orange asterisk) and a `Code` tab.
- **`{"t":"artifact","title":"…","url":"claude.ai/…","kind":"Claude artifact"}`** — a published-artifact link chip.

### Claude Code desktop skin (`data-fc-skin="cc"`)

Set `data-fc-skin="cc"` on the root to render the thread like the real Claude Code desktop app
instead of a messaging pane: a title bar, right-aligned user bubbles, flowing assistant prose (no
avatar, name, or timestamp), muted tool-step chevron lines, an artifact card, and a command bar. It
re-tints to the doc's own dark-ink `demos.css` surfaces so it belongs on the page, and every icon
is inline SVG (`currentColor`) so it always renders. Use it for a "here's the handoff, in Claude"
flow; keep the DM and channel layouts for an assistant in Teams.

The chrome is markup you author — the engine only drives the thread (`data-fc-screen`) and the
compose input. Copy the block from `chat-demo.html`; the shape is:

```html
<div class="fc" data-fc data-fc-skin="cc" data-fc-claude-wpm="540">
  <div class="fc-app">
    <div class="cc-titlebar">
      <span class="cc-ic"><!-- window svg --></span>
      <span class="cc-tb-title">Build the June 2026 incident report</span>
      <span class="cc-tb-r"><!-- terminal / expand / kebab svgs --></span>
    </div>
    <div class="fc-steps" data-fc-steps></div>          <!-- chapters strip; styled to blend into the bar -->
    <div class="fc-thread" data-fc-screen style="height:440px"></div>
    <div class="fc-note" data-fc-note></div>
    <div class="cc-cmd">
      <div class="cc-cmd-in">
        <div class="fc-input fc-empty" data-fc-input data-ph="Type / for commands">
          <span data-fc-input-tx></span><span class="fc-caret" data-fc-caret></span>
        </div>
        <span class="cc-cmd-ret"><!-- return svg --></span>
      </div>
      <div class="cc-cmdbar">
        <span>Accept edits</span><!-- plus / mic svgs -->
        <span class="cc-sp"></span>
        <span class="cc-model">Opus 4.8</span><span>High</span><span class="cc-ring"></span>
      </div>
    </div>
  </div>
  <div class="fc-ctl"><button class="fc-replay" data-fc-replay>&#8635; replay</button></div>
  <script type="application/json" data-fc-scenarios>[ …scenarios… ]</script>
</div>
```

Under the cc skin the step types render Claude-Code-style:

- **`{"t":"user", …}`** — a right-aligned bubble (kept; confirmation prompts stay bubbles too). Drop
  `at`; the app shows no user timestamp.
- **`{"t":"claude","s":"…","bullets":["…","…"]}`** — flowing prose, no avatar/name/timestamp. `s`
  supports `**bold**`, `` `code` `` pills, and `[text](url)` blue links, split on `\n\n`. An optional
  `bullets` array renders a list after the prose (each item takes the same rich runs).
- **`{"t":"tool","label":"called pruniversity_status","add":142,"del":0,"ms":900}`** — a muted tool-step
  chevron line, the "half terminalish" bit. `add`/`del` (optional) render green/red diff counts; `ms`
  is the beat before the next step.
- **`{"t":"artifact","title":"…"}`** — a bordered artifact card instead of the DM link chip.
- **`{"t":"idle"}`** — settles on the orange asterisk, the way Claude Code sits waiting.

The `typing`, `report`, `writeup`, `source`, and feedback-row steps are messaging-app furniture
and aren't styled for cc; leave them out of a cc scenario.

#### Popout / split-view

A title-bar trigger flips the cc content area into a chat|preview split: the chat shrinks to skeleton
"activity" bubbles (~26%), a preview panel takes the room (~74%), and the bottom command bar stays
put as the one input you iterate in. The split is lazy — it only builds when a `popout` step (or a
trigger click) fires, so plain cc scenarios are unaffected. Add the two triggers to the title bar as
buttons; the engine wires their clicks and a scripted step drives them:

```html
<button type="button" class="cc-pop" data-cc-pop="browser"><!-- globe svg --></button>
<button type="button" class="cc-pop" data-cc-pop="preview"><!-- play svg --></button>
```

The active trigger carries a blue (`--motion`) left-edge highlight. Two presets: `browser` (globe, an
in-app browser: address bar over a skeleton page) and `preview` (play, a dev server: `localhost:3000`
over a skeleton widget). The panel body is faded placeholder blocks, never reflowed real text — tiny
text re-laying-out at 26% looks awful, and the point is the preview, not the words.

- **`{"t":"popout","kind":"browser|preview","url":"localhost:3000/…","ms":1200}`** — opens the split,
  collapses the chat to skeleton bubbles, builds the panel, and plays a "building" shimmer for `ms`.
- **`{"t":"iterate","s":"make the header bigger"}`** — types the request into the command bar (for
  real), drops a skeleton bubble into the chat, then shimmers the panel and rebuilds it to the next
  state. This is the back-and-forth loop (the vibe-guide "build a widget in Claude Desktop" case).
- **`{"t":"popout","close":true}`** — collapses the panel back to full-width chat.

Typical flow: a real `user` prompt at full width → `popout` (chat shrinks, preview takes over) → one
or more `iterate` steps → `idle`. Copy the worked block from `chat-demo.html`.

### Channel thread

Set `data-fc-layout="channel"` on the root (plus `data-fc-avatar` for the assistant's mark and
`data-fc-name` for its label) for a thread instead of a DM: a root post, flat authored replies, a
"Reply in thread" box. Extra step types:

- **`{"t":"post","from":"a teammate","title":"…","s":"…","image":"caption","at":"…"}`** — the root
  question or announcement.
- **`{"t":"msg","from":"another teammate","s":"…","image":"caption","at":"…"}`** — a teammate reply.
- **`{"t":"expander","label":"Open 4 replies from …"}`** — the replies divider.
- **`{"t":"reply", …}`** — the assistant chimes into the thread, rendered flat (same streaming, chip,
  actions, and source card as the DM).
- **`{"t":"learn","s":"…"}`** — the quiet "it followed along and noted it" line, for the case
  where it listens instead of chiming in.

### Chapters and switcher

`chapters` is the same walkthrough mechanic as the terminal: each `{label, at, note, more}` is a
step-pill above the thread, `at` is the seq index it starts at. Click a pill and it prefills the
earlier lines instantly, animates that chapter's segment, and stops. `note` (html ok) shows under
the thread; `more` (url) adds a "learn more →" link, `moreLabel` overrides its text. Two or more
scenarios auto-render a situation switcher; give each a plain `label`. Speeds are words-per-minute.

## Board demo

The review board, on strings. Where the terminal and chat demos build their DOM from the scenario,
the board demo drives the board's *real* markup: you author the card once from the board's own output
(it keeps the board's `data-` hooks), the styles are the board's own (`board.css`, lifted under
`@scope (.fb)`), and a fake cursor moves to a hook and flips the same state class the live board would.
So it isn't a lookalike, it's the real card being worked. Use it for a review walkthrough: mark an
axis, teach a new one through the modal, merge a conflicting sibling, Keep.

Load the stylesheet in the head and the script before `</body>`:

```html
<link rel="stylesheet" href="board.css">
<script src="board.js" defer></script>
```

Then one block per demo. Everything is `fb-` prefixed. Copy the card markup and scenario from
`board-demo.html`; the shape is:

```html
<div class="fb" data-fb>
  <div class="fb-steps" data-fb-steps></div>        <!-- optional walkthrough pills -->
  <div class="fb-stage" data-fb-stage>
    … the board card markup (with its data-keep / data-addax / data-verb / data-sens hooks) …
    <div class="fb-bar"> … an optional commit bar the engine arms on Keep … </div>
  </div>
  <div class="fb-note" data-fb-note></div>          <!-- optional walkthrough note -->
  <div class="fb-ctl"><button class="fb-replay" data-fb-replay>&#8635; replay</button></div>
  <script type="application/json" data-fb-scenarios>[ …scenarios… ]</script>
</div>
```

Whatever sits in the stage at load is the reset state; the engine restores it on each play and adds
the cursor and toast itself. A scenario is `{ "label", "seq": [ step, … ], "chapters": [ {label, at,
note, more, moreLabel}, … ] }`, same walkthrough and switcher mechanic as the other two.

Pacing: the board demo runs slow by default so the moves read (this is the default for all these
demos now, since a first read wants time). Set `data-fb-speed` on the root to scale it: `1` is the
default, `0.7` is quicker, `1.4` is slower.

Step types (documented at the top of `board.js`):

- **`{"t":"look","to":"<css>"[,"note":"…"]}`** — move the cursor to an element and hold.
- **`{"t":"matters","axis":"target"}`** — tap that axis's Matters / N/A toggle and flip it.
- **`{"t":"setscope","axis":"version","value":"2.0"}`** — tap the axis select, set the value, clear
  a matching scope-warn banner. Opens the value as a faux dropdown (a native `<select>` can't animate).
- **`{"t":"pick","sel":"<css to a select>","value":"…"}`** — the same faux dropdown for any select
  (a domain, a freshly added axis, a Terms system). Use it wherever a dropdown choice should read as a
  dropdown opening and a value being picked, not a silent toggle.
- **`{"t":"addaxis","name":"region","values":"us, eu"}`** — tap `+ Axis`, run the two-step modal
  (name, then values), inject the new axis, toast. This is the "teach scope vocabulary inline" beat.
- **`{"t":"merge","sib":0[,"blend":"…"][,"warn":"version"]}`** — tap a sibling's Merge in: mark it
  merged, flash the fact (and set `blend` as the folded text), optionally raise a scope-clash banner.
- **`{"t":"terms","teach":{"concept","system","phrase"}[,"rows":[[c,s,p],…]]}`** — the Terms glossary
  modal: show any seeded rows, teach one concept→system→phrase, close.
- **`{"t":"keep"}` / `{"t":"drop"}`** — tap Keep/Drop, set the card's `st-approve`/`st-reject` border,
  arm the commit bar, toast.
- **`{"t":"toast","s":"…"[,"err":true]}`**, **`{"t":"note","s":"…"}`**, **`{"t":"gap","ms":700}`**,
  **`{"t":"idle"}`** — a toast, a note-strip line, a pause, a settle.

Targets are the board's own hooks, matched by suffix so the card's id doesn't matter: an axis is
`[data-sens$="|<axis>"]` / `[data-scope$="|<axis>"]`, a sibling is the nth `.sib`. Re-lift
`board.css`'s `@scope` block if the board restyles.

## Verify

- The demo page loads `demos.css` and the one demo script (`terminal.js`, `chat.js`,
  or `board.js` plus `board.css`), by relative path, before `</body>`.
- The scenario JSON is valid (a stray comma kills the whole demo silently).
- Render the page in a headless browser and actually watch it play; a broken step type shows
  nothing, not an error.
- The `.md` twin carries the same interaction as a plain code block.

## Note on sharing

This lives in bonsai-shop, so it's the shared copy. Fix it here, then copy down into whatever app
carries it (pruniversity's `public/demos/` today). A fix that only lands in the app goes stale the
next time somebody installs the skill.
