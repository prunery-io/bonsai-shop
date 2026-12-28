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

The checks above a move are its checks, back to the move before it. In the queue below, the security pass and housekeeping belong to Commit, and the montage belongs to Open PR. A move waits for its checks. When one of them finds a problem, the move doesn't run until you say how to handle it.

![The queue: a finished worktree, the work running, two checks tied to Commit, and a montage and a review that is due in front of Open PR](../assets/trellis/queue@2x.png)

The work has a row of its own. **New branch**, **New worktree** and **Sync** go above it and run first when you start the work from the Work box. Everything else goes below it. Once the work has started, nothing more can go ahead of it.

<!-- kicker: The top card -->
## Where It Stands

The card at the top of the tab always says what stage you're in, what's happening, and the one or two buttons that move things along. The bar under it has a segment for the work and one for each step. A check with a question for you stays unlit until you choose.

![The top card in the Work stage, with Done, run the line](../assets/trellis/standing-work@2x.png)

While Claude works there's nothing to press, because Claude says when the work is finished. If its turn ends and it hasn't, press **Done, run the line**. When Claude says there's more to do, such as a build still running, the pergola shows **Not finished** and takes that button away. The session's own Work tab keeps it. With steps lined up and no work yet, **Start now** runs them on what's already changed in the folder.

While a step runs, the card names it and offers **Pause** and **Skip**. Pause stops the line before the next step, while Skip drops the running one and moves on. The count skips moves: **Check 2 of 3** is the second check, however many moves are around it. A move goes by its own name, like **Commit** and **Running**.

![The top card on check 2 of 3, with Pause and Skip](../assets/trellis/running-standing@2x.png)

When the line stops for you, the card turns amber and says why, with **Continue** to carry on.

![The top card waiting at Commit, with Continue](../assets/trellis/paused@2x.png)

| What the card says | Why | What to press |
|---|---|---|
| Claude says it's done | The work looks finished, and the reviewers wait for you to pick | Untick what you don't want, then **Run these** |
| Held before a step | That step has **Pause before** on | **Continue** |
| Paused before a step | You pressed Pause | **Continue** |
| Paused near your limit | The next step usually takes more of your plan's limit than you have left, or the 5-hour or weekly limit is down to its last 2%. Only with [Quota](../quota/index.md#with-trellis) installed | **Continue** to go ahead now, or once the limit resets |
| Claude has a question, or Not committed yet | It asked you something partway through a step, or stopped short of the commit | Answer it in the session, or **Next step** to move on |
| A step needs its blanks filled | The step has a `{blank}` nobody filled in yet | Fill it in on the row |
| A check needs you | It has a question it can't settle by itself | **Fix and recheck** or **Move on anyway** |
| A step failed | It hit an error, or a move like Commit didn't go through. One that goes through later, by hand or from another session, clears by itself | **Retry** |
| A step stopped | The step was interrupted | **Continue** |
| Paused, after you stopped Claude | Claude had already marked that step done, and the next one waits for you | **Continue** |
| Done | Every step finished | **Run again** to repeat them |

<!-- kicker: The right folder -->
## Where the Checks Run

A session opened in one folder can do its work in another, like a worktree or a second repo. Trellis keeps track of which checkout the work changed. The checks and the commit run there, and the top card names the folder when it isn't the one you opened.

When the work touched more than one checkout, Trellis takes the one Claude edited, or else the one it ran the most commands in. An edit Claude makes through a command or a script counts too, and another session changing the same checkout doesn't. Folders made for trying things out don't count. If Claude edited files in another one too, **Pick reviews** names it as left out.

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

![The queue mid-run: the security pass running, and Commit waiting on two checks](../assets/trellis/running-queue@2x.png)

| Status | What it means |
|---|---|
| After 2 checks | A move waiting on its checks |
| After Commit | A move waiting on the move before it |
| Running, Done, Failed, Skipped | How the step itself went |
| Passed | The check came back clean, or fixed what it found |
| Needs you | The check has a question it can't settle without you. The question is on the card |
| Being fixed | Claude is on it, because you answered in your own words |
| Blocked | A move behind a check that needs you |
| Fixed | A question that went to Fix and recheck, or that Claude settled when you asked |
| Moved on | One you let through |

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

Checks nearly always turn something up, and they fix it as they go. That's a pass, and what they fixed is in the note. When something is left that takes your decision, the line stops there with the question. Nothing after it runs until you choose. The question is on the lane's card, and what every check came to is under **More**, in its **Findings**.

![A lane whose reviews have a question, with its findings open and Fix and recheck and Move on anyway under them](../assets/trellis/pergola-found@2x.png)

You have two ways on:

- **Fix and recheck** Adds a Fix with what was found already filled in, then the same check again, marked **Recheck**. The line goes on once the recheck comes back clean.
- **Move on anyway** Leaves it as it is and goes on. What it found stays on its check, marked **Moved on**.

![After Fix and recheck: the finding marked Fixed, a Fix running with the finding filled in, and Security pass waiting to recheck](../assets/trellis/recheck-queue@2x.png)

In a terminal, `/trellis fix` and `/trellis anyway` do the same.

Or answer in your own words, in the session or with **Tend**. The checks turn blue while it works and green when it's done, and the line waits for you to press **Continue**. Nothing checks those again by itself.

![The same lane with its reviews in blue while Claude works on them](../assets/trellis/pergola-fixing@2x.png)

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
