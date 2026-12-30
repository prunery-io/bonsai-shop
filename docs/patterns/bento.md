# Bento

Group the things you always say to Claude together, and order them with one word.

<!-- kicker: The idea -->
## Order the Box

Some things you say to Claude always go together. You type them all out anyway, a little differently each time, and now and then you forget one.

A bento box fixes that for lunch. Somebody worked out what goes together, everything has its own compartment, and you order the whole thing by name.

Bento does the same for the things you say to Claude. Put the ones that belong together in a box, give it a name, and say the name. The compartments keep it from becoming one big prompt that leaves you hoping for the best. Steps run in order, and Claude stops when one fails or a decision is yours.

What goes in the box is up to you. It could be how you prep for a meeting or everything you check before a newsletter goes out. The one here ships code because we say those things the most.

<!-- kicker: The example -->
## A Box for Shipping Code

Finishing a change is the same few steps every time: clean up, commit, push, and sometimes deploy or release. Each flavor is a place to stop. Say one, and Claude runs every step up to it without asking at each one.

| Flavor | Steps |
|---|---|
| `snack` | Cleanup, commit |
| `lunch` | Cleanup, commit, push |
| `dinner` | Cleanup, commit, push, deploy |
| `feast` | Cleanup, commit, push, deploy, release |
| `menu` | A dry run of what each step would do, with nothing run |

<!-- kicker: Deploys -->
## Only What Changed Ships

Each repo lists its deploy and release targets in `.claude/bento.json`: the command that ships it, the paths it covers, and a check that this machine can ship it. A target ships only when files under its paths changed since it last shipped, and each ship is recorded as a `bento/<target>` git tag. Mark a target real people use `confirm`, and Claude asks first.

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
3. Add a `.claude/bento.json` to each repo that deploys; `bento.example.json` shows every field.

The runner, `bento.mjs`, needs Node.
