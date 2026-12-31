# Doc Builders

Skills that turn your material into pages people can read, click through or act on.

<!-- kicker: Why -->
## Too Much to Keep Up With

Keeping up with what changed is a job by itself before you even get to telling everybody else. You write it all down as clearly as you can, but the people reading it have everybody else's updates to get through too.

Most of the time they only need to see what changed. Put the old screen next to the new one and they've got it, just like that. They can move on without you having to explain it again.

Other times you're on the receiving end. Somebody hands you a giant requirements doc or a sales deck full of promises. Before you can start, you have to work out what's really being asked for.

Everything here cuts the noise on both sides. People get to spend their attention on the parts that need a person.

<!-- kicker: Doc sets -->
## Branded User Docs

Write the pages in Markdown, and `python3 build.py` renders each one as a styled page next to it. The pages get a sidebar, an On This Page rail, section labels, tables, callouts, questions and answers, and animated Claude sessions. Ask Claude to **start a doc set** for a project, or to match one you already have.

- **The Markdown is the source** The HTML is generated beside each `.md` file.
- **Sidebar** Set once in `NAV` at the top of `build.py`.
- **Markers** HTML comments the Markdown keeps invisible: `<!-- kicker: label -->` above a section, `<!-- demo: name -->` for a session, `<!-- qa -->` for questions and answers.

## Interaction Demos

In the animated Claude sessions on these pages, the person types, and Claude runs tools and answers. The chapter buttons replay one part at a time. Each session is a small JSON file of steps, and the Markdown page carries the same session as a plain transcript that the build keeps in sync.

```json
{"title": "Make a game", "height": 400,
 "chapters": [{"label": "Ask", "at": 0, "note": "Name the console and the game."}],
 "seq": [
  {"t": "user", "s": "Make me a PS1 game called dodge"},
  {"t": "tool", "label": "Ran cart new ps1 dodge"},
  {"t": "claude", "s": "**dodge** is running in RetroArch."},
  {"t": "idle"}]}
```

<!-- kicker: While it can still change -->
## Show and Grow

You show it, and people help it grow. One page has your change and the questions you're stuck on, so a teammate can weigh in without running anything. Ask Claude to **make a Show and Grow**, or to **get some eyes on this**.

- **Every screen first** In dark and light, and each one opens full size.
- **What would help** Up to three numbered questions, with a picture for each choice. People answer with the number.
- **Changes up close** Before and after, with a few plain sentences.
- **Matches and differs** A table beside the app it's supposed to line up with, and a reason for everything that doesn't.
- **Where it stands** What works, what nobody has tried yet, and what's next.
- **One link** It starts with mockups and gets rewritten until the change is merged.

When it's finished, give people a Garden Tour.

<!-- kicker: Showing people around -->
## Garden Tour

A click-through page of what got built, with almost no words. Ask Claude to **give somebody a Garden Tour**, or to **add this to my Garden Tour**.

- **Real screens** Each one sits in a frame for its device, from a phone to a TV to a USB stick.
- **Walkthroughs** A highlight moves through your screens, and people can tap along or press Play. It works over recordings too.
- **Recordings** From a file or an https link, copied into the page.
- **No screen, no problem** Terminal sessions, bars, sounds and short lines for smaller changes.
- **Many products** Each one gets a tab, and one change that reaches five apps is told once.
- **Versions and platforms** Over and under the title, and on any change that's only on some of them.
- **Text** The same tour in words, cut to what applies to each store, with Copy for Claude.
- **Feeds** One link that keeps your last five days, so a new page never means a new link. A page can round up a whole week too.
- **Search** A box at the top looks through every caption and line on the link, and takes you to the spot.
- **Your brand** A `garden-tour.brand.json` in a project brings its colors, font, art, icons and screens.

<!-- kicker: Cutting through it -->
## Ground Truth

Turns a hyped or sprawling source, like a sales deck, spec or product doc, into an honest Rundown for the people who rely on it. The Rundown covers what's in scope, the real work, what's blocked and the gotchas. It comes back as paired Markdown and styled HTML, checked against the source.

## Doody Docs

Turns a bloated requirements document into the separate builds it really contains. Each build gets an owner, a status from New to Built, what already exists, what belongs elsewhere, dependencies and source references. A rough hours estimate, with and without AI help, closes it out. It publishes as a Claude artifact.
