# Work, Moves and Checks

The Work tab is home base: where the work stands, what to do next, and the line of moves and checks that runs around it.

<!-- kicker: How it moves -->
## Work, Then Checks, Then Done

A session moves through three stages. **Work** is Claude making the change. **Checks** is the line running, one step per turn, in order. **Done** is every step finished.

Work ends one of two ways: Claude calls the `done` tool when it finishes, or you press **Done** yourself. If Claude's turn ends on changed files and it hasn't said, Trellis asks it once whether the work is finished. The line starts when that turn ends. Send a new prompt after everything finishes and the work reopens, with the steps reset to run again. A branch or worktree made before the work stays as it is.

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

The card at the top of the tab always says what stage you're in, what's happening, and the one or two buttons that move things along. The bar under it has a segment for the work and one for each step. A check that found a problem turns its segment red.

![The top card in the Work stage, with Done, run the line](../assets/trellis/standing-work@2x.png)

While Claude works there's nothing to press, because Claude says when the work is finished. If its turn ends and it hasn't, press **Done, run the line**. With steps lined up and no work yet, **Start now** runs them on what's already changed in the folder.

While a step runs, the card names it and offers **Pause** and **Skip**. Pause stops the line before the next step, while Skip drops the running one and moves on. The count skips moves: **Check 2 of 3** is the second check, however many moves are around it. A move goes by its own name, like **Commit** and **Running**.

![The top card on check 2 of 3, with Pause and Skip](../assets/trellis/running-standing@2x.png)

When the line stops for you, the card turns amber and says why, with **Continue** to carry on.

![The top card waiting at Commit, with Continue](../assets/trellis/paused@2x.png)

| What the card says | Why | What to press |
|---|---|---|
| Held before a step | That step has **Pause before** on | **Continue** |
| Paused before a step | You pressed Pause | **Continue** |
| Paused near your limit | The next step usually takes more of your plan's limit than you have left, or the 5-hour or weekly limit is down to its last 2%. Only with [Quota](../quota/index.md#with-trellis) installed | **Continue** to go ahead now, or once the limit resets |
| Claude has a question, or Not committed yet | It asked you something partway through a step, or stopped short of the commit | Answer it in the session, or **Next step** to move on |
| A step needs its blanks filled | The step has a `{blank}` nobody filled in yet | Fill it in on the row |
| A check found a problem | One of the next move's checks found something it couldn't fix | **Fix and recheck** or **Run anyway** |
| A step failed | It hit an error, or a move like Commit didn't go through | **Retry** |
| A step stopped | The step was interrupted | **Continue** |
| Paused, after you stopped Claude | Claude had already marked that step done, and the next one waits for you | **Continue** |
| Done | Every step finished | **Run again** to repeat them |

<!-- kicker: The right folder -->
## Where the Checks Run

A session opened in one folder can do its work in another, like a worktree or a second repo. Trellis keeps track of which checkout the work changed. The checks and the commit run there, and the top card names the folder when it isn't the one you opened.

When the work touched more than one checkout, Trellis takes the one Claude edited, or else the one it ran the most commands in. Folders made for trying things out don't count. If Claude edited files in another one too, **Pick reviews** names it as left out.

While a step runs, Trellis refuses Claude's edits in the other checkouts it knows about, including the one you opened. A shell command gets the same check from what it says. A script that writes somewhere else without naming the place can get past it.

<!-- kicker: Telling Claude what to do -->
## The Work Box

Type what needs doing in **What needs doing** and press **Start**. It reaches Claude as your next prompt, in plain words or as a slash command. Moves lined up above the work run first, then the work goes out.

**Add lane** and **Lanes** split the work into pieces that run side by side, covered in [Pieces](pieces.md). [Adding Steps](adding.md) covers putting moves and checks around the work.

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
| Mark done | On a step that's still open once Claude's turn is over. Press it when you're happy with what Claude did |

Only a waiting step can move, while a running or finished one stays put. **Clear all** empties the queue and only shows before the line starts.

<!-- kicker: Something turned up -->
## When a Check Finds Something

Each check ends with a verdict: it passed, or it found something it couldn't fix. A finding doesn't stop the line on the spot. The rest of that move's checks run first, then the line stops in front of the move, which reads **Blocked**, and you see everything they found at once.

![Security pass marked Found, with the leak it found, and Commit marked Blocked](../assets/trellis/blocked-queue@2x.png)

The top card gives you two ways on:

![The top card saying Security pass found a problem, with Fix and recheck and Run anyway](../assets/trellis/blocked-standing@2x.png)

- **Fix and recheck** Adds a Fix with what was found already filled in, then the same check again, marked **Recheck**. The move runs once the recheck comes back clean.
- **Run anyway** Runs the move and keeps the finding on its check, marked **Ran anyway**.

![After Fix and recheck: the finding marked Fixed, a Fix running with the finding filled in, and Security pass waiting to recheck](../assets/trellis/recheck-queue@2x.png)

A check with no move after it still shows what it found and holds nothing up.

A move can fail too. When a commit or a pull request doesn't go through, the line stops on it and the card says why, with **Retry**. Nothing after it runs.

<!-- kicker: What is this thing -->
## Hover for a Card

Hold the pointer over a step in the queue, a row in a toolkit, a skill or a pass for a second and a half. A card explains what it is, what it does, and what people use it for. Tabbing to it and waiting does the same. The card stays open while you move onto it to read.

![The hover card for Housekeeping pass](../assets/trellis/explain@2x.png)

<!-- qa -->
## Questions

**Can I talk to Claude while the checks run?**

Yes. What you type gets its own answer, and only a check's own turn can finish it.

**What's the difference between a prompt step and a command step?**

A command step is done when its turn ends, and a command check that ends clean has passed. A prompt step is done when Claude says so or its turn ends, unless Claude ended on a question. Then it waits for your answer. `/trellis:commit` and `/trellis:open-pr` work like a prompt step, and a commit step also waits when there's no new commit.

**What happens to the line when I close the session?**

It's saved. Resume the session and the line is back where it was. A step that was cut off waits for **Continue**.

**Can I add steps while the line is running?**

Yes, anywhere below the step that's running. Add one after the line is done and it runs on its own.

**What if the recheck finds something again?**

The move is blocked again, and you get the same two buttons.

**What happens if I double-click a button?**

Nothing extra. Trellis ignores a press made against a line that has already moved on: one double-click never finishes two checks.
