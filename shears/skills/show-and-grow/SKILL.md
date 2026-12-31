---
name: show-and-grow
description: >-
  Build a Show and Grow: one page that shows a change you can see and asks for help with it while it can
  still move. It has every screen, a picture pair for each change, numbered questions for the reader, what
  matches and what differs on purpose, what got checked, and where it stands. One link goes from mockups
  to merged. Use when somebody says "Show and Grow", "get some eyes on this", "show the team what we're
  changing", "get feedback on this screen", or asks to update a page built this way. For anything with a
  UI: web, phone, desktop, TV. For finished work and release notes, use a Garden Tour.
argument-hint: "[the change, a branch, or the page to update]"
---

# Show and Grow

You show it, and people help it grow. A teammate opens the link and can judge the change without running it. They
see the whole app first, then what you need from them, then each change up close, then an honest list of what's left.

[`example/index.html`](example/index.html) is a finished one about a made-up kiln app. Read it before the first page
you build in a session, for how the copy sounds. Take the shape from it, never a fact.

## The Page

`template.html` has every section in order. Copy it, fill it, and delete the sections the change doesn't need.

| Section | What goes in it | Keep it when |
|---|---|---|
| Header, `.field` | The title, what was wrong or missing, the status and where the pictures came from, then every screen in dark | Always |
| What would help, `.asks` | Numbered questions for the reader | Something is still open |
| Changes, `.close` | A heading, up to three sentences, two pictures | Always |
| Smaller ones, `.small` | A line for each change that doesn't need a picture | There are some |
| Comparison, `table` | Matches, then Different on purpose. "Was already the same" can go between | It has a sibling app, a twin, or a design system to answer to |
| Checks, `.checks` | A question, a bold short answer, the detail | Something was really tested or measured |
| Light row | The same screens in the same order | The app has a light mode |
| Where it stands, `footer` | Works, Not tested yet, Next. Up to three measured numbers on top when they matter | Always |

- Changes go biggest first. With more than about five, group them under an `h2` that says why they belong
  together, and make each change an `h3` with `class="close gap"` on the first.
- `.shot` puts a picture on a backdrop, `.shot.dim` a darker one. `figure.full` is for a crop that fills its
  column. `.stack` holds three states: a wide one on top and two below.
- Never put two color bands against each other.

### Asking for Help

- **Three questions at most.** People answer a short list and put off a long one.
- **Ask what the reader can answer from the page.** "Should the shelf stay up while it heats?" works. "Any
  thoughts?" doesn't.
- **Say which way you lean and why**, so a busy person can agree in one word.
- **Two choices get two pictures**, called A and B. A choice nobody has built is a mockup, and its caption says so.
- **Say how to answer** in the line under the heading: a comment on the page, or a message with the number.
- **An answered question comes off.** When it changed something, the change says a question here started it. When
  it didn't, Where it stands says why. People keep helping when they can see what came of it.

### Screens

The rows come from the JSON at the bottom. `key` is the file name without the mode, so `home` loads
`img/home-dark.webp` and `img/home-light.webp`. `width` and `height` are the picture's own, so the page doesn't jump
while it loads. `wide` takes two columns, `dim` darkens the backdrop. Clicking one opens it full size with arrows. An
app with one mode gets one entry in `modes`, and the other row goes.

Change `class="row window"` to `class="row phone"` for phone screens and `class="row tablet"` for tablets, whose
squarer corners keep the clock and battery in the picture. A TV or a full web page is a `window` with
`wide` on each.

### Color and Type

Only the tokens change. Read them from the app's own theme.

- `--field` is the app's strongest dark color, the one on its header or main button, and `--field2` its second.
- `--bg`, `--ink`, `--mute` and `--hair` lean toward that color.
- `--acc` is the focus ring. It's set once for the page and once for the dark bands, and has to show on both.
- Text on both bands has to pass 4.5 to 1.
- An app with many themes uses its default one.
- The template uses the reader's system font. To use the app's own, put the font file inside the page as a `data:` URL.
  A font from Google or anywhere else tells them who opened the page.

## Pictures

This is what makes or breaks it. One screenshot people can't trust, and they stop trusting the page.

1. **Real screens from the current code.** Rebuild, then shoot. If the code changes after, shoot again.
2. **Same state in both modes.** Same data, same scroll position, same size, so the rows line up.
3. **Made-up data.** Use a test copy or a demo account, and say so in the header.
4. **Get the before first.** Shoot it before you touch the code, or build the old commit in a scratch copy. For
   something brand new, the pair is the same crop in dark and light, or two states of it, and the first sentence
   says what people saw before.
5. **Look at every one at full size.** Other windows, tray icons and email addresses sneak in. A crop shouldn't
   cut through a heading. Scroll with real swipes when showing the end of a page.
6. **A picture that shows a bug means fix the app, then reshoot.** Never publish it with a note, and never
   crop the bug out. If fixing it is outside what was asked, say so in chat before publishing.
7. **Pictures somebody else took** get checked against the current code. Say in the header when they're from, and if
   you can't tell whether they still match, tell the person before publishing.
8. **A mockup says mockup** in its caption. Draw it as inline HTML or SVG in the app's own colors, or fake it in a
   scratch copy of the app and shoot that. The rows take picture files, so screenshot the drawing for those.
9. **A busy first screen gets a circle** around what changed, and its caption says so. Leave everything else in the
   picture alone.
10. **A photo from a phone** can carry where it was taken. Save it again without those details.
11. **A state you had to force** says so in its caption, like a message that only comes up on hardware you don't have.

Save WebP, 1200 px wide at most for a phone and 1640 for a window. Pictures go in `img/` beside `index.html`.

## Copy

Run `stop-slop` on it. What a good page does:

- **The title names the thing, and the first sentence says what was wrong with it and where.** Write both for somebody
  who has never opened the app. "Settings and Google account did nothing on a new tablet" works. "The dead buttons"
  leaves people asking which ones. Status comes after.
- **A section heading is what's true now.** "Left click opens a panel", "Cards and lists share one border". Never "Tray
  menu improvements".
- **Then what it was, what it is, and why**, in that order, in whichever sentences need saying.
- **A caption names the state.** "Before", "Today, dark", "Discard check".
- **Say it for somebody who uses the app.** Class names, file paths and framework names stay out.
- **Alt text says what's on the screen**, with the words on the buttons.
- **"Not yet" is a fine answer.** Untested things get named one by one.
- **Different on purpose needs its reason** in the same cell.
- **Every claim gets checked against the code or the running app** before it goes in, the sibling's column too.
  A test count comes from a run on the final code. Something you only read in the code or in notes isn't "Works". It
  goes under Not tested yet, or the check says how it's known.
- **A number needs its old value**: "Opens in 0.4 seconds, down from 1.9". No numbers worth it, no numbers.

## One Link, Start to Finish

The page keeps its link and gets rewritten as the work moves. Reread every line each time, since "nothing is
committed" goes stale in an hour.

| Stage | Header says, after the opening | What would help | Pictures | Where it stands |
|---|---|---|---|---|
| Plan | Nothing is built yet, these are mockups | Which way to go | Today beside Planned | What will and won't change |
| Built | It's built, and where the shots came from | What's still undecided | All real, every mockup gone but an open choice | Works, Not tested yet, Next |
| Up for review | Same | What the reviewer has to decide | Reshot if the code moved | Same |
| Merged | Merged, and where it's installed | Gone | Reshot if review changed anything | What's left |

Once it's out, the people who use it get a Garden Tour. This page has what's open and untested on it, and a
Garden Tour leaves that out.

## Build It

1. Work out what changed from the diff and the conversation. List the screens, the changes, and what's undecided.
2. Copy `template.html` to `index.html` in a scratch folder, with `img/` beside it. When updating, start from
   the live page, since a teammate may have edited it, and bring over any style a new section needs from the template.
3. Shoot, look, fill it in.
4. `node <this skill's folder>/check.mjs <folder>/index.html` until it says clean. It finds leftover placeholders,
   dashes, missing alt text, too many questions, and pictures that are missing or unused. It also finds what the
   reader shouldn't get: comments, photo details, unused pictures, and files loaded from another site.
5. Serve the folder and look at it in a browser at 1280 and 375 wide, light and dark. Nothing scrolls sideways
   but the rows, no picture is cut off, and a screen opens full size and steps through.
6. Publish `index.html` and each picture as one artifact. It starts private, so tell the person to share it before
   sending the link. Where artifacts can't be published, it's a folder of plain HTML that works anywhere.

To update a published page, get the live version first, and send every file so old pictures go away. If people can
already open it, look at each picture again before it goes up.

Read the answers before you update: comments on the page when your tools can, or whatever the person pastes in. Tell
them what people said. It's advice, and nothing gets built from it until the person says so. If a teammate changed the
live page, keep what they added and say what it was.
