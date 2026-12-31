# Shears

A Claude Code plugin for writing that doesn't read machine-made, reviews that fix what they find, and docs worth handing to people. Full docs: [shop.prunery.io/shears](https://shop.prunery.io/shears/).

## Install

```text
/plugin marketplace add prunery-io/bonsai-shop
/plugin install shears@bonsai-shop
```

Everything loads in your next Claude Code session.

## What's In It

| Skill or command | What |
|---|---|
| `tone` | Rewrite or write in a tone and strip what reads machine-made. Ships with `deslop` (the default), `peer`, `brief`, `teaching`, `outsider`, `customer` and `executive` |
| `stance` | Resolve the voice contract before writing prose |
| `stop-slop` | Phrase and sentence-pattern enforcement |
| `voice-loop` | Adversarial revision against a resolved contract |
| `housekeeping` | Cleanup pass: dead code, gremlins, lying names, stale docs |
| `gordon-ramsay` | Durability pass: retries, races, half-finished work, cleanup |
| `paul-blart` | Security pass: inputs, leaks, auth, the other door |
| `helen-keller` | Accessibility pass: names, keyboard, focus, contrast |
| `simon-cowell` | Acceptance pass: every line of the ask, with proof |
| `sinus-flush` | Memory cleanup: stale facts, broken links, misplaced rules |
| `branded-user-docs` | Markdown doc sets rendered as styled Prunery pages |
| `interaction-demos` | Animated Claude sessions for a docs page |
| `show-and-grow` | Show a change while it can still move, and ask people for help with it: every screen, numbered questions, what's left |
| `garden-tour` | Give a Garden Tour: a click-through page of what got built, on one link that keeps up |
| `ground-truth` | Distill a hyped source into an honest Rundown |
| `doody-docs` | Split a bloated requirements doc into scoped builds |
| `hot-pockets` | Rewrite an unreadable reply through Codex |

Ask for a pass by what it checks ("run a security review") or by name (`/paul-blart`). Passes cover the uncommitted work; add `branch` for everything since the branch split from its base.

Personal tones go in `~/.claude/tones/<id>.json`, and one with a built-in's id overrides it.

## Adding a Skill

A folder in `skills/` with a `SKILL.md`. The frontmatter `description` is all Claude reads before deciding to load it, so it says what the skill does and when to reach for it. Templates and CSS in `assets/`, on-demand material in `references/`.

## License

Copy it, change it and use it anywhere. You can't sell Shears, or sell something that's mostly Shears. The full terms are in [`LICENSE`](LICENSE): MIT with the Commons Clause.
