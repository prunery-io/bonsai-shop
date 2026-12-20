---
name: doody-docs
description: >-
  Turn a bloated or AI-slop BRD, PRD, or requirements dump into a scannable, scoped build breakdown
  published as a Claude artifact. Splits the source into the separate builds it actually bundles;
  each build gets an owner, a New/Improve/Finish/Built status, what it already does (checkboxes),
  misconceptions that belong in another build, scope impact, dependencies, and source refs, plus a
  back-of-napkin total human-hours estimate and a realistic mid-level-AI-assisted estimate. Use when
  the user says "give this bad boy the doody docs treatment", "help me out with this doody doc", or
  hands over a messy BRD/spec to scope. Asks clarifying questions when the builds, ownership, or
  current state are not clear from the source.
---

# doody-docs

Turn a source doc (usually a bloated or AI-generated BRD) into the honest, scoped version: the
separate builds it really contains, what each build has to do, who owns it, and what it costs in
human hours and with realistic AI assistance. Output is a single self-contained HTML artifact,
published with the Artifact tool. The gold reference is `reference/example.html`. Start every build
from `template.html`.

## The Shape of the Output

One page, left sticky jump-nav plus a main column:

- **Title (spicy).** `De-Doody: <subject>`. This is the one place the jab lives openly. The `<title>`
  tag and the `<h1>` are identical. Pick it once and keep it stable across republishes.
- **Lede.** One or two reference-stance sentences: how many separate builds the source bundles and
  which are built / improve / new. Name them.
- **Headline stat panel.** Three big numbers: total human hours, hours with AI assistance, and the
  same AI total expressed as months for a team (default 4-person). This is the first thing people
  should see, so it stays prominent.
- **Glance tiles.** Three or four counts (built, extends-an-existing-capability, net-new, new
  integrations). Color each number to what it counts.
- **How they stack (optional).** Include ONLY if the builds genuinely depend on each other. State the
  dependencies as facts. Delete the block if the builds are independent.
- **One product panel per build**, in source order or dependency order. Each panel has: name, a
  status badge, the two hours chips, an owner slot, a reference-stance description, a "what it
  does / needs to do" list, an optional misconceptions block, a scope-impact block, a depends-on
  row, and a source-refs footer.
- **Sidenav.** One entry per build that jumps to its panel, carrying three chips: status, human
  hours, AI hours.
- **Footer (reference stance).** What the source is, what this doc does, one honest caveat, the date.
  The jab lives in the nouns, not in a story.

## The Four Status Verbs

Every build gets exactly one. First nav chip and main badge use the same word.

- **New**: built from scratch, nothing exists yet (amber).
- **Improve**: a capability exists but needs real extension into this scope (blue).
- **Finish**: mostly there, small work to close it out (light green).
- **Built**: done today (solid green).

## Process

1. **Read the whole source.** The user points at a file or pastes the text. Read all of it before
   splitting anything.
2. **Split into builds.** A bad BRD crams several distinct deliveries into one document. Separate them
   by who owns or builds it, what system it lives in, and whether it is genuinely the same product.
   Common tell: sections that assume different surfaces (an internal tool, a customer-facing site, an
   integration, platform infrastructure) are different builds even when the source lists them as one
   "project."
3. **For each build, work out:** name, owner team, status verb, what it does today, what it needs to
   do, misconceptions (items the source assigns here that belong to another build), scope impact,
   dependencies, and which source sections map to it.
4. **Ask before you assume current state.** You cannot know from the source what already exists, who
   owns what, or whether two sections are the same product. Ask the user plain questions (use
   AskUserQuestion for a batch). Do not invent gaps or mark a capability as built without confirmation.
   Wrongly-invented gaps are the main failure mode here.
5. **Estimate hours** (see below).
6. **Build from `template.html`.** Fill the tokens, duplicate the nav-item and product panel per
   build, delete optional blocks you don't use, assign one accent color per build.
7. **Write the body in reference stance** (see below). Run the `stop-slop` skill's reference-stance
   discipline over every prose block. The title is the only spicy element; the footer jab lives in
   the nouns.
8. **Publish with the Artifact tool.** Stable title, favicon `🪪`. On updates, republish the same file
   path and keep the title and description steady. Do not churn the name.

## Estimating Hours

Two numbers per build, plus a total.

**Human hours** are the honest, unbiased baseline: back-of-napkin, order-of-magnitude man-hours to
build that build's listed items, assuming its dependencies already exist. Rough ladder:

- Config / ops-only change: ~8 to 40 h
- A focused feature or integration on an existing system: ~100 to 400 h
- A net-new service or integration: ~400 to 900 h
- A net-new product or agent with heavy integration and a security surface: ~1,500 to 3,000 h+

**With mid-level AI assistance** assumes a proficient operator running a normal, well-scoped session,
guiding and staying on track. It is NOT "AI does it all" and NOT a nonstop-fantasy number. AI
compresses code-heavy and greenfield work the most; it barely touches integration with messy real
systems, debugging against live data, tenant isolation, security review, deployment, and
stakeholder/review cycles. Apply a per-build factor (fraction of human hours that remain):

- Config / ops-only: ~0.85 to 0.9 (AI barely moves it)
- Greenfield, code-heavy: ~0.55 to 0.65
- Mixed product build: ~0.65 to 0.72
- Integration-, security-, or tenant-isolation-heavy: ~0.7 to 0.8

Net effect is usually a 25 to 40% haircut off human hours, less for config or security-heavy work.
Never drop a build with a real integration or security surface below ~0.6 of human. If applying this
honestly nudges a number UP from a first optimistic guess, let it: that is the point. Sum the AI
hours for the headline. Convert to team-months: `AI hours / (team size × 8 × ~20 workdays)`, default
team size 4, present as a rounded range or `~N mo`.

**Days on big buckets.** When a build's hours are large (roughly 80 h or more), also show the day
count in its chip: `~{{X}}h · {{X/8}}d`. Convert at eight hours per day. Small buckets stay
hours-only. Do NOT print the "assumes an 8-hour day" note anywhere in the doc: spelling out the
assumption reads to a reader as "so have them work overtime and it lands sooner." Keep the assumption
unspoken; the days are just there for scale.

Keep the headline banner, the per-build chips, and the sidenav chips all consistent. If you change any
estimate, recompute the AI total, the human total, and the team-months, and update all three places.

## Reference Stance (Body) vs the Jab (Title and Footer Nouns)

The body describes; it does not sell, coach, or narrate. State what each build is and does, in the
present tense, with the build as the subject. Cut: ranking adjectives used as argument ("the largest /
smallest of the four"), consequence-arguments ("a mistake there is a leak, so ... regardless of ..."),
sequencing stories ("ships before", "lands last", "so it comes first"), reader-as-subject narration,
and any "what landed on the desk / this is that" scene-setting. Dependencies belong in the depends-on
row as plain facts, not as a timeline in prose.

The **title** carries the jab openly (`De-Doody: ...`). The **footer** keeps a jab, but as flat
statements where the bite is in the nouns (for example, calling the source "AI-generated slop" or a
"dashboard nobody asked for"), never as a narrated little story.

No em dashes or en dashes anywhere in the output. Use commas, colons, parentheses, or two sentences.

## Design Constraints (Do Not Drift)

- Keep the CSS in `template.html` verbatim. It is theme-aware (light and dark) via CSS variables.
- Prunery palette. Read `prunery-theme/prunery-theme.css` in this repo and inline its tokens into the
  doc's own `:root` (the doc is self-contained, so it can't just link the file). Bucket accents are
  `--dv-1` (green) through `--dv-4` (teal); assign one per build. For more than four builds, add
  `--dv-5`, `--dv-6` in `:root` as `color-mix` blends of the brand hues, the same way the theme
  file builds its own `--t-5` through `--t-13`. Accent assignment is arbitrary per doc; the user may
  ask for specific colors per build.
- System font stack for body, monospace for labels, numbers, and chips.
- Self-contained: inline all CSS, no external fonts, scripts, or images. The page must render offline.
- Checkboxes: `✓` (green) for what a build does today; a small amber `gap` tag for built-but-off or a
  small remaining item. Use `gap` sparingly and only for real gaps you have confirmed.
- Every product panel needs an `id` that matches its sidenav `href`.
