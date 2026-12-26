# The Pergola

One session looks after up to four others. They're all on one page, and you stop jumping between them.

![The Pergola page with four lanes: one has a question, one is running, one needs approval and one has handed off](../assets/trellis/pergola@2x.png)

<!-- kicker: Starting -->
## Raise One

Run `/pergola` in a session on Claude Desktop to make that session the pergola. Then run `/trellis` in any other session, on any project, and it goes under the pergola as a **lane**. The **Pergola** tab also lists the other sessions on this computer that have Trellis, by name, folder and where each one runs: Desktop, a terminal or the background. You can add one from there.

A session in a terminal can be a lane too. Only the pergola itself needs Desktop.

`/pergola off` lets the lanes go, and they carry on by themselves.

<!-- kicker: The page -->
## Read a Lane

Each card shows what the lane is after, under **Win**, and the last thing it said. Below that is its own line of moves and checks, with the same buttons it has on its Work tab.

| Button | What it does |
|---|---|
| **Open** | Takes you to that session |
| **Tend** | Sends the lane a note. It reads **Answer** when the lane has asked something |
| **Start fresh** | Starts a new session on the job, when a lane handed off or closed |
| **x** | Takes the lane off and puts it back where it was |

- **Move a step** Drag it. The arrow in the gap turns blue where it'll land. A step that's running or finished stays put, and a step can't change lanes. From the keyboard, press the step and use the up and down buttons.
- **Add a step** Press the **+** at the end, or the one that shows between two steps.
- **Remove a step** Press the step, then the trash can.

In a narrow panel each lane is an up-and-down list, the same as on its own Work tab.

![A lane in a narrow panel, as a list: Work running, then Accessibility, then Commit with its pause](../assets/trellis/pergola-slim@2x.png)

The bar above the pergola's prompt has a row for each lane, with its name and where it stands. **Open** is always there and brings up the Pergola page. When a lane asks something, **Answer** opens its card with the box ready. When one is stopped on a question in its own session, **Go to** takes you there. The **?** opens this page.

<!-- kicker: Leading -->
## Tend a Lane

Tell the pergola's Claude what's going on in your own words and it picks what to do. Or press **Tend** and pick for yourself. A note holds 600 characters, and the box counts down once you're close.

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

Lanes speak up when they're blocked, done, changing the plan or touching another lane's work. They stay quiet the rest of the time.

Only the pergola's Claude sees the strikes. A lane can say that's not how it went, and the pergola can take one back. They clear when the job is done.

<!-- kicker: Stopping -->
## Hand Off

`/trellis:handoff` works in any session, with or without a pergola. Claude writes down the problem, where it stands and the next move. Trellis adds the branch, the changed files and the line, and saves it in `~/.claude/trellis/handoffs`.

**Start fresh** gives the job to a new session in the same folder, with the same permission mode. It runs in the background with nobody there, and its card has the command that opens it in a terminal. After a third strike it starts by itself, once per job. The folder has to be one you've trusted in Claude Code.
