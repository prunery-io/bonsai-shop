---
name: branded-user-docs
description: >
  Scaffold or restyle a user-facing doc set in the Prunery docs format: Markdown pages that
  `python3 build.py` turns into styled HTML beside them, with a sidebar, dochead, kicker labels,
  pill lists, tables, callouts, an on-page contents rail, Q&A sections, and animated Claude
  sessions. Use when starting a doc set, matching an existing Prunery doc set, or editing a system
  already documented in that format. Resolve the stance voice controls before writing, then run
  stop-slop for pattern enforcement.
---

# Branded User Docs Kit

This skill carries the chassis. `stance` decides the reader, relationship, posture, uncertainty, vantage, and stitching. The nearest `VOICE.md` or `BRAND.md` decides register. `stop-slop` enforces prose patterns after the draft.

Do not rebuild those rules here. Before writing, resolve the contract for the actual page.

## Default Control Contract

Use this only when the request and source give no better one:

```yaml
voice:
  reader: "competent in their work; new to this system and its coined vocabulary; reading the page while using it"
  relationship: "the system speaking plainly to a user who already opted in"
  posture: "state current behavior; instruct only where the reader performs a real procedure"
  uncertainty: "documentation states checked current behavior; unresolved claims are marked for verification"
  vantage: "reference, with procedure sections where needed"
  stitching: "plain relaxed explanation; compressive for definitions, logical where local behavior depends on a rule, sequential only for real steps"
```

Override any line independently. A builder-facing architecture page may assume the code vocabulary. A procedure for a first-time user may not. A training page may teach. The format never decides reader knowledge by itself.

## Page Contract

- The system is the subject in reference prose
- Second person is for actions the reader performs
- UI chrome is labels only
- Current behavior only; future state belongs in a tracker
- Every project-specific term the reader lacks gets one source-supported gloss
- Every procedure uses the real UI label, location, order, and success check
- Examples come from the source or use clearly fictional fill; never invent product behavior
- A page may switch from reference to procedure locally without changing the whole voice

## What Is Bundled

Everything is in `assets/`:

- `build.py`: the page builder. Renders every `.md` under its folder to a styled `.html` beside it
- `prunery-theme.css`: the Prunery color tokens. Loads first
- `docs.css`: layout and components, built only from theme tokens
- `anchors.js`: a `#` link on every section heading that copies the section's URL
- `fonts/Figtree-400.woff2`, `Figtree-600.woff2`, `Figtree-700.woff2`: the face `docs.css` names
- `prunery-mark.png`: the sidebar logo and default favicon

Animated sessions also need `session.js`, which lives in the `interaction-demos` skill.

## The Twin Rule

The Markdown is the source. The HTML is generated next to it with the same basename, and nobody edits it by hand. Change the `.md`, run the build, and commit both. GitHub shows the Markdown as a readable page, the site serves the HTML, and the two can't disagree because one is made from the other.

## Scaffolding a Set

1. Resolve the voice contract and governing voice
2. Make the docs folder: `build.py` at its root, the other bundled files in `assets/` with the fonts in `assets/fonts/`
3. Set `BRAND`, `BY`, `LOGO`, and `FOOTER` near the top of `build.py`, and swap `prunery-mark.png` for the project's mark if it has one
4. Write the pages: `index.md` at the root, and a folder per section with its own `index.md`
5. Add each section's sidebar to `NAV`
6. Run `python3 build.py` from anywhere; it prints each page it wrote
7. Run `stop-slop` on authored prose
8. Verify the pages, links, and real reader path in a browser
9. Run `voice-loop` when the set is shared, reviewed, or has already missed once

## The Sidebar

`NAV` in `build.py` maps a section to its sidebar groups. The key is the first folder under the docs root, and `None` covers the top-level pages:

```python
NAV = {
    None: [
        ("Docs", [("index", "Home"), ("guide/index", "Guide")]),
    ],
    "guide": [
        ("Start Here", [("index", "Overview")]),
        ("Use It", [("setup", "Setup"), ("sharing", "Sharing")]),
    ],
}
```

Each group is a label and a list of `(page, link text)`, where the page path has no `.md`. The current page is marked active. `MARKS` optionally maps a section to its own mark, which shows above that section's index title and becomes its favicon.

## Page Anatomy

What each piece of Markdown becomes:

| Markdown | Page |
|---|---|
| `# Title` and the paragraph after it | The dochead: the `h1` and one plain sentence stating what the page contains |
| `## Heading` | A section heading with a stable id and a copy-link anchor |
| `### Heading` | A subsection heading |
| `- **Label** detail` | A pill list item: the bold label becomes a pill, the rest is the plain line |
| `- item` or `1. item` | A plain bullet or numbered list |
| `\| table \|` | A styled table in a scrolling frame |
| ```` ``` ```` fence | A code block |
| `> text` | An amber callout for a real catch or limit |
| `` `code` ``, `**bold**`, `*italic*`, `[link](page.md)` | Inline marks; links to `.md` files point at the `.html` twin |

A page with two or more `##` sections gets an "On This Page" rail on wide screens, built from those headings. Every page loads `anchors.js`. The footer is one brand line.

The dochead states the page. It does not list what the page will cover or tease the sections below it. A heading leads straight into content, with no teaser line under it.

## Markers

HTML comments steer the styled page and stay invisible on GitHub:

- `<!-- kicker: Label -->` puts a small label above the next `##` heading
- `<!-- demo: name -->` plays `demos/name.json` as an animated Claude session, and rewrites the fenced block right after it into a plain transcript of the same steps. See `interaction-demos` for the JSON
- `<!-- qa -->` starts a Q&A section that runs to the next `##` heading. A line that is all `**bold**` is a question and the paragraph after it is the answer

```markdown
<!-- kicker: Limits -->
## What It Won't Do

<!-- qa -->
**Can it run without a network?**

Yes. Everything it needs ships in the folder.
```

Q&A is for a real gotcha or limit, never objection handling.

## Labels and Code

Tag commands, identifiers, endpoints, tool names, source tokens, and field names as inline code. Match tagging across the set.

Examples use fictional people, never real coworkers or customers. Keep product and company names when they are part of the source.

## Examples

An example earns its place when the reader contract says the behavior needs an anchor. Use the literal command, input, output, or failure from the source. Do not manufacture an exhibit because the page has room for one.

A demo reinforces the copy-pasteable example. It never replaces it, and the transcript build.py writes into the Markdown carries the same interaction in static form.

## Editing an Existing Set

A system change is a sweep:

1. List the changed endpoint, tool, field, rule, example, and old name
2. Search every `.md` in the set for each old and new term
3. Update every page that describes the changed surface
4. Update `NAV` when a page is added, renamed, or removed
5. Rebuild and repair cross-links
6. Reread the set in visitor order

## Verification

- `python3 build.py` runs clean and writes every page
- Each `.html` is newer than its `.md`, and no `.html` was hand-edited
- Zero em dashes or en dashes in the Markdown
- Every `.md` link resolves to a page in the set, and every `NAV` entry has a page
- Each demo's JSON parses and its transcript matches after the build
- Changed system terms have no stale sibling reference
- Reader-specific terms match the resolved knowledge contract
- Reference, procedure, and other local vantages do the job declared for their section
- Hard stop-slop patterns are clean and every heuristic hit was judged in context
- The heaviest pages were read in rendered visitor order

Do not open a new browser tab after each edit. Reuse the existing page and refresh.

## Large-Set Review

Reader reports are maps, not edit queues. A builder section may correctly carry developer vocabulary. A term introduced and supported by the page may correctly be new. Some pages will already be clean.

Use `voice-loop` with independent reader-fit, document-job, structure, and proof lenses. Keep the contract in front of every contract-aware reader, and reserve blind reaction for the gag check.
