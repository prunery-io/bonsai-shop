# The Pergola

A quiet view of the work you already have going. Up to four sessions sit on one page, each down to what you're after and where it stands.

![The Pergola page with four lanes: one has a question, one is running a check, one is split into pieces and one has handed off](../assets/trellis/pergola@2x.png)

<!-- kicker: Why you'd want it -->
## Bring Work You've Already Started

Work the way you like, in a terminal or on Desktop. A session shows you everything: each command, each file, each thought on the way. That's right when you're steering, and a lot when you only want to know how it's going.

Run `/trellis` in that session, whatever it's in the middle of, and it goes under the pergola. Nothing restarts and nothing moves. The session carries on where it is, and the pergola gives you the short version: the win, one line on now, and what mattered while you were away.

Go back to the session whenever you want the detail. It's all still there.

<!-- kicker: Starting -->
## Raise One

Run `/pergola` in a session on Claude Desktop to make that session the pergola. Then run `/trellis` in any other session, on any project, and it goes under the pergola as a **lane**. The **Pergola** tab also lists the other sessions on this computer that have Trellis, by name, folder and where each one runs: Desktop, a terminal or the background. You can add one from there.

A session you open with `/trellis` is called Trellis until you say what the work is. Then Haiku gives it a short title, on the left and on the pergola. A session with any other name keeps it.

Only the pergola itself needs Desktop. Its lanes can be anywhere.

`/pergola off` lets the lanes go, and they carry on by themselves.

<!-- kicker: The page -->
## Read a Lane

Every card has the same two lines in the same place, and nothing on it moves when they change:

| Label | What it says |
|---|---|
| **Win** | What somebody gets once this works, and whether the work is still on it |
| **Now** | Where Claude says it stands, in a few words. A lane with a question shows **Asks** here instead |

The folder beside the name is where the work is, even when the session was opened somewhere else.

Below that is the lane's own line of moves and checks, with the same buttons it has on its Work tab. Start, Done and Continue stay away while Claude is working, and while an agent it left in the background is.

| Button | What it does |
|---|---|
| **Open** | Takes you to that session |
| **Tend** | Sends the lane a note. It reads **Answer** when the lane has asked something |
| **Start fresh** | Starts a new session on the job, when a lane handed off or closed |
| **x** | Takes the lane off and puts it back where it was |

- **Rename a lane** Double-click its name, type another and press Enter. F2 does it from the keyboard. Leave it empty to go back to the session's own name.
- **Move a step** Drag it. The arrow in the gap turns blue where it'll land. A step that's running or finished stays put, and a step can't change lanes. From the keyboard, press the step and use the up and down buttons.
- **Add a step** Press the **+** at the end, or the one that shows between two steps.
- **Remove a step** Press the step, then the trash can.
- **See what a step did** Hover or press a step with an **i** on it. A finished one says what it did, like the worktree it made. A skipped one has a dashed amber edge and says why.

A lane whose session you closed stays, so you can open it or start it fresh. Delete or archive the session and its lane comes off by itself, unless it handed off.

In a narrow panel each lane is an up-and-down list, the same as on its own Work tab, and the ways to tend it are a menu.

![A lane in a narrow panel: its win and where it stands, then its steps as a list](../assets/trellis/pergola-slim@2x.png)

<!-- kicker: What you're after -->
## Follow the Win

The win is what's different for somebody once the work is done, like **No name is readable in a shared screenshot**. It isn't the task.

You rarely have it right in your first message. Each decision you make and each bit of pushback says more about who really decides and what they'd call won, so the win moves with you.

| Mark | What it means |
|---|---|
| **On track** | The work serves the win |
| **Updated** | Something you said moved the win |
| **Iffy** | You pushed back and it isn't settled, or the work drifted |

Hover the mark for a few words on why.

Reading the win takes one small Haiku call for each message you send a lane, and none for the turns in between. Turn off **Follow each lane's win** under `/config` to go without. [What It Costs](tokens.md) has the numbers. Then the card shows the win only when the lane's Claude says one.

<!-- kicker: After a break -->
## Catch Up

Press **More** on a card for what happened while you were away. Each update is a headline with a few short bullets, and the mark in front says what kind it is.

![A lane opened with More: a checkpoint, your own note with the lane's answer, and something shipped, with the filters down the left side](../assets/trellis/pergola-more@2x.png)

| Mark | What it means |
|---|---|
| **Star** | A checkpoint. Claude stopped to say how things stand, or something shipped |
| **Magnifying glass** | What a check came to. Each time one runs it adds its own, so you can look back at an earlier round |
| **Flag** | It hit a snag |
| **Check** | Something went well |
| **Dot** | A work step |
| **Speech bubble** | A note it was sent, from you or the pergola |

The buttons beside the list pick which kinds it shows, with a count on each. Snags and work steps start out hidden, since the lane is already on them. Turn every button off and you see it all.

A push shows up in the words of its commit message, whichever host the repo is on.

The marks come from the words in each update and cost nothing. One that isn't clear gets a dot. The whole of what Claude wrote stays in its own session.

A lane's Claude doesn't always say where it stands, and then **Now** shows what it's running. To have Haiku fill that in, turn on **Sum up what lanes are doing** under `/config`. It makes at most one small call a minute for each job, and it's off until you turn it on.

<!-- kicker: Above the prompt -->
## The Pergola's Bar

The bar above the pergola's prompt has a row for each lane, with its name and a few words on what it's doing or waiting for. **Open** is always there and brings up the Pergola page. When a lane asks something, **Answer** opens its card with the box ready. When one is stopped on a question in its own session, **Go to** takes you there. The **?** opens this page.

<!-- kicker: Leading -->
## Tend a Lane

A lane does better work for somebody who leads it well. [Why It Works This Way](why.md#why-you-tend-a-lane) says why most of these aren't corrections.

Tell the pergola's Claude what's going on in your own words and it picks what to do. Or press **Tend** and pick for yourself. A note holds 600 characters, and the box counts down once you're close. What you type there counts as you saying it in the lane, so a yes is a yes. A note from the pergola's Claude can't approve anything for you.

![A lane with a question and its tray open on Answer](../assets/trellis/pergola-answer@2x.png)

| Kind | What the lane gets |
|---|---|
| **Answer** | What it asked for |
| **Encourage** | Something true it can use when it doubts itself, or did well |
| **Ask** | "Do you know what went wrong?" |
| **Bonk** | A light nudge for a silly slip |
| **Strike** | The rule it knew and broke. The third one hands the job to a fresh lane |
| **Side quest** | A job near what it already knows. It sends a Sonnet and keeps going |
| **Hand off** | It writes the work up and stops |

Every note stays under **More**, where you can watch it land. It says **Sent** until the lane's Claude has it, then **Read**, then what the lane said back. The card shows the same thing until the lane has something newer to say.

Lanes tell the pergola's Claude when they're blocked, done, changing the plan or touching another lane's work. Everything else they say is under **More**, on its card.

Only the pergola's Claude sees the strikes. A lane can say that's not how it went, and the pergola can take one back. They clear when the job is done.

<!-- kicker: Stopping -->
## Hand Off

`/trellis:handoff` works in any session, with or without a pergola. Claude writes down the problem, where it stands and the next move. Trellis adds the branch, the changed files and the line, and saves it in `~/.claude/trellis/handoffs`.

**Start fresh** gives the job to a new session in the same folder, with the same permission mode. It runs in the background with nobody there, and its card has the command that opens it in a terminal. After a third strike it starts by itself, once per job. The folder has to be one you've trusted in Claude Code.
