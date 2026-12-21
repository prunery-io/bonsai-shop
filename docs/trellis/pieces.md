# Pieces

When the work is really several separate changes, split it into pieces and let up to four background agents take them at the same time.

<!-- kicker: The idea -->
## How Pieces Work

Each piece is its own background agent with its own prompt. It's told which **lanes** belong to it, like Backend or UX, keeping it out of the files the other pieces own. A piece does its part, runs its own checks, and reports back.

Pieces that share a lane take turns, keeping two agents from editing the same part of the repo together. The checks under **Then** wait until every piece is in, then run once on the combined work.

You can also just ask. When you give Claude several things at once, it can split them into pieces itself with its `split` tool.

<!-- kicker: Setting it up -->
## Splitting the Work

In the **Work** box, write the first part, then press **Lanes** to pick which lanes it touches. Press **Add lane** to line it up as a piece, and repeat for each part. When they're all lined up, press **Start lanes**.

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

Trellis places a file in its lanes from the paths in `lanes/lanes.json`, and a repo can tune that. See [Commands and Files](reference.md#lanes).

<!-- kicker: While they run -->
## Reading the Queue

With pieces running, the top card reads **Pieces** and counts what each is doing. Each piece gets a lettered row in the queue, with its lanes and prompt under the name and its own checks tucked in beneath it. The main-line checks sit at the bottom under **Then**.

![The queue with pieces A, B and C, each with its own check under it](../assets/trellis/pieces-queue@2x.png)

A piece's status says why it's in the state it's in:

- **Running** Its agent is working.
- **Waits on A** It starts once A is in because they share a lane.
- **Waiting on you** It stopped where you told it to, and its report says how far it got. Press **Continue** on the row, or on the top card to continue every held piece at once.
- **Failed** Its agent hit an error. Press **Retry**.

The hand button on a piece that hasn't started is **Pause before**, the same as on a check: the piece waits for you before its agent starts. The trash button removes a waiting piece along with its checks.

![The top card in the Pieces stage, with Continue](../assets/trellis/pieces-standing@2x.png)

<!-- kicker: Moving checks around -->
## Sending Checks to a Piece

New checks go to **Then** unless you pick a piece. When you click a piece's name, it says **New checks go here**, and the Add a check heading shows that piece's letter. Anything you add, typed or from a toolkit, joins that piece's own checks. Click the name again to go back to Then.

![Piece B picked, saying New checks go here](../assets/trellis/piece-picked@2x.png)

Dragging does the same for a check that's already lined up. Drag it by its number onto a piece to send it there, or onto **Then** to run it after the pieces. A piece that's finished stops taking checks.

<!-- qa -->
## Questions

**How many pieces can I run?**

Four at most. Pieces that share a lane run one after another: four Backend pieces take turns.

**Where do the pieces' reports go?**

Each piece's report shows on its row. Once every piece is in, the first check under Then gets every piece's report.

**Can I add a check to a piece that's already running?**

Yes. A check added mid-run still gets picked up because a piece's agent asks for its next check when it finishes the last one.
