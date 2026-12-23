# Work, Moves and Checks

The Work tab is home base: where the work stands, what to do next, and the line of moves and checks that runs around it.

<!-- kicker: How it moves -->
## Work, Then Checks, Then Done

A session moves through three stages. **Work** is Claude making the change. **Checks** is the line running, one step per turn, in order. **Done** is every step finished.

Work ends one of two ways: Claude calls the `done` tool when it finishes, or you press **Done** yourself. The line starts when that turn ends. Send a new prompt after everything finishes and the work reopens, with the steps reset to run again. A branch or worktree made before the work stays as it is.

<!-- demo: done -->
```text
> Fix the recipe scaler so it stops rounding twice

  Edited src/recipes/scale.ts
  Ran npm test
  Trellis done

Fixed: the scaler rounded each ingredient and then the total. It rounds once at the end now. Tests pass. Work marked done, and the checks run when this turn ends.
```

<!-- kicker: Two kinds of step -->
## Moves and Checks

Everything in the queue is a move or a check. A **check** reviews the work and ends with a verdict: a review pass, the gates, a montage. It can fix what it finds on the way. A **move** just does its thing: a fix, a commit, a push.

The checks above a move are its checks, back to the move before it. In the queue below, housekeeping, the gates and the security pass belong to Commit, and the montage belongs to Open PR. A move waits for its checks. When one of them finds a problem, the move doesn't run until you say how to handle it.

![The queue: a finished worktree, the work running, three checks tied to Commit, and a montage tied to Open PR with a review due after it](../assets/trellis/queue@2x.png)

The work has a row of its own. **New branch**, **New worktree** and **Sync** go above it and run first when you start the work from the Work box. Everything else goes below it. Once the work has started, nothing more can go ahead of it.

<!-- kicker: The top card -->
## Where It Stands

The card at the top of the tab always says what stage you're in, what's happening, and the one or two buttons that move things along. The bar under it has a segment for the work and one for each step.

![The top card in the Work stage, with Start now and Done, run the line](../assets/trellis/standing-work@2x.png)

Before the line runs, you get two buttons:

- **Start now** Runs the line right away, without waiting for Claude to finish the turn.
- **Done, run the line** Marks the work done. The line starts when Claude's turn ends.

While a step runs, the card names it and offers **Pause** and **Skip**. Pause stops the line before the next step, while Skip drops the running one and moves on. Only checks are counted, so **Check 2 of 3** is the second check, however many moves are around it. A move goes by its own name, like **Commit** and **Running**.

![The top card on check 2 of 3, with Pause and Skip](../assets/trellis/running-standing@2x.png)

When the line stops for you, the card turns amber and says why, with **Continue** to carry on.

![The top card waiting at Commit, with Continue](../assets/trellis/paused@2x.png)

| What the card says | Why | What to press |
|---|---|---|
| Held before a step | That step has **Pause before** on | **Continue** |
| Paused before a step | You pressed Pause | **Continue** |
| A step is waiting to be marked done | A prompt step finished its turn, but Claude hasn't called it done | **Next step** |
| A step needs its blanks filled | The step has a `{blank}` nobody filled in yet | Fill it in on the row |
| A check found a problem | One of the next move's checks found something it couldn't fix | **Fix and recheck** or **Run anyway** |
| Check failed | The step hit an error | **Retry** |
| Check stopped | The step was interrupted | **Continue** |
| Done | Every step finished | **Run again** to repeat them |

<!-- kicker: Telling Claude what to do -->
## The Work Box

Type what needs doing in **What needs doing** and press **Start**. It reaches Claude as your next prompt, in plain words or as a slash command. Moves lined up above the work run first, then the work goes out.

**Add lane** and **Lanes** split the work into pieces that run side by side, covered in [Pieces](pieces.md).

<!-- kicker: The line -->
## Reading the Queue

A queue holds up to 16 steps. Each row reads left to right:

- **Marker** A check is round with its number, and a move is square with its icon. Grab it to drag the step somewhere else. A line joins each check to the move it belongs to.
- **Name and text** The speech bubble icon means it goes to Claude as a prompt. The `>_` icon means it runs as a slash command.
- **Status** Where the step stands, in the table below.
- **Buttons** The same slots on every row, in the same places, and nothing jumps around as the line moves.

![The queue mid-run: housekeeping passed, the gates running with Mark done, Commit waiting on two checks](../assets/trellis/running-queue@2x.png)

| Status | What it means |
|---|---|
| After 2 checks | A move waiting on its checks |
| After Commit | A move waiting on the move before it |
| Running, Done, Failed, Skipped | How the step itself went |
| Passed | The check came back clean, or fixed what it found |
| Found | The check found something it couldn't fix. What it found shows under its name |
| Blocked | A move whose checks found something |
| Fixed | A finding that went to Fix and recheck |
| Ran anyway | A finding you let through |

| Button | What it does |
|---|---|
| Montage format (GIF icon) | Only on a Create montage check. Each press cycles a GIF slideshow, a captioned video, or pictures only. Every montage also keeps a PDF |
| Pause before (hand icon) | Stops the line before this step and waits for you. Amber means it's on |
| Up and down | Move the step one spot. They're the keyboard way to do what dragging does |
| Trash | Remove the step |
| Mark done | Replaces the buttons while a step runs. Press it when you're happy with what Claude did |

Only a waiting step can move. A running or finished one stays put. **Clear all** empties the queue and only shows before the line starts.

<!-- kicker: Something turned up -->
## When a Check Finds Something

Each check ends with a verdict: it passed, or it found something it couldn't fix. A finding doesn't stop the line on the spot. The rest of that move's checks still run, so you see everything at once. Then the line stops in front of the move, which reads **Blocked**.

![Security pass marked Found, with the leak it found, and Commit marked Blocked](../assets/trellis/blocked-queue@2x.png)

The top card gives you two ways on:

![The top card saying Security pass found a problem, with Fix and recheck and Run anyway](../assets/trellis/blocked-standing@2x.png)

- **Fix and recheck** Adds a Fix with what was found already filled in, then the same check again, marked **Recheck**. The move runs once the recheck comes back clean.
- **Run anyway** Runs the move and keeps the finding on its check, marked **Ran anyway**.

![After Fix and recheck: the finding marked Fixed, a Fix running with the finding filled in, and Security pass waiting to recheck](../assets/trellis/recheck-queue@2x.png)

A check with no move after it still shows what it found and holds nothing up.

<!-- kicker: Lining things up -->
## Adding a Step

Steps that are due show up in the line by themselves, dashed, right where they'd run. Each one says why it's there, like **Due · Backend changed** or **Before Open PR**. Press it to add it, or press the **x** to turn it away. It stays away until there's new work or a new reason.

![Durability pass waiting in the line above Commit, dashed, because Backend changed](../assets/trellis/add-row@2x.png)

At most two show at once, and never one you've already lined up.

For anything else, pick the spot first:

- **At the end** Press **Add** under the last row.
- **Between two rows** Hover the gap and press the **+**.
- **From the keyboard** Press **A** on any button of a waiting row to add just above it.

**Add here** marks the spot in the line, and a sheet opens at the bottom of the panel. It starts on **Passes**, a card for each of the five reviewers and one for the montage. What that spot calls for comes first, lit up and with the reason. Each toolkit has a tab beside it, and the ones that don't fit go in a **More** menu. The line stays where it is. Every other spot shows its **+** while the sheet is open, so you can press one to move there instead.

![The add sheet open for the spot above Commit, on the Passes tab, with a tab for each toolkit and Write your own in the footer](../assets/trellis/add-all@2x.png)

Type in **Filter** to search every toolkit by name. The arrow keys walk the list, Enter adds the pick, and Escape closes the sheet. A step that's already above says **Ran above**, and you can add it again. Running housekeeping a second time after a fix is a normal thing to want.

**Write your own** in the sheet's footer takes a prompt or a `/command` instead. What you write goes in as a check.

**Add defaults** above the queue lines up a toolkit's starter set in one press. [Toolkits](toolkits.md) covers changing that set and making your own.

<!-- kicker: Your words -->
## Blanks and Your Own Prompts

A step written with a `{blank}` in it, like `Fix this: {problem}`, shows a **Fill in** box. Fill it in and press **Set** before the step's turn comes. If you don't, the line stops there and waits.

![Fix with its problem being filled in](../assets/trellis/blank@2x.png)

Words you wrote show in blue in the queue, whether they fill a blank or make up the whole prompt. Press them to change them while the step is still waiting. A toolkit's own wording stays as the toolkit has it.

![A prompt of your own open to edit, with Cancel and Save](../assets/trellis/own-words@2x.png)

<!-- kicker: Branch to pull request -->
## Git Moves

The Code toolkit carries the everyday git steps. None of them is in the starter set, so add the ones you want.

| Step | When it runs | What it does |
|---|---|---|
| New branch | Before the work | Creates a branch named after the work and switches to it |
| New worktree | Before the work | Makes a second checkout beside the repo on its own branch, and does the work there |
| Sync | Before the work | Brings the branch up to date with its base, and stops on conflicts |
| Commit | After the work | Commits only the files the work changed, in your voice, or the repo's when it has rules of its own |
| Push | After the work | Pushes the branch, never with force |
| Open PR | After the work | Opens a pull request on GitHub or a merge request on GitLab, in the same voice |
| PR status | A check | Reports on the pull request's checks and reviews |

Commit, Push and Open PR arrive with **Pause before** already on. Nothing gets committed or leaves your machine until you press Continue. If one doesn't go through, like a commit a hook refuses, the line stops there and says why.

The voice comes from the first of these that has something to say: the repo's own rules, your `CLAUDE.md` and any voice file it points to, how recent commits read, then the Brief tone from Shears. `/trellis:commit`, `/trellis:open-pr` and `/trellis:pr-status` do the same jobs outside the queue.

GitHub needs `gh` and GitLab needs `glab`, signed in. Anywhere else, Open PR gives you the link with the title and description ready to paste.

<!-- kicker: What is this thing -->
## Hover for a Card

Hold the pointer over a step in the queue, a row in a toolkit, a skill or a pass for a second. A card explains what it is, what it does, and what people use it for. Tabbing to it and waiting does the same. The card stays open while you move onto it to read.

![The hover card for Housekeeping pass](../assets/trellis/explain@2x.png)

<!-- qa -->
## Questions

**What's the difference between a prompt step and a command step?**

A command step is done when its turn ends, and a command check that ends clean has passed. A prompt step stays open until Claude marks it done or you press **Mark done** or **Next step**, because plain words don't always finish in one turn.

**Can I add steps while the line is running?**

Yes, anywhere below the step that's running. Add one after the line is done and it runs on its own.

**What if the recheck finds something again?**

The move is blocked again, and you get the same two buttons.

**What happens if I double-click a button?**

Nothing extra. Trellis ignores a press made against a line that has already moved on: one double-click never finishes two checks.
