# Work and Checks

The Checks tab is home base: where the work stands, what to do next, and the checks that run once the work is done.

<!-- kicker: How it moves -->
## Work, Then Checks, Then Done

A session moves through three stages. **Work** is Claude making the change. **Checks** is the queue running, one check per turn, in order. **Done** is every check finished.

Work ends one of two ways: Claude calls the `done` tool when it finishes, or you press **Done** yourself. The checks start when that turn ends. Send a new prompt after the checks finish and the work reopens, with every check reset to run again.

<!-- demo: done -->
```text
> Fix the recipe scaler so it stops rounding twice

  Edited src/recipes/scale.ts
  Ran npm test
  Trellis done

Fixed: the scaler rounded each ingredient and then the total. It rounds once at the end now. Tests pass. Work marked done, and the checks run when this turn ends.
```

<!-- kicker: The top card -->
## Where It Stands

The card at the top of the tab always says what stage you're in, what's happening, and the one or two buttons that move things along. With a segment for the work and one per check, the bar under it shows progress at a glance.

![The top card in the Work stage, with Start now and Done, run checks](../assets/trellis/standing-work@2x.png)

Before the checks run, you get two buttons:

- **Start now** Runs the checks right away, without waiting for Claude to finish the turn.
- **Done, run checks** Marks the work done. The checks start when Claude's turn ends.

While a check runs, the card names it and offers **Pause** and **Skip**. Pause stops the line before the next check. Skip drops the running one and moves on.

![The top card on check 2 of 3, with Pause and Skip](../assets/trellis/running-standing@2x.png)

When the line stops for you, the card turns amber and says why, with **Continue** to carry on.

![The top card paused before the Montage check, with Continue](../assets/trellis/paused@2x.png)

| What the card says | Why | What to press |
|---|---|---|
| Paused before a check | You pressed Pause, or that check has **Pause before** on | **Continue** |
| A check is waiting to be marked done | A prompt check finished its turn, but Claude hasn't called it done | **Next check** |
| A check needs its blanks filled | The check has a `{blank}` nobody filled in yet | Fill it in on the row |
| Check failed | The check hit an error | **Retry** |
| Check stopped | The check was interrupted | **Continue** |
| Done | Every check finished | **Run again** to repeat them |

<!-- kicker: Telling Claude what to do -->
## The Work Box

Type what needs doing in **What needs doing** and press **Start**. It reaches Claude as your next prompt, in plain words or as a slash command. **Add lane** and **Lanes** split the work into pieces that run side by side, covered in [Pieces](pieces.md).

<!-- kicker: The line -->
## The Queue

Every check you've lined up, in the order it runs. A queue holds up to 16.

![The queue with three checks: Run the gates, Fix with a blank to fill in, and Montage with Pause before on](../assets/trellis/queue@2x.png)

Each row reads left to right:

- **Number** Its place in line. Grab it to drag the check somewhere else. Once a check runs, the number turns into a spinner, then a check mark.
- **Name and text** The speech bubble icon means it goes to Claude as a prompt. The `>_` icon means it runs as a slash command.
- **Status** Running, Done, Failed or Skipped. Empty while it waits.
- **Buttons** The same slots on every row, in the same places, and nothing jumps around as the line moves.

| Button | What it does |
|---|---|
| Montage format (GIF icon) | Only on a Montage check. Each press cycles a GIF slideshow, a captioned video, or pictures only. Every montage also keeps a PDF |
| Pause before (hand icon) | Stops the line before this check and waits for you. Amber means it's on |
| Up and down | Move the check one spot. They're the keyboard way to do what dragging does |
| Trash | Remove the check |
| Mark done | Replaces the buttons while a prompt check runs. Press it when you're happy with what Claude did |

Only a waiting check can move. A running or finished one stays put.

**Blanks.** A check written with a `{blank}` in it, like `Fix this: {problem}`, shows a **Fill in** field under it. Fill it in and press **Set** before the check's turn comes. If you don't, the line stops there and waits.

**Clear all** empties the queue. It only shows before the checks start.

![The queue mid-run: the first check done, Fix running with Mark done, Montage waiting](../assets/trellis/running-queue@2x.png)

<!-- kicker: Lining things up -->
## Adding a Check

Under **Add a check**, write a check in plain words or as a `/command` and press **Add check**. You can also press Cmd+Enter on a Mac or Ctrl+Enter elsewhere. Put a word in curly braces to leave a blank for later.

![Add a check, with the Code toolkit's moves as chips underneath](../assets/trellis/add-check@2x.png)

Under that, **From a toolkit** lists ready-made checks. Pick a toolkit, then press a chip to add that check. A chip with a check mark is already in the queue, and one ending in `…` has a blank to fill in. **Add defaults** adds the toolkit's starter set in one press. [Toolkits](toolkits.md) covers making your own.

The Code toolkit carries the everyday git moves too: **New branch**, **Sync**, **Commit**, **Push**, **Open PR** and **PR status**. Commit, Push and Open PR arrive with Pause before already on. Nothing leaves your machine until you press Continue.

<!-- kicker: What is this thing -->
## Hover for a Card

Hold the pointer over a check, a toolkit chip, a skill or a step for a second. A card explains what it is, what it does, and what people use it for. Tabbing to it and waiting does the same. The card stays open while you move onto it to read.

![The hover card for Housekeeping pass](../assets/trellis/explain@2x.png)

<!-- qa -->
## Questions

**What's the difference between a prompt check and a command check?**

A command check is done when its turn ends. A prompt check stays open until Claude marks it done or you press **Mark done** or **Next check**, because plain words don't always finish in one turn.

**Can I add checks while the work is running?**

Yes. A check added mid-run lands at the end of the queue and runs in its turn. Add one after the line is done and it runs on its own.

**What happens if I double-click a button?**

Nothing extra. Trellis ignores a press made against a line that has already moved on: one double-click never finishes two checks.
