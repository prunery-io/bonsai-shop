# bonsai-shop

Shared Claude tooling: skills, slash commands, output styles, project doc templates, and the
theme they draw from.

```
skills/         a folder per skill, each with a SKILL.md
commands/       slash commands, one .md per command
output-styles/  response-shape presets
templates/      project doc templates
shared/         prunery-theme.css
install.py      links it all into ~/.claude
```

## install

```sh
python3 install.py
```

Links every skill, command, and output style into `~/.claude`, so a `git pull` here lands
everywhere at once. Symlinks on macOS and Linux, directory junctions on Windows — a junction
needs neither Developer Mode nor an admin shell, which a Windows symlink does. On Windows the
interpreter is `python` or `py`.

`--dry-run` reports and writes nothing. `--force` replaces a link pointing somewhere else.
Anything real already sitting at a destination is left alone and reported, never clobbered.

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

## adding a skill

A folder with a `SKILL.md`. The frontmatter `description` is all Claude reads before deciding to
load it, so it says what the skill does and when to reach for it. Templates and css in `assets/`,
on-demand material in `references/`.

Skills that emit standalone HTML inline `shared/prunery-theme.css` rather than linking it.

## out of scope

Nothing employer-internal. No customer or tenant names, no credential stores, no coworker names,
no internal process, and no real client work as an example asset.
