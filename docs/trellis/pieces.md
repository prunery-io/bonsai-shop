# Pieces

When the work is really several separate changes, split it into pieces and let up to four background agents take them at the same time.

<!-- kicker: The idea -->
## How Pieces Work

Each piece is its own background agent with its own prompt. It's told which **lanes** belong to it, like Backend or UX, keeping it out of the files the other pieces own. A piece does its part, runs its own moves and checks, and reports back.

Pieces that share a lane take turns, keeping two agents from editing the same part of the repo together. The steps under **Then** wait until every piece is in, then run once on the combined work.

You can also just ask: when you give Claude several things at once, it can split them into pieces itself with its `split` tool. It leaves alone any lanes you've already lined up.

<!-- kicker: Setting it up -->
## Splitting the Work

In the **Work** box, write the first part, then press **Lanes** to pick which lanes it touches. Press **Add lane** to line it up as a piece, and repeat for each part. When they're all lined up, press **Start lanes**. With only one lined up, there's nothing to split, so it runs in the conversation like any other work.

![The Work box with Lanes open and Backend picked](../assets/trellis/lanes@2x.png)

| Lane | Usually covers |
|---|---|
| Define | Tickets, specs and decisions |
| UX | Design tokens, styles, copy and icons |
| Frontend | Components, pages and client code |
| Backend | Services, APIs and jobs |
| Data | Schema, migrations and queries |
| Infra/DevOps | CI, containers and deploy config |
| Tests/QA | Tests, fixtures and QA plans |
| Docs | READMEs, guides and reference docs |

Trellis places each file in one lane by its path, and a repo can set its own. See [Commands and Files](reference.md#lanes).

<!-- kicker: While they run -->
## Reading the Queue

With pieces running, the top card reads **Pieces** and counts what each is doing. Each piece gets a lettered row in the queue, with its lanes and prompt under the name and its own steps tucked in beneath it. The main line sits at the bottom under **Then**.

![The queue with pieces A, B and C, each with its own check and an Add under it, then the gates and Commit under Then](../assets/trellis/pieces-queue@2x.png)

A piece's status says why it's in the state it's in:

- **Running** Its agent is working. The line under its name says what it's doing now and when it was last heard from, and so does the bar above the prompt.
- **Waits on A** It starts once A is in because they share a lane.
- **Waiting on you** It stopped where you told it to, and its report says how far it got. Press **Continue** on the row, or on the top card to continue every held piece at once.
- **Near your limit** Its next check wouldn't fit in what's left of your plan's limit alongside the other pieces. Press **Continue** to run it anyway, or once the limit resets. Only with [Quota](../quota/index.md#with-trellis) installed.
- **Failed** Its agent hit an error. Press **Retry**.

The hand button on a piece that hasn't started is **Pause before**, the same as on a step: the piece waits for you before its agent starts. The trash button removes a waiting piece along with its steps.

Steps lined up before the work, like New worktree, run first. The pieces start once those are done, and each one hears what they did. If one doesn't go through, the pieces wait for you.

![The top card in the Pieces stage, with Continue](../assets/trellis/pieces-standing@2x.png)

When a piece's check finds something it can't fix, the piece stops in front of its next move and shows **Waiting on you**, with the finding in its report. **Continue** on a piece runs that move anyway. To have the finding fixed first, add a **Fix** above that move and the check again under it, then press Continue.

<!-- kicker: Moving steps around -->
## Giving a Piece Its Own Steps

Each piece ends with its own **Add**, which puts a move or check on that piece. The **Add** under **Then** puts one after all of them. It's the same sheet as anywhere else in the queue, covered in [Adding Steps](adding.md#adding-a-step).

**Add defaults** goes to Then unless you pick a piece. Click a piece's name and it says **Defaults go here**. Click it again to go back to Then.

![Piece B picked, saying Defaults go here](../assets/trellis/piece-picked@2x.png)

To move a step that's already lined up, drag it by its marker onto a piece, or onto **Then** to run it after the pieces. A piece that's finished stops taking steps.

<!-- qa -->
## Questions

**How many pieces can I run?**

Four at most. Pieces that share a lane run one after another: four Backend pieces take turns.

**Where do the pieces' reports go?**

Each piece's report shows on its row. Once all the pieces are in, the first step under Then gets their reports.

**Can I add a step to a piece that's already running?**

Yes. A step added mid-run still gets picked up because a piece's agent asks for its next one when it finishes the last.
