# Quota

A Claude Code plugin that shows your plan limits above the prompt, with your pace and when you'd run out.

![The band above the prompt: 24% of the 5-hour limit used, and 83% of the weekly limit, which runs out in 1 day 4 hours](../assets/quota/band@2x.png)

<!-- kicker: Above the prompt -->
## The Band

On Claude Desktop, a card for each limit sits above the prompt box. They fill in after Claude's first reply.

- **Top bar** The model, the folder and branch you're in, and how full the context is.
- **5hr and 7d** The 5-hour and weekly limits. Each card has how much you've used and when it resets. The solid line is your use so far, and the dashed one is where your pace is headed.
- **out in** How long until you run out. It only shows when that comes before the reset.

A message pops up when a limit passes 75%, and again at 90%.

`/quota` opens larger cards in a side pane, with what this session has added to each limit.

<!-- kicker: Step 1 -->
## Install

In Claude Code, run these two commands:

```text
/plugin marketplace add prunery-io/bonsai-shop
/plugin install quota@bonsai-shop
```

Then start a new session.

<!-- kicker: Before you start -->
## What It Needs

- **A Claude subscription** Claude Code only reports plan limits on one.
- **Claude Desktop** For the cards. A terminal gets one line of text, with a **usage details** button that opens the pane.
- **Node** Version 18 or later on your `PATH`, only for per-model limits.

<!-- kicker: Side by side -->
## With Trellis

[Trellis](../trellis/index.md) is a separate plugin that runs steps around your work. Install both and they find each other, with nothing to turn on.

- **What's left** The band says how many steps are waiting, about how much of your 5-hour limit they'll take, and whether they fit before the reset.
- **What it took** `/quota` lists the share each finished step used.
- **Pausing** Trellis stops before a step that won't fit in what's left, and **Continue** goes ahead anyway. See [Where It Stands](../trellis/checks.md#where-it-stands).

Each estimate is the average of what steps took before. None show until three have finished, and a step that has run three times under the same name gets its own.

> Estimates are rough. Your other sessions draw on the same limit, and Claude reports it in whole percents.

<!-- kicker: In /config -->
## Settings

Both are off until you set them, in the plugin settings under `/config`.

![The band with both settings on: a card for Fable's weekly limit and one for a full reset that expires Wed Dec 30](../assets/quota/settings@2x.png)

### Per-Model Limits

Claude Code only tells plugins about the 5-hour and weekly limits. **Per-model limits** adds a card for each model with a weekly limit of its own, like Fable.

It's off to start with because it uses your Claude login:

- **What it reads** The login Claude Code saved in `~/.claude/.credentials.json`.
- **Where it goes** Only to `api.anthropic.com`, every few minutes, to ask for your usage.
- **What it keeps** The percentages and reset times, in `~/.claude/quota-cache.json`.

> On a Mac, Claude Code keeps the login in the keychain, so these cards don't show there.

### Full Reset

Claude Code can't see a limit reset Claude gave you. Put its expiry date in **Full reset expires**, like `2026-10-22`. On Claude Desktop, the band counts down the days with a link to Claude's usage settings, until that day ends.

<!-- kicker: Later -->
## Update and Uninstall

```bash
claude plugin marketplace update bonsai-shop
claude plugin update quota@bonsai-shop
claude plugin uninstall quota@bonsai-shop
```
