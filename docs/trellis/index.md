# Trellis

A Claude Code plugin that gives the work something to climb: moves and checks lined up around it, pieces that run side by side, and montages that prove it landed.

![The Trellis app on the Work tab, with the work running and its moves and checks in the queue](../assets/trellis/app@2x.png)

It's for managing work you're part of, and you still drive. [Why It Works This Way](why.md) has the thinking behind it.

<!-- kicker: Why -->
## You're the Checklist

Claude says it's done. You ask if it ran the tests, and it goes and runs them. You ask about the docs, and it updates those. You ask if it looked at the page, and it hadn't.

None of that was hard. Claude would've done every bit of it if somebody had asked, but that somebody is always you. You've turned into the checklist.

Trellis holds that list for you. The checks line up behind the work and run once it's finished. You keep the parts that need you, like what's worth doing and whether it came out right.

<!-- kicker: What's in it -->
## The App

Trellis is a small local app that sits beside your Claude Code session. Each tab does one job.

| Tab | What it's for | Read more |
|---|---|---|
| Pergola | A quiet view of every session you're running, terminals too. Only in the session that ran `/pergola` | [The Pergola](pergola.md) |
| Work | Where the work stands, what to do, and the line of moves and checks around it | [Work, Moves and Checks](checks.md), [Adding Steps](adding.md) |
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
- **gh or glab** Only for Open PR, PR status and attaching a montage, signed in with your own login.
- **Codex CLI** Only for Stitch with GPT on a tone, signed in with your own login.
- **Quota** Only to pause before a step that would run past your plan's limit. It's a separate plugin: `/plugin install quota@bonsai-shop`. See [Quota](../quota/index.md#with-trellis).
- **Claude Desktop** For the app and the bar. In a terminal there's one line above the prompt when something waits on you, with what to type.

- **Tokens** Hardly any. Everything Trellis adds came to about 1.5% of what real sessions used. See [What It Costs](tokens.md).

<!-- kicker: Step 2 -->
## Open It

Run `/trellis` to open the app on the Work tab in the side panel's browser on Claude Desktop. Until you do, Trellis stays out of the way: no bar, and Claude has no `done` or `split` tool. To have it open at the start of every session, turn on **On in every session** in the plugin settings under `/config`.

`/trellis montage`, `/trellis toolkits` and the other tab names open straight to that tab.

<!-- kicker: Above the prompt -->
## The Bar

Once the app is open, a bar above Claude's prompt box shows where things stand without switching to the app.

- **Top row** A dot for the work, then one dot per piece and per step, then the stage and what's happening, like **Check 2 of 5** and **Run the gates**, or **Commit** and **Running**.
- **Checks and Montage** Open the app. Checks goes to the Work tab, Montage to its own.
- **The one action** Whatever moves things along right now: **Done**, **Next step**, **Continue**, **Fix and recheck** or **Retry**. It only shows up when there's something to press.
- **Create montage** Shows once the whole line is done.
- **Run passes** Shows when the files you changed call for review passes, and runs all of them in one go. See [Passes and Steps](passes.md).
- **?** Opens these docs. There's one at the top of the app too.

<!-- kicker: In a narrow panel -->
## The Slim View

Drag the side panel narrow and the Work tab turns into the whole line at a glance, one row per step. Drag it wide and the full view comes back. The tabs stay in one row, each with its icon over its name.

- **Each row** The marker, the name, and what came of it, like **Removed 2 stray logs**. A hand means the line pauses before that step.
- **What to press** Sits on the step it's about: **Mark done** on the one running, **Continue** on the one it paused at, **Fix and recheck** and **Move on anyway** on the check that found something.
- **Press a name** The row opens with its prompt, pause, order arrows and remove. A piece opens to show its checks.
- **Screenshots** This branch's montage shows as a strip under the line. Press one to open it big.

![The slim view stopped on a question from the reviews, with Fix and recheck right under it](../assets/trellis/pergola-found-slim@2x.png)

The Work box shows until there's work to follow, then makes room for the line.

<!-- kicker: Five minutes -->
## Try It

1. Run `/trellis` to open the Work tab.
2. Press **Add defaults** above the **Queue**. The review passes, a code review and a montage land in it.
3. Press **Add** at the end of the queue and pick **Commit**. The checks above it become its checks, and it waits for them.
4. Drag a step by its marker to change the order, or use its up and down arrows.
5. In **Work**, describe a change and press **Start**. Claude does the work, marks it done, and the line runs one step at a time.
6. The line stops before Commit, which arrives with **Pause before** on. Press **Continue** when you're happy with what the checks said.

<!-- kicker: Later -->
## Update and Uninstall

```bash
claude plugin marketplace update bonsai-shop
claude plugin update trellis@bonsai-shop
claude plugin uninstall trellis@bonsai-shop
```
