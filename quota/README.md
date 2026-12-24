# Quota

A Claude Code plugin that keeps your plan limits above the prompt: how much of the 5-hour and weekly limits you've used, your pace, and when you'd run out before the reset. Full docs: [shop.prunery.io/quota](https://shop.prunery.io/quota/).

## Install

```text
/plugin marketplace add prunery-io/bonsai-shop
/plugin install quota@bonsai-shop
```

Start a new session. The cards fill in after the first reply, and `/quota` opens larger ones. Claude Desktop draws the cards, and a terminal gets one line of text. Limits only show on a Claude subscription. A message pops up when a limit passes 75%, and again at 90%.

## With Trellis

When [Trellis](../trellis) has steps lined up, the band says how many are left, about how much of your 5-hour limit they'll take, and whether that fits before the reset. `/quota` lists what each finished step on the line took.

Each estimate is the average of what steps took before, so nothing shows until three have finished. A step that has run three times under the same name gets its own estimate. Estimates are rough: your other sessions draw on the same limit, and Claude reports it in whole percents.

Trellis reads those estimates too, and pauses before a step that won't fit. There's nothing to turn on, and each plugin works without the other.

## Per-Model Limits

Claude Code tells plugins about the 5-hour and weekly limits only. Turn on **Per-model limits** in the plugin settings (`/config`) for a card per model too, like Fable's.

It's off to start with because of what it takes. Every few minutes, a small script reads the login Claude Code saved in `~/.claude/.credentials.json` and asks `api.anthropic.com` for your usage. The login goes nowhere else, and only the percentages and reset times are kept, in `~/.claude/quota-cache.json`. It needs Node 18 or later on the `PATH`. On a Mac, Claude Code keeps the login in the keychain, so these cards don't show there.

## Full Reset

Got a limit reset from Claude? Claude Code can't see them, so put its expiry date in **Full reset expires** in the plugin settings, like `2026-10-22`. On Claude Desktop, the band shows it with a link to Claude's usage settings until that day ends.

## Development

```bash
claude plugin validate .
claude plugin test .
```

The colors in `hooks/tokens.ts` are a copy of the Prunery brand tokens, and `hooks/brand.ts` sets them on the same neutral grounds Trellis uses. Every drawing goes through `buildSvg` there, which adds the colors. Text uses the system font, because Claude Desktop won't draw a picture with a font embedded in it. It shows the picture's description instead.

## License

Copy it, change it and use it anywhere. You can't sell Quota, or sell something that's mostly Quota. The full terms are in [`LICENSE`](LICENSE): MIT with the Commons Clause.
