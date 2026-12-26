# Adding Steps

Put a move or a check wherever you want it in the queue, write your own, or line up the git steps that end in a pull request.

<!-- kicker: Lining things up -->
## Adding a Step

Steps that are due show up in the line by themselves, dashed, right where they'd run. Each one says why it's there, like **Due · Backend changed** or **Before Open PR**. Press it to add it, or press the **x** to turn it away. It stays away until there's new work or a new reason.

![Durability pass waiting in the line above Commit, dashed, because Backend changed](../assets/trellis/add-row@2x.png)

At most two show at once, and never one you've already lined up.

For anything else, pick the spot first:

- **At the end** Press **Add** under the last row.
- **Between two rows** Hover the gap and press the **+**.
- **From the keyboard** Press **A** on any button of a waiting row to add just above it.

**Add here** marks the spot in the line, and a sheet opens at the bottom of the panel. It starts on **Passes**, a card for each of the five reviewers and one for the montage. What that spot calls for comes first, lit up and with the reason. Each toolkit has a tab beside it, and the ones that don't fit go in a **More** menu. The line stays where it is. While the sheet is open, every other spot shows its **+**, which you can press to move there instead.

![The add sheet open for the spot above Commit, on the Passes tab, with a tab for each toolkit and Write your own in the footer](../assets/trellis/add-all@2x.png)

Type in **Filter** to search every toolkit by name. The arrow keys walk the list, Enter adds the pick, and Escape closes the sheet. A step that already ran above says **Ran above**, one still waiting there says **Already above**, and you can add it again. Running housekeeping a second time after a fix is a normal thing to want.

**Write your own** in the sheet's footer takes a prompt or a `/command` instead. What you write goes in as a check, except `/trellis:commit` and `/trellis:open-pr`, which are always moves.

**Add defaults** above the queue lines up a toolkit's starter set in one press. [Toolkits](toolkits.md) covers changing that set and making your own.

<!-- kicker: Your words -->
## Blanks and Your Own Prompts

A step written with a `{blank}` in it, like `Fix this: {problem}`, shows a **Fill in** box. Fill it in and press **Set** before the step's turn comes. If you don't, the line stops there and waits.

![Fix with its problem being filled in](../assets/trellis/blank@2x.png)

Words you wrote show in blue in the queue, whether they fill a blank or make up the whole prompt. Press them to change them while the step is still waiting. A toolkit's own wording stays as the toolkit has it.

![A prompt of your own open to edit, with Cancel and Save](../assets/trellis/own-words@2x.png)

<!-- kicker: Branch to pull request -->
## Git Moves

The Code toolkit carries the everyday git steps, which aren't in the starter set. Add the ones you want.

| Step | When it runs | What it does |
|---|---|---|
| New branch | Before the work | Creates a branch named after the work and switches to it |
| New worktree | Before the work | Makes a second checkout beside the repo on its own branch, and does the work there |
| Sync | Before the work | Brings the branch up to date with its base, and stops on conflicts |
| Commit | After the work | Commits only the files the work changed, in your voice, or the repo's when it has rules of its own |
| Push | After the work | Pushes the branch, never with force |
| Open PR | After the work | Opens a pull request on GitHub or a merge request on GitLab, in the same voice |
| PR status | A check | Reports on the pull request's checks and reviews |

Commit, Push and Open PR arrive with **Pause before** already on. Nothing gets committed or leaves your machine until you press Continue. If one doesn't go through, like a commit a hook refuses, the line stops there and says why. Press **Retry** once it's sorted out. When Claude ends a commit or a pull request without saying how it went, the line waits for you to check.

The voice comes from the first of these that has something to say: the repo's own rules, your `CLAUDE.md` and any voice file it points to, how recent commits read, then the Brief tone from Shears. `/trellis:commit`, `/trellis:open-pr` and `/trellis:pr-status` do the same jobs outside the queue.

GitHub needs `gh` and GitLab needs `glab`, signed in. Anywhere else, Open PR gives you the link with the title and description ready to paste.
