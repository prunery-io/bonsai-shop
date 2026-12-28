# Passes and Steps

Passes are the five review passes Trellis runs after the work, and each one fixes what it finds before it reports. Trellis works out which ones the change calls for, and the Steps tab decides which skill runs each one.

<!-- kicker: The five -->
## The Passes

Out of the box each pass runs a [Shears](../shears/reviewers.md) reviewer.

| Pass | Runs | Looks for |
|---|---|---|
| Acceptance | `/shears:simon-cowell` | Every line of the ask met, with proof |
| Housekeeping | `/shears:housekeeping` | Leftovers, dead code and loose ends |
| Accessibility | `/shears:helen-keller` | Keyboard, screen readers, focus, labels and contrast |
| Security | `/shears:paul-blart` | Injection, auth, secrets and untrusted input |
| Durability | `/shears:gordon-ramsay` | Races, retries, partial failures and leaks |

<!-- kicker: Which ones -->
## What the Change Calls For

Trellis sorts every file you change into a lane, and each lane suggests the passes that suit it. Housekeeping is due after any edit.

| Lane | Suggests |
|---|---|
| UX | Accessibility, acceptance, a montage |
| Frontend | Security, accessibility, acceptance, a montage |
| Backend | Security, durability, the gates |
| Data, Infra/DevOps | Security, durability |
| Tests/QA | The gates |
| Docs | A tone pass |

A repo can change what a lane suggests in its own `.trellis.json`. See [Commands and Files](reference.md#lanes).

<!-- kicker: Running them -->
## Four Ways to Run Them

- **Add them to the queue** A pass that's due waits in the queue by itself, dashed, at the spot it would run and with the reason, like **Due · Backend changed**. Press it to add it. For any other pass, press **Add** and pick its card. See [Adding a Step](adding.md#adding-a-step).
- **Run passes on the bar** Shows up as soon as an edit calls for a pass, and runs every pass that's due in one go, each with the skill its step is given to.
- **Say it in a prompt** `trellis passes` runs every pass due. `trellis passes a11y and security` runs just the ones you name.
- **Pick reviews** Run `/trellis suggested` to put it in the queue, where it waits while you work. When its turn comes, it turns into the passes the changed files call for, each marked **Suggested**. It skips any you've added yourself.

<!-- demo: passes -->
```text
> trellis passes a11y and security

  Ran /shears:helen-keller
  Ran /shears:paul-blart

Accessibility: the export button now has a name for screen readers. Security: the CSV filename came straight from the query string and gets sanitized now. Lint, tests and build pass.
```

If it can't tell what changed, or the queue has no room for every check, the line stops there and says why.

Press **Pick reviews** once it's done to see what it chose and why, how each one went, and what it left out. It goes by what git says changed since the work began, committed or not, and a pass only stays off when it has run since the last change.

When a review changes the code, housekeeping lines itself up again before the next move, and so do the gates if they'd already run. They show as **Housekeeping again** and **Run the gates again**. The same happens when you change something while the line waits. Checks bring each one back once a round, and working out that it's needed takes no model call.

Pick reviews runs the passes it picks straight through. Press **Show me the list first** on its row and it stops before the first one. Look the list over, drop any, and press Continue.

A pass that finds something it can't fix holds the next move in the queue, such as a commit. See [When a Check Finds Something](checks.md#when-a-check-finds-something).

The status line shows the passes that are due too. `/trellis suggest off` hides them, and `/trellis suggest on` brings them back.

<!-- kicker: Your own reviewers -->
## The Steps Tab

Each pass is a step, and each step names the skill that runs it: Shears out of the box. If you have a reviewer you like better, give it the step, for all work or for one lane.

![The Steps tab: Security runs Shears, with an API reviewer for Backend, and Durability runs a skill of yours](../assets/trellis/steps@2x.png)

Under each step, a chip says who runs it now: **Shears** with its command, or **Yours** with yours. A lane chip, like **Backend** with `/api-review`, means that lane goes to a different skill.

Press **Use mine** to open the picker.

![Use mine open on Security, with a skill for all work and another for the Backend lane](../assets/trellis/step-mine@2x.png)

- **Use this skill** Your skill runs the step for all work.
- **Use for this lane** Your skill runs the step only when the work is in that lane. Shears keeps the rest.
- **Use ours** Hands a step back to Shears.
- **Use the step** Next to a lane chip, gives that lane back to the step's usual skill.

Trellis also offers what it finds. A skill of yours with the step's name shows up as **Use your /security**, and one that fits a lane as **Use your /api-review for Backend**. Either takes one press.

When the work spans lanes that go to different skills, Trellis splits the pass between them. It only records which skill runs each step and never writes into your skills. Without Shears installed, a step that still points at Shears says so and runs as a plain prompt.
