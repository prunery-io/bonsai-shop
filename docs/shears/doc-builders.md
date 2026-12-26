# Doc Builders

Skills that turn your material into pages people can read, click through or act on.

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

<!-- kicker: Cutting through it -->
## Ground Truth

Turns a hyped or sprawling source, like a sales deck, spec or product doc, into an honest Rundown for the people who rely on it. The Rundown covers what's in scope, the real work, what's blocked and the gotchas. It comes back as paired Markdown and styled HTML, checked against the source.

## Doody Docs

Turns a bloated requirements document into the separate builds it really contains. Each build gets an owner, a status from New to Built, what already exists, what belongs elsewhere, dependencies and source references. A rough hours estimate, with and without AI help, closes it out. It publishes as a Claude artifact.
