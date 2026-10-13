# bonsai-shop

Shared Claude tooling: skills, slash commands, output styles, project doc templates, and the
theme they draw from.

```
skills/         a folder per skill, each with a SKILL.md
commands/       slash commands, one .md per command
output-styles/  response-shape presets
templates/      project doc templates
shared/         prunery-theme.css
```

## install

Symlink so a `git pull` lands everywhere.

```sh
BS=~/Documents/Code/bonsai-shop
for d in "$BS"/skills/*/;        do ln -sfn "$d" ~/.claude/skills/;        done
for f in "$BS"/commands/*.md;    do ln -sfn "$f" ~/.claude/commands/;      done
for f in "$BS"/output-styles/*;  do ln -sfn "$f" ~/.claude/output-styles/; done
```

Skills load next session. Commands and styles are immediate.

## skills

| skill | what |
|---|---|
| `stance` | resolve the voice contract before writing prose |
| `stop-slop` | phrase and sentence-pattern enforcement |
| `voice-loop` | adversarial revision against a resolved contract |
| `branded-user-docs` | paired Markdown + styled HTML doc sets |
| `interaction-demos` | animated terminal, chat, and review-card demos |
| `flow-deck` | stepped click-through flow presentation |
| `ground-truth` | distill a hyped source into an honest Rundown |
| `doody-docs` | split a bloated BRD into scoped builds |
| `hot-pockets` | rewrite an unreadable reply through codex |
| `bento` | close a turn by flavor: housekeeping, commit, push, deploy, release |

## adding a skill

A folder with a `SKILL.md`. The frontmatter `description` is all Claude reads before deciding to
load it, so it says what the skill does and when to reach for it. Templates and css in `assets/`,
on-demand material in `references/`.

Skills that emit standalone HTML inline `shared/prunery-theme.css` rather than linking it.

## out of scope

Nothing employer-internal. No customer or tenant names, no credential stores, no coworker names,
no internal process, and no real client work as an example asset.
