# Bento

One word closes out a piece of work: Claude runs your closing steps in order, as far as the flavor goes.

<!-- kicker: The idea -->
## Order Off the Menu

Finishing a change is the same few steps every time: clean up, commit, push, and sometimes deploy or release. Bento names each stopping point so one word says how far to go, and Claude runs every step up to it without asking at each one. It still stops when a check fails or a decision is yours.

| Flavor | Steps |
|---|---|
| `snack` | Cleanup, commit |
| `lunch` | Cleanup, commit, push |
| `dinner` | Cleanup, commit, push, deploy |
| `feast` | Cleanup, commit, push, deploy, release |
| `menu` | A dry run of what each step would do, with nothing run |

<!-- kicker: Deploys -->
## Only What Changed Ships

Each repo lists its deploy and release targets in `.claude/bento.json`: the command that ships it, the paths it covers, and a check that this machine can ship it. A target ships only when files under its paths changed since it last shipped, and each ship is recorded as a `bento/<target>` git tag. Targets real people use can be marked `confirm` so Claude asks first.

```json
{
  "push": { "branch": "main" },
  "deploy": {
    "site": { "run": "npm run site:deploy", "paths": ["apps/site"], "check": "npx wrangler whoami" }
  },
  "release": {
    "app": { "run": "npm run app:release", "paths": ["apps/app"], "confirm": true }
  }
}
```

<!-- kicker: Make it yours -->
## Set Up Your Own

1. Copy [`patterns/bento`](https://github.com/prunery-io/bonsai-shop/tree/main/patterns/bento) to `~/.claude/skills/bento`.
2. Edit `SKILL.md`: rename the flavors, change the steps, or point the cleanup step at your own pass. The `housekeeping` skill from [Shears](../shears/reviewers.md) is the default.
3. Add a `.claude/bento.json` to each repo that deploys. `bento.example.json` shows every field.

The runner, `bento.mjs`, needs Node.
