---
name: garden-tour
description: >
  Give a Garden Tour: a click-through page of what got built, with almost no words. Real screens in
  device frames, walkthroughs that highlight and tap through them, recordings from a file or a link,
  before and after sliders, theme pickers, terminal sessions, bars and sounds. Covers one product or
  many, and a feed keeps every Garden Tour on one link. Use when somebody says "Garden Tour", like "give
  the team a Garden Tour", "make a Garden Tour of this" or "add this to my Garden Tour".
---

# Garden Tour

A Garden Tour walks somebody through what got built. Pictures do the talking, and they get it in a minute.

Everything runs from this folder, on Mac, Windows and Linux. It needs Python 3, which Windows calls `python` instead of `python3`, and `ffmpeg` for recordings, sounds and shrinking big
pictures.

## Workflow

1. **Pick what changed.** Three to five things a person can see. Work with no screen gets a session, bars
   or a line.
2. **Get the pictures.** Real screens at their real size. Never draw a screen that doesn't exist. If one
   isn't shipped yet, tell the person which. `build.py --screens [word]` lists the ones the brand already
   has. Look at one before using it, since it may be older than the change.
3. **Write a spec**, a JSON file next to the pictures. [`example/spec.json`](example/spec.json) uses every block.
4. **Build it and look.** `python3 build.py spec.json out.html` makes one file with everything inside. It
   refuses long copy, wrong shapes and missing alt text. Screenshot it wide and at phone width, and click
   through every walkthrough.
5. **Hand it over.** One page for one occasion gets published on its own. Anything that will happen again
   goes in a feed.

## The Spec

```json
{ "title": "Kiln starts itself", "lead": "What it is, in one line.", "app": "kiln", "theme": "clay",
  "blocks": [ { "shots": [ { "screen": "iphone/kiln/home" } ] } ] }
```

`app` puts that app's icon on top. `theme` is one of the brand's. A carousel or walkthrough with no title goes at
the top of the page. `lang` is the page's language, `en` unless set.

For several products, use `"tours": [ {...}, {...} ]` with one of these each. Every product gets a tab.
`product` names the tab when the app's own name won't do. A tour with no app can draw its tab's `icon`, from
`assets/line-icons.json` or `assets/platform-icons.json`.

### Where It Applies

| Field | What |
|---|---|
| `version`, `versionName` | Over the title, like `"2.4"` and `"Celadon"` |
| `platforms` | Where it's out: `["iphone", "mac"]`, or `{"iphone": "2.4", "mac": "2.3"}` when each has its own version. `assets/platforms.json` lists them |
| `apps` | Every app one change touches, in place of `app`, with where each one has it: `{"kiln": ["iphone"], "wheel": ["iphone", "mac"]}`. It needs a `product` for its tab, and it counts for each of those apps |

A line in `lines` takes `platforms` and `apps` too, and so does a block. Its `icon` is an app or a name from
those two files, and then the tag works as its title. Tag one only when it's narrower than the
tour. Check each platform before you list it. A change in shared code hasn't reached an app until that app has it.

## Blocks

What a block holds decides what it is. `title` and `text` work on all of them.

| Key | What it makes | Good for |
|---|---|---|
| `shots` | A carousel, one at a time, with See all | A set of screens |
| `steps` | A walkthrough: a highlight on each screen, with Next and Play | How something works, or where to look |
| `figs` | One to three pictures beside a sentence | One idea |
| `before`, `after` | A slider between two pictures | A redesign people already knew |
| `devices` | Names down the side, one device at a time | The same thing on many screens |
| `themes` | One screen in every theme. Picking one changes the whole page | Themes |
| `session` | A terminal that types itself: `you`, `run`, `out`, `says` | Command lines, agents, servers |
| `bars` | Up to six bars. `win` colors one | A measured difference |
| `sounds` | Audio players, from `audio` | Music, alerts |
| `lines` | Up to twelve tagged sentences, like New or Fixed | Smaller changes with no screen |
| `numbers` | Up to three big ones, each measured | Something that makes people say "damn" |

## Pictures

| Field | What |
|---|---|
| `screen` | One of the brand's screens by id. Brings its frame, name and alt text |
| `img` | A picture file |
| `dark` | The same screen in dark mode. The page swaps them |
| `mode` | `dark` when the only picture you have is a dark one |
| `theme` | Holds a `screen` to one theme, whatever the page wears |
| `video` | A recording. It gets a play button. `loop` plays it in place, muted |
| `url` | An https link to a picture or video, or to a share page that names one with `og:video` or `og:image` |
| `start`, `end` | Trims a recording, in seconds. `sound` keeps its audio |
| `device` | Its frame. `build.py --devices` lists them |
| `wide` | Twice the width in See all |
| `name`, `alt` | What it's called, and what's on it for somebody who can't see it |

Media from a link is copied into the page, so the page keeps working if the link dies. Check that whoever
gets the page is allowed to see it.

## Walkthroughs

```json
{ "steps": [
  { "screen": "iphone/kiln/home", "box": [52, 1535, 676, 105], "name": "Tap Start a firing" },
  { "screen": "iphone/kiln/start", "box": [52, 416, 676, 129], "name": "Pick glaze", "tap": false } ] }
```

- `box` is `[x, y, width, height]` in the picture's own pixels. Measure it on the picture. For a web app,
  `getBoundingClientRect()` times the screenshot's scale is exact.
- Clicking the box does the same as Next. Play does the clicking with a pointer.
- A new screen gets two seconds alone before anything points at it, and steps on the same screen only move the
  highlight. Never put a second thing on screen while the first is still arriving.
- Play waits long enough to read each step. `"speed": 0.5` or `2` on the block changes where it starts, and the
  button beside Play lets the reader pick.
- Give every step `text`, one line on what they're looking at or why it helps. The same goes for `shots`.
- `zoom` moves in on the box. `"tap": false` points without pressing.
- A step with no picture stays on the last one.
- **Only join screens that really follow each other.** If tapping that button doesn't open that screen, don't
  say it does.

A walkthrough of a recording takes `video` or `url` on the block, and `at` on each step. It plays to that moment,
stops and points. Pull a frame at each `at` to measure the box. The Watch video button opens the whole
recording with normal controls. For somebody with reduced motion on, Next moves between stills, and Play and
Watch video still play. Carousels slide for everybody, since they only move when somebody asks.

## Copy Rules

- The lead is twenty words at most, and a caption is a name.
- A heading is what you can do now, so "Updates are one file" and never "Update flow".
- Plain words. If the reader has to know how it's built to follow a line, cut the line.
- **Write it for whoever uses the thing.** Every line is something they can do now, or something that stopped
  bothering them. Tours double as release notes, so this holds when the first reader is a teammate.
- **None of the team's business.** No releases to cut, branches, who did what, what's open, what isn't tested, or
  warnings about shipping. Session notes, commit messages and handoffs are full of it, so take what changed and
  leave the rest. Tell the person in chat if it matters. The builder refuses the common ones.
- Smaller changes go after the pictures. A button beside the title counts them and jumps there.

## Feeds

A feed is one link that always has the latest, with a page a day and a tab per product. Use one for
progress updates and for anybody who makes these often.

```sh
python3 feed.py add fern spec.json   # onto today's page, or another with --day 2026-12-22
python3 feed.py files fern           # what to publish, as JSON
python3 feed.py published fern <url> <receipt>
```

- **Five days stay up.** Older ones drop off the link and stay on disk. `pin` keeps a day up with a pin beside it,
  three at most, and `set <feed> --keep n` changes the five.
- **One page can cover several days.** `--day 2026-12-19..2026-12-26` makes a roundup, and each day can still have its
  own page. Somebody who reads often opens the days with a dot, and somebody new gets the roundup. The logo goes to the
  newest roundup, or the newest day when there isn't one.
- **Search is in the bar.** It looks through every heading, caption and line on the link, and a result opens that day at
  that spot. The words come from the spec, so nothing needs setting up.
- **The same tour again replaces itself.** A tour is its `app` plus its `id`, or its title without one. Give
  it an `id` when the title might change.
- **Every session on the machine shares the feed.** A product gets four tours a day, and past that the
  command says which one to fold into.
- **One feed per person and audience.** Work for a customer and work for a friend are two feeds.

To publish, send exactly what `files` lists. It has a `url` when the feed is already published, so update
that one and never make a second. Remove what `remove` lists. If the publish says somebody got there first,
run `files` again and send that. Then call `published` with the receipt, and answer
with the link itself, every time.

In Claude the feed is an artifact published from files, and it starts private. Anywhere else it's a folder of
plain HTML in `~/.garden-tour`.

### Text

Every tour has a text version, written from the same spec, so its tags decide who hears about what. On the page,
Text opens it by platform, plain or Markdown. Copy for Claude has everything, with walkthroughs and pictures in
words, for somebody whose Claude can't open the page. `"textVersion": false` leaves both out.

```sh
python3 feed.py text fern               # the newest day
python3 build.py --text spec.json out   # one spec
```

That writes a folder per app: `everything.md` and `everything.txt`, plus a file for each store its platforms ship
to, kept under the store's limit. It says when something was left out to fit, and items leave from the end, so put
the ones that matter first. A new place to post is an entry in `assets/outlets.json`.

### Release Notes

A tour is also a product's release notes, and they need three things:

- **A feed that keeps everything.** `set <feed> --keep all` keeps every release on the link. The menu lists the newest
  five, and More opens a page with all of them, by product and version, with search. One feed can hold several
  products too.
- **A `version`** on each tour, exactly as the store or the download page says it. Check it, and leave it out
  when you can't.
- **Everything a customer would notice.** The two or three big changes get pictures, and `lines` carries the
  rest. Only what's in that release goes in.

### Somewhere Else Builds It

`build.py --pack spec.json folder` writes `pack.json` and a `media` folder. Every picture, recording, sound, icon and font is found,
shrunk and named by its own hash, with camera notes stripped out. The words stay as plain spec, so another machine can
change them and build the page without the brand or the original pictures:

```sh
python3 build.py --render pack.json out.json --media https://example.com/media/ --title "December 28"
```

`out.json` has the `page`, the `media` it uses, and each tour's title, lead, platforms and search entries for a list of
releases. Use it when somebody approves notes in a tool of their own, or when a page is too big to hold its pictures.

## Brands

A `garden-tour.brand.json` in a project gives every page its colors, font, art, icons and screens. It's found
by walking up from the spec, then from where you are. `"brand"` in a spec names one, and `false` means none.
A page without one looks fine too.

| Key | What |
|---|---|
| `name`, `logo` | Shown at the top of every page. `logo` takes any of the kinds below. Leave both out for neither, or put `"showBrand": false` in a spec |
| `themes` | A list of `{ id, label, colors, art, swatch }`. `colors` and `art` have `light`, `dark` or both. `swatch` is three colors for the picker. For a single theme, put `colors` and `art` at the top level |
| `colors` in a theme | `bg`, `ink`, `mute` and `primary`. `surface`, `raised`, `edge` and `link` are worked out when left out. Add any others your logo uses |
| `font` | `{ family, files }`, with a file per weight |
| `radius` | How round cards are |
| `icons` | `{ app: ... }`, one per app |
| `screens` | `{ "device/app/name": { name, alt, themes: { theme: { light, dark } } } }` |
| `library` | A folder for saved screens |
| `command` | A command that prints any of these as JSON, for a brand that has to work them out |

A logo or an icon can be:

- **One SVG that changes with the theme.** Name colors in it, like `fill="var(--primary)"`, and it gets painted
  for every theme, light and dark. Any name in a theme's `colors` works.
- **A pair**, `{ light, dark }`, the same in every theme.
- **A pair for each theme**, `{ theme: { light, dark } }`, for ones drawn by hand.

All of them change when somebody picks a theme on the page.

The top of every page has a theme menu with the brand's themes, light and dark. The reader's pick follows them
across products and days, and `"themeMenu": false` in a spec leaves it out.

`command` runs on every build, so only use a brand file you trust.

`"save": true` on a picture puts it in the library, and the next page can use it by name. Only save ones where
everything on screen is made up.

## Adding a Device

An entry in `assets/devices.json` with the shapes it accepts, and a `--rim` and `--round` in
`assets/devices.css`. It's the shape of a thing, never a picture of one, and it has no logo.
