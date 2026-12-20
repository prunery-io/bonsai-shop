# Bento

One word closes out a piece of work. Say `bento` and a flavor, and Claude runs your closing steps in order, as far as the flavor goes, without stopping to ask at each one.

| Flavor | Steps |
|---|---|
| `snack` | Cleanup, commit |
| `lunch` | Cleanup, commit, push |
| `dinner` | Cleanup, commit, push, deploy |
| `feast` | Cleanup, commit, push, deploy, release |
| `menu` | A dry run of what each step would do, with nothing run |

Deploys and releases are per repo. Each repo lists its targets in `.claude/bento.json`, and a target only ships when files it covers changed since it last shipped.

## Make It Yours

1. Copy this folder to `~/.claude/skills/bento`.
2. Edit `SKILL.md`: rename the flavors, change the steps, or point the cleanup step at your own pass.
3. In each repo that deploys, add a `.claude/bento.json`. `bento.example.json` shows every field, and `SKILL.md` explains them.

`bento.mjs` reads that file, works out which targets changed and records each ship as a `bento/<target>` git tag. It needs Node.
