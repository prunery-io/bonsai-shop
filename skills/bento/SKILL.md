---
name: bento
description: End a turn with intent. One word runs the closing ladder (housekeeping, commit, push, deploy, release) as far as the flavor says, and skips any deploy or release the change doesn't touch. Use when the user says `bento snack`, `bento lunch`, `bento dinner`, `bento feast`, `bento menu`, or `/bento <flavor>`.
argument-hint: "snack | lunch | dinner | feast | menu"
---

# bento

| flavor | steps |
|---|---|
| `snack` | housekeeping → commit |
| `lunch` | housekeeping → commit → push |
| `dinner` | housekeeping → commit → push → deploy |
| `feast` | housekeeping → commit → push → deploy → release |
| `menu` | dry run: what each step would do right now, nothing runs |

The flavor is the go-word for every step it names. Don't stop to ask whether to commit or push. Do stop at a failed gate, a call only the user can make, or a target the repo marks `confirm`.

`bento.mjs` sits next to this file. Run it from the repo root with `node <this skill's dir>/bento.mjs`.

## 0. read the table

```sh
node <skill>/bento.mjs menu            # add --check for dinner and feast
```

It returns `where` (lane, branch, pushed, dirty), the repo's `push` and `beforeCommit`, and every deploy and release target:

- `relevant: true`: files under the target changed since it last shipped (`changed` lists them)
- `relevant: false`: nothing it ships changed, so skip it
- `relevant: null`: untracked, no record of the last ship
- `ready: false`: its `check` failed, so this machine can't ship it

No `.claude/bento.json` means the repo has no deploy or release. Dinner and feast behave like lunch and say so in one line.

## lanes

`where.lane` is set inside a bench lane (`BENCH_LANE`). In a lane:

- snack commits on the lane's branch.
- lunch pushes the branch and opens or updates its PR with `gh`. Never push to the main branch from a lane.
- dinner and feast run lunch, then stop with one line: deploys and releases go out from main, not from a lane. Don't run any deploy or release command, `check`, or `mark` from a lane.

## 1. housekeeping

Run the repo's `/housekeeping` (or the user's) on the uncommitted work, and post its report as usual. Ignore its "wait for sign-off, then ask about git" ending, because the flavor already answered that. Keep going unless lint, tests, or build fail and you can't fix them, or the pass turned up something that needs the user's call. In those cases, stop and say which.

## 2. commit

- Run each entry in `beforeCommit` first (for example `wrap`), so its output lands in the same commit.
- Stage only this work. Leave untracked planning docs, handoffs, and anything that was already sitting there, and name what you left out.
- One commit, following the repo's and user's commit rules.

## 3. push

- Outside a lane, push the current branch to its upstream. If `push.branch` is set and you're on a different branch, push this one and stop before deploy. Shipping waits for the merge.
- After pushing, `where.pushed` must be true. Deploy and release only ever ship pushed commits from a clean tree.

## 4. deploy, 5. release

Same rules for both, deploys first:

- Rerun `menu --check` now that HEAD moved.
- Skip `relevant: false` targets and list them on one line: nothing to deploy for x, y.
- Collect every `relevant: null` target into one question: ship it now, or mark it as already current (`mark <name>`).
- For `confirm: true`, ask a one-line confirm naming the target and its changed files.
- For `ready: false`, stop: `<target>` can't ship from here because `<check>` failed. Run nothing after it.
- Run `run` from the repo root. When it succeeds, run `node <skill>/bento.mjs mark <name>`, which moves the `bento/<name>` tag to HEAD and pushes it.
- **Folds.** A release target with `folds: { "<deploy target>": "<args>" }` ships that deploy itself. When both are due in a feast, skip the separate deploy, append the args to the release `run`, and mark both.
- A failed run stops the ladder. Never retry a deploy or release on your own. Report the command and the error line that matters.

## 6. report

One line per step that ran: the commit subject and sha, what pushed where, each target shipped or skipped, and anything you left out. Then stop.

## .claude/bento.json

```json
{
  "push": { "branch": "main" },
  "beforeCommit": ["wrap"],
  "deploy": {
    "site": {
      "run": "npm run site:deploy",
      "paths": ["apps/site", "packages/brand"],
      "check": "npx wrangler whoami"
    }
  },
  "release": {
    "app": {
      "run": "npm run app:release",
      "paths": ["apps/app"],
      "entries": ["apps/app/server.mjs"],
      "check": "flyctl auth whoami",
      "confirm": false,
      "folds": { "api": "-- --with-api" }
    }
  }
}
```

- `paths`: files or folders whose change makes the target relevant.
- `entries`: ESM files whose relative-import closure also counts. Use it when a service is a few files inside a bigger folder.
- `check`: a command that exits 0 when this machine can ship the target, for example an auth probe.
- `confirm`: ask before shipping, for targets real people are using.
- `folds`: see above.
- A ship is recorded as the tag `bento/<target>`. Seed a target with `mark <name> <sha>` once you know what it runs.
