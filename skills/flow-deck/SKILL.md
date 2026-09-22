---
name: flow-deck
description: >-
  Build an interactive dark-mode stepped flow presentation (a Prezi-style explainer) from a
  workflow, process, deal flow, system, or set of scenarios. Use when the user wants to turn
  something into a clickable diagram they can walk a room through one piece at a time, like the
  Disti Connect deck. Triggers: "make a flow deck", "turn this into a presentation/explainer",
  "build me a stepped diagram", "a presentation like the disti one", "walk through this flow
  visually", "step through this for a room".
---

# flow-deck

Turns a loose description of a flow into one self-contained dark-mode HTML presentation. Boxes connected by colored lines, walked through start to end, with the ability to stop and dig into any piece and then pick up where you left off. The whole thing is data-driven: you fill one `PRESENTATION` object and the engine renders it.

## what it produces

A single `.html` file, no build, no dependencies. Prunery's warm-dark theme (ink near-black, green/teal/amber/brown accents, no cool blue-grey anywhere). One linear story you click through, dig-in breakouts off the steps that need them, a perspective switch for the audience, an auto-generated legend, layout that places boxes for you.

## the model — spine, steps, breakouts (and perspective)

A deck is one **spine** (the whole story, start to end), walked one **step** at a time, and any step can be dug into by a **breakout**. It's the same content at three levels of zoom: the **overview** is the spine seen whole, the **walkthrough** steps the spine layer by layer, a **breakout** opens a single step. A **perspective** is orthogonal, it restyles the spine for a different audience. Infer all of it from what the user gives you, don't interrogate them with a form.

- **spine** — the whole story, beginning to end. The **overview** perspective shows it as one static map; the **walkthrough** steps it. Keep each step simple, the depth lives in breakouts.
- **step** — one beat of the spine. If a step has more than one layer to it (check-in is identity, then a token, then the allow-list), it earns a **breakout**. A multi-layer step with no dig-in is a gap, not a clean simplification, so most steps end up with one.
- **breakout** — a dig-in off ONE step that returns you to it. Give it a `depth:["Simple","Call flow"]` toggle: a couple of plain beats anyone follows, then a `lvl:1` "under the hood" step with the real call flow. That call-flow level is the ammo for the specialist who claims you don't understand the internals. A breakout is never a top-bar peer.
- **perspective** — the same spine, restyled for who's watching. It can hide/show pieces, swap label text (`{tokens}`), or turn on **bucket coloring** (infra-vs-build / devops view). It never spawns a different flow.
- **channels** — each line is a named kind (request / decision / recorded / blocked) that gets a color + a legend entry. The legend builds itself from the channels actually on screen; no lines, no channel legend.

**Compare views must not reuse the action palette.** In a `bucketed` view the box colors (azure / build / outside) carry meaning, so they can't collide with the channel colors. A build box the same yellow as a decision line reads as one thing meaning two. Keep the bucket palette clear of the channel palette, and don't put channel lines and bucket coloring in the same frame.

**Three disciplines. Break any and you're back to a pile of disconnected toggles:**
1. Breakouts hang off a step and **return** to it. They are not peers in the top bar.
2. A perspective **restyles** the spine. It never spawns a new flow.
3. A compare view keeps the bucket colors clear of the action colors.

## tone — plain-spoken summaries (locked)

Write every `title`/`body` the way a person explains it out loud to a coworker. Say the thing. No riddles, no cryptic flavor in the words. The visuals carry the metaphor (the gate, the characters); the text stays straight. **You speak the flavor, you don't leave it on screen.** People don't put puzzles in a presentation.

- **bad:** "every call, hers or a bot's, hits the Guardian of the Gates. it checks identity and hands out the green glasses: who you are, your trust class, your budget. no token, no entry."
- **good:** "Every request goes through one gate. It checks who you are and what you're allowed to do, then hands back a token. No token, no entry."

- **bad:** "the Guardian builds an envelope and checks it against the laws of the land. denied by the Hammer-Heads? needs proof? it calls the Scarecrow to eval against golden cases."
- **good:** "The gate checks the request against the rules. It comes back allowed, denied, or needs a test run first."

If a summary reads like it's being clever, rewrite it until it reads like a tired engineer explaining it at their desk.

### banned AI tics (these get the deck thrown back)

A `body`/`title` is a caption on a summary diagram, NOT a chat message and NOT a product walkthrough. The reader did not ask you a question. Never write to them, narrate the tool, or hype. Specifically banned:

- **no contrast cascade.** Never "it's not X, it's Y", "X, not Y", "not a chat window", "reach, not authority", "the checkpoint, not the machine". Say what the thing IS and stop. ("reach without authority", "the human is the checkpoint".) Two cousins of the same reflex, equally banned: the **strawman contrast** (denying something nobody raised, "you never ask a bot what happened", "the record is the source, not a model") and the **balanced-pair metaphor** (two symmetric clauses where the second is a flourish, "the human is the checkpoint, Glinda is the window"). The single plain clause is fine; the paired/negated version is the tell.
- **no restating coda.** Never drop a short, usually verbless fragment after a full sentence that just re-says it for emphasis ("...checked against the allow-list. Three gates in one.", "...files nothing leaves no trace. The known limit of audit-only.", "One screen, nothing hidden."). The sentence already landed; cut the coda or fold it in.
- **fortune-cookie tags — judgment call, not a hard ban.** The aphoristic slogan closer that sounds quotable ("no token, no entry", "the record is the source", "the human is the checkpoint"). This is the most tempting tic in a deck because a genuinely punchy line a person would bark IS fine here. Cut the ones performing wisdom; keep at most one real hammer per scene, and never one that just restates (that's a coda, always cut).
- **no walkthrough / assistant voice.** Never "this is where we start", "switch to Simple to walk it", "you'll see", "let me", "here's how". The toolbar and the picture speak for themselves. A caption describes what's on screen, in plain declarative sentences.
- **no meta throat-clears.** Never "that's the whole point", "the key thing is", "it's worth noting". Just state it.
- **no em dashes or en dashes.** Use commas, periods, or parens.
- **no appositive triples** (main clause + two trailing comma-fragments) and **no 3+ parallel runs**. Keep one clause; bullet structure lives in separate nodes, not prose.
- **no AI-vocab** (delve, leverage, robust, seamless, foster, underscore, etc.).

The test: read the caption aloud. If it sounds like Claude talking to a user, it's wrong. It should sound like a person describing a slide to the room. Honor the banned-tone rules in the user's own CLAUDE.md if they have them; they override this list.

## how to build one

1. Copy `assets/template.html` to the output location (prefer the project's `outputs/presentations/<Title>.html`; else cwd). Read the user's source and the schema comment at the top of the template.
2. Replace ONLY the `const IC = {...}` (icons) and `const PRESENTATION = {...}` blocks. Everything from the `ENGINE` line down stays untouched.
3. Author `PRESENTATION`:
   - `title`, `subtitle`.
   - `channels`: `{ key:{ label, color } }`. Colors take a palette name or a raw hex. Dark-legible brand palette, the categorical accents from `shared/prunery-theme.css` (`--t-1` through `--t-13`): `green`, `teal`, `amber`, `brown` (the four brand hues), then the mixes `green-amber`, `amber-brown`, `teal-green`, `brown-green`, `teal-amber`, `green-brown`, `teal-amber-light`, `amber-green`, `teal-brown`. Prefer the names. (Full ramp and how the mixes are built lives in `shared/prunery-theme.css`.)
   - `perspectives`: `[ { id, name, vars?, bucketed?, overview? } ]`, `[0]` is the default. `vars` feed `{token}` substitution in any text. `bucketed:true` colors each node by its `bucket` and shows a bucket legend — use it for an infra-vs-build / devops view. `overview:true` makes that View show the whole `spineScene` at once as a single static frame (no stepping, no breakouts) — the "show me the whole thing" map, as its own View rather than a step in the walk; give it a `body` for the caption. Omit perspectives if there's only one audience.
   - `spine`: the ordered list of STEPs — the story.
   - A **STEP**: `{ id, title, body, tone?:"problem"|"good", show?:["perspId"], ... }`. Two ways to draw it:
     - **scene-walk**: the step carries its own `nodes`, `lines`, `layout` (each beat is its own little diagram). The default for a story.
     - **highlight-walk**: define `spineScene:{layout,nodes,lines,groups}` once at the top level, and each step lists `focus:{nodes:[ids],lines:[ids]}` to light up; the rest dims. Good for "the picture builds up on one stable diagram."
   - **breakouts** (spine steps only): `breakouts:[ { id, name, show?, depth?:["Simple","Call flow"], steps:[ {...STEP, lvl?} ] } ]`. Each breakout is a small sequence shown as a "dig in: <name>" chip on its spine step. `depth` adds a local Simple/Call-flow toggle; each level is its own view, not cumulative. A step's `lvl` says which view it belongs to (`lvl:0`/omitted = Simple, `lvl:1` = Call flow), and toggling shows only that level's steps (`lvl === depth`), resetting to step 1. So Simple is the plain beats and Call flow is just the call-flow sequence, two ways of looking at the same step, never smooshed together. Use the deeper level for the real call-flow / sequence detail.
   - A **NODE**: `{ id, label, sub?, role?:"hero"|"warn"|"ghost", accent?, bucket?, icon?, iconSize?, group?, show?, x?,y?,w?,h? }`. `hero` = marigold, `warn` = red, `ghost` = faded dashed. `bucket:"azure"|"build"|"outside"` only paints when the active perspective is `bucketed` (azure=teal, build=amber, outside=grey) — tag nodes with it so a devops perspective reads infra-vs-build for free. Icons render in the **left 1/3 of the node, text in the right 2/3**. The text boundary is **fixed at the 1/3 line** (never moves with icon size), so text reads as a straight column down the grid. By default an icon **fills its box (the third wide by the full node height), keeping aspect**, so a tall figure grows into the height instead of sitting small in a square. `iconSize` only caps it **smaller** for a deliberately small icon; to make an icon bigger, leave `iconSize` off (or set it high) and it fills. Bigger icons never shove text or shift the grid. For **landscape art with side whitespace** (a centered subject in a wide canvas), set `iconFit:"xMidYMid slice"` on the node so it fills the box height and crops the empty sides instead of shrinking to fit the narrow column. Square/portrait art uses the default `meet` (no crop). A label too long for the node wraps to a second line; a single word too long steps its font down cleanly to fit (the engine never letter-squishes and never overflows the box). Still **size nodes wide enough for their longest header** when you can, so the step-down rarely fires. Keep a zone all icon+text or all text-only, don't mix.
   - **align to a grid.** Nodes snap to shared rows and shared column x's. Zone (group) tops line up because their first members share a row; a group never counters another group's alignment. Place the downstream row under the columns it belongs to. Verify the distinct x and y values are a small clean set, not a jittered spread.
   - A **LINE**: `{ from, to, channel, state?:"live"|"broken"|"wanted"|"faint", dir?:"both", label?, bow?, x?:true, show? }`. `bow` (px) curves it (~150 for a return path under a row); `x:true` puts a ✕ on it (pair with `broken`). A `label` never sits on the line. The engine lifts it into the clear band **above** the connection (above the node row, or above the whole group if the edge touches a bucket), drops it **below** if there's no room up top, and steps a sibling label to the next band so two labels from one source don't stack. **A label never overlaps a node**, that's a hard no; when both the above and below bands are blocked (e.g. a fan where the top and bottom branches already took those bands), the engine drops the label **onto the line at its midpoint**, which for a long horizontal edge through open space is the natural clear spot. The pill glows its channel's color, so a label reads its meaning the same way the legend does (a `decide` label glows yellow, a `flow` label cyan). Same rule on every screen, walk and breakout. Don't hand-place labels to dodge collisions; the engine routes them.
   - **groups** (Lucidchart buckets): a scene carries `groups:[{ id, label, icon?, accent?, bucket?, show? }]`; nodes with `group:"<id>"` get wrapped in a labeled container. Give a group `show:["dom"]` so the buckets only appear in that perspective. A group `bucket:"azure"|"build"|"outside"` paints its border by that bucket under a `bucketed` perspective (and reverts to `accent` elsewhere), the same infra-vs-build coloring nodes get, so a zone reads as infra or build instead of carrying a stray decorative color into the devops view.
   - **layout** per scene: `"row"` (default), `"hub"` (`hub:id` or a `role:"hero"` center), `"free"` (`x,y,w,h` per node).
   - **canvas size:** set the `viewBox` (top of the template, and `VB` in the engine) to fit the content with a small margin, no sea of empty space. The YBR map is `1340 x 580` for a roughly 6-wide grid. Widen it before nodes spill off the right or zone borders clip; shorten it if the bottom is dead space. Don't reach for `role:"hero"` on the overview just to color something; hero is marigold and pulls the eye, so use it only for the one thing a step is actually about.
4. Write the summaries plain-spoken (see tone, above). Lead with the point, no AI slop, no em dashes.

**Automatic (the engine does these, you don't wire them):** the overview View draws **no connector lines** (it's the clean whole-picture map); the walk shows **only the current step's lines** (no string-board of every edge at once); dig-in chips render in the **side panel by the nav**, not crammed under the caption; non-focused nodes dim rather than vanish. Trust these; don't fight them with hand-placed elements.

### icons — reference files, never convert/redraw/resize

`icon` is a path to a real image file rendered AS-IS, or an emoji glyph. **Before drawing anything, search the user's downloads/assets for existing art.** A missed `horse.png` you replaced with a hand-drawn horse is the exact failure to avoid. Only author a brand-new SVG when there is genuinely no source image for a concept (original art for a gap, not a conversion). Never run a source image through `sips`/ImageMagick/a rasterizer, never downscale it, never redraw a PNG as an SVG. `iconSize` controls display size only (it never touches the file).

**Default: reference, don't inline.** Drop the icon files into a sibling `<deck-name>-icons/` folder and set `icon` to the relative path (`IC.horse = "ybr-icons/horse.png"`). The deck stays tens of KB, so editing it doesn't drag megabytes of base64 through context every time, and swapping a final icon later is "replace the file, same name." This is the big one: an inlined deck balloons to 15MB+ and bleeds tokens on every read/edit. Don't do that during authoring.

**Inlining is a delivery step, not an authoring choice.** Inline raw bytes as data-URIs (`data:image/png;base64,<original bytes>`) ONLY when the user wants one portable file to hand off, and do it as the last step. Use the raw original bytes, never a transcode. To go from referenced back to inlined (or the reverse), script it so the base64 never lands in your context. `assets/icon-tools.py` does both directions.

## verify before declaring done (mandatory)

Serve the folder and drive it in a browser:
- the spine walks start to end with next/prev;
- each breakout chip opens, its depth toggle works, and **back returns you to the same spine step** (return-to-place);
- the perspective switch restyles the spine (and the bucket legend appears when `bucketed`);
- no console errors, layouts don't overlap badly, and **every icon paints** (confirm the `<image>` elements show; a referenced icon 404s silently if you serve from the wrong dir, so serve the deck's own folder so `<deck>-icons/` resolves);
- labels sit in the clear band above/below the connection, never on the line and never in the nav;
- every icon file is the raw original (no resize/transcode/redraw).

Screenshot the spine, one breakout, and the alternate perspective. Don't hand back an unverified deck. To drive a specific state in headless Chrome, append `Object.assign(S,{persp,si,mode,bo,bi}); render(true);` before the closing `</script>` in a throwaway copy and `--screenshot` it with `--headless=new --virtual-time-budget=2500`.

**Verifying icons specifically:**
- **Chrome caches icon files by path.** After you swap an icon file in place (same name, new bytes), a plain re-render shows the OLD icon, and you'll think your change did nothing (or that a swap "worked" when it didn't). Bust it: render with `--incognito` and a cache-busting query (`...road.html?cb=<random>`). This footgun cost a real session a wrong conclusion.
- **Crop into the node and look at the actual pixels.** `sips -c <h> <w> --cropOffset <top> <left>` a tight box around the icon you changed, then Read it. Eyeballing the full deck hides whether a small icon is too small or an icon is clipping.
- **Don't trust `sips ... hasAlpha`. Render and look.** `hasAlpha:no` does not mean "white background" and `hasAlpha:yes` does not guarantee clean transparency. A file can carry `hasAlpha:no` and still sit fine on a dark deck, and a file can have a transparency-preview **checkerboard baked into its RGB pixels** (grey squares are real image data, not alpha). If the render shows a checkerboard or a solid box, the source export is bad, not the deck. You can't fix that in-deck (never rasterize/repaint the file) — the user has to re-export with real alpha. Fall back to the last known-good icon so the deck isn't broken while they do.

`iconFit` accepts the shorthand `"slice"` / `"meet"`; the engine normalizes a bare value to a valid `xMidYMid slice`/`xMidYMid meet` (raw `"slice"` as a `preserveAspectRatio` is invalid and SVG silently falls back to `meet`, so the crop just never happens — which reads as "slice does nothing").

```
cd <output dir> && python3 -m http.server 8806   # then preview http://localhost:8806/<file>
# windows: python -m http.server 8806, or py -m http.server 8806
```

## driving it afterward (the verbs map to the model)

- "the audience didn't get evals" → add a **breakout** off that step (Simple + a Call-flow level).
- "tell it for Dom / show what's infra vs what we build" → add a **perspective** with `bucketed:true` and tag nodes with `bucket`.
- "make a step simpler" → trim its body; push the detail into a breakout.
- "new kind of line" → add a `channel`; the legend updates itself.
- "this one's the hero / mark this broken / ghost that out" → node `role` / line `state`.
- "that summary reads like AI" → rewrite plain-spoken (see tone).

## notes

- **Deep-linking is automatic.** The engine mirrors state to the URL on every render (`?view=<perspId>&step=<stepId>&dig=<breakoutId>&depth=<0|1>&n=<bi>`) and restores it on load, so any page/step/breakout/depth is a shareable link. It uses the `id`s, so give perspectives, spine steps, and breakouts clean human-readable ids (`infra`, `checkin`, `review`), not legacy junk, because they show up in shared URLs. Served over http (repo Pages, etc.); `replaceState` is wrapped in try/catch so `file://` still loads.
- Reference deck for the original look: `BrainrotHQ/outputs/diagrams/Disti Connect Deal Lifecycle.html`. Reference for the spine+breakout+perspective model: `BrainrotHQ/outputs/presentations/The Yellow Brick Road.html`.
- The spine is the product. Resist turning breakouts into a second pile of top-level views — that's the trap this model exists to kill.
