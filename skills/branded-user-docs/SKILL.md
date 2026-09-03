---
name: branded-user-docs
description: >
  Scaffold or restyle a user-facing doc set in the branded prunery docs format: paired
  Markdown and styled HTML, dark prunery-brand chrome, sidenav, dochead, kicker chips,
  pills, tables, optional code reference, and bundled assets. Use when starting a doc set,
  matching an existing prunery doc set, or editing a system already documented in that
  format. Resolve the stance voice controls before writing, then run stop-slop for pattern
  enforcement.
---

# branded user docs kit

this skill carries the chassis. `stance` decides the reader, relationship, posture, uncertainty, vantage, and stitching. the nearest `VOICE.md` or `BRAND.md` decides register. `stop-slop` enforces prose patterns after the draft.

do not rebuild those rules here. before writing, resolve the contract for the actual page.

## default control contract

use this only when the request and source give no better one:

```yaml
voice:
  reader: "competent in their work; new to this system and its coined vocabulary; reading the page while using it"
  relationship: "the system speaking plainly to a user who already opted in"
  posture: "state current behavior; instruct only where the reader performs a real procedure"
  uncertainty: "documentation states checked current behavior; unresolved claims are marked for verification"
  vantage: "reference, with procedure sections where needed"
  stitching: "plain relaxed explanation; compressive for definitions, logical where local behavior depends on a rule, sequential only for real steps"
```

override any line independently. a builder-facing architecture page may assume the code vocabulary. a docs-team procedure may not. a training page may teach. the format never decides reader knowledge by itself.

## page contract

- the system is the subject in reference prose
- second person is for actions the reader performs
- UI chrome is labels only
- current behavior only; future state belongs in a tracker
- every project-specific term the reader lacks gets one source-supported gloss
- every procedure uses the real UI label, location, order, and success check
- examples come from the source or use clearly fictional fill; never invent product behavior
- a page may switch from reference to procedure locally without changing the whole voice

## what is bundled

- `assets/docs.css`: dark theme and component classes
- `assets/page-template.html`: sidenav, dochead, section, table, code reference, optional Q&A, footer
- `assets/anchors.js`: stable section IDs and hover links

open the assets when scaffolding. reuse them instead of rebuilding the visual system.

## twin pairs

every topic ships as a Markdown and HTML pair with the same basename and meaning. edit both. Markdown is the repo-readable source; HTML is the styled surface.

## page anatomy

- **sidenav:** same grouped navigation on every page; current page marked active
- **dochead:** `h1` plus one plain sentence stating what the page contains
- **sections:** kicker above `h2`; heading leads directly into content, with no teaser line
- **pill lists:** short label plus plain detail when the information is genuinely label-shaped
- **status chips:** only for real current status
- **tables:** only for a real multi-axis comparison or field set
- **code samples:** literal commands and copy-pasteable examples, with existing token classes
- **optional Q&A:** real gotcha or limit, never objection handling
- **optional code reference:** file and class map only when builders are part of the declared reader contract
- **footer:** one brand line
- **anchors:** load `anchors.js` once per page

the dochead states the page. it does not list what the page will cover or tease the sections below it.

## labels and code

tag commands, identifiers, endpoints, tool names, source tokens, and field names as inline code. match tagging across the set.

examples use fictional people, never real coworkers or customers. keep product and company names when they are part of the source.

## examples

an example earns its place when the reader contract says the behavior needs an anchor. use the literal command, input, output, or failure from the source. do not manufacture an exhibit because the template has an example slot.

## scaffolding a set

1. resolve the voice contract and governing voice
2. create the docs and assets directories
3. copy the bundled stylesheet, template, and anchor script
4. create each HTML page and Markdown twin
5. wire one consistent sidenav across the set
6. run `stop-slop` on authored prose
7. verify twins, links, rendering, and the real reader path
8. run `voice-loop` when the set is shared, reviewed, or has already missed once

## editing an existing set

a system change is a sweep:

1. list the changed endpoint, tool, field, rule, example, and old name
2. search the whole set for each old and new term
3. update every page that describes the changed surface
4. update both twins
5. repair cross-links and navigation
6. reread the set in visitor order

## interaction demos

the animated terminal, chat, and review-board demos live in the separate `interaction-demos`
skill and ship their own stylesheet. a page that wants one loads `demos.css` alongside `docs.css`.

a demo reinforces the copy-pasteable example. it never replaces it, and the Markdown twin carries the same interaction in a static form.

## verification

- every HTML tag balances and every page renders
- zero NUL bytes, em dashes, or en dashes
- every page loads `anchors.js` once
- Markdown and HTML twins match in meaning
- changed system terms have no stale sibling reference
- reader-specific terms match the resolved knowledge contract
- reference, procedure, and other local vantages do the job declared for their section
- hard stop-slop patterns are clean and every heuristic hit was judged in context
- the heaviest pages were read in rendered visitor order

do not open a new browser tab after each edit. reuse the existing page and refresh.

## large-set review

reader reports are maps, not edit queues. a builder section may correctly carry developer vocabulary. a term introduced and supported by the page may correctly be new. some pages will already be clean.

use `voice-loop` with independent reader-fit, document-job, structure, and proof lenses. keep the contract in front of every contract-aware reader, and reserve blind reaction for the gag check.

## sharing

this skill lives in the shared repo. it is the company-standard doc format, not a personal voice layer.
