# Trellis

A Claude Code plugin that gives the work something to climb: checks lined up to run after it, pieces that run side by side, and montages that prove it landed.

![The Trellis app on the Checks tab, with three pieces running and the queue underneath](../assets/trellis/app@2x.png)

<!-- kicker: What's in it -->
## The App

Trellis is a small local app that sits beside your Claude Code session. Each tab does one job.

| Tab | What it's for | Read more |
|---|---|---|
| Checks | Where the work stands, what to do, and the checks that run after it | [Work and Checks](checks.md) |
| Montage | Step through a walkthrough of the change, flag what's off, and keep a PDF, GIF or video | [Montages](montages.md) |
| Toolkits | Ready-made checks and moves, plus every skill and command in your session | [Toolkits](toolkits.md) |
| Steps | Which skill runs each review pass, Shears' or one of yours | [Passes and Steps](passes.md) |
| Tones | Rewrite text in a tone, or build a tone of your own | [Tones](tones.md) |

Work that splits into separate changes can run as [Pieces](pieces.md), each in its own background agent.

<!-- kicker: Step 1 -->
## Install

In Claude Code, run these three commands:

```text
/plugin marketplace add prunery-io/bonsai-shop
/plugin install trellis@bonsai-shop
/plugin install shears@bonsai-shop
```

Then start a new session. Trellis runs Shears' reviewers as its passes and Shears' tones on the Tones tab. It works without Shears, but a pass goes as a plain prompt and the Tones tab stays empty.

<!-- kicker: Before you start -->
## What It Needs

- **Node** Version 18 or later on your `PATH` to run the app.
- **Chrome or Edge** Already installed. Trellis uses it to build PDFs, GIFs and video, and to scrub screenshots. Nothing extra gets downloaded.
- **Codex CLI** Only for Stitch with GPT on a tone, signed in with your own login.
- **Claude Desktop** For the app and the bar. In a terminal nothing draws, and `/trellis` answers in text.

<!-- kicker: Step 2 -->
## Open It

Run `/trellis` to open the app on the Checks tab in the side panel's browser on Claude Desktop. Until you do, Trellis stays out of the way: no bar, and Claude has no `done` or `split` tool. To have it open at the start of every session, turn on **On in every session** in the plugin settings under `/config`.

`/trellis montage`, `/trellis toolkits` and the other tab names open straight to that tab.

<!-- kicker: Above the prompt -->
## The Bar

Once the app is open, a bar sits above Claude's prompt box so you can see where things stand without switching to the app.

- **Top row** A dot for the work, then one dot per piece and per check, then the stage and what's happening, like **Check 2 of 3** and **Fix**.
- **Checks and Montage** Open that tab of the app.
- **The one action** Whatever moves things along right now: **Done**, **Next check**, **Continue**, **Retry** or **Run again**. It only shows up when there's something to press.
- **Create montage** Shows once every check is done.
- **Run passes** Shows when the files you changed call for review passes, and runs all of them in one go. See [Passes and Steps](passes.md).

<!-- kicker: Five minutes -->
## Try It

1. Run `/trellis` to open the Checks tab.
2. Scroll to **Add a check**, pick the **Code** toolkit and press **Add defaults**. The review passes, the gates, a code review and a montage land in the **Queue**.
3. Drag a check by its number to change the order, or use its up and down arrows.
4. In **Work**, describe a change and press **Start**. Claude does the work, marks it done, and the checks run one at a time.
5. When they're done, press **Create montage** on the bar. Claude walks the change in the browser and the screenshots land on the Montage tab.

<!-- kicker: Later -->
## Update and Uninstall

```bash
claude plugin marketplace update bonsai-shop
claude plugin update trellis@bonsai-shop
claude plugin uninstall trellis@bonsai-shop
```
