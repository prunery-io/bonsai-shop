# Reviewers

Five review passes over your uncommitted work, or a whole branch, that fix what they find, then report.

![Helen Keller, Paul Blart, Gordon Ramsay and Simon Cowell at the judges' table](../assets/shears/review-squad.jpg)

<!-- kicker: The idea -->
## Send In Helen

Most review skills are checklists: a page of rules and code samples for Claude to work down. A checklist finds what's on it and nothing else.

Ours are people. Helen Keller does accessibility. She couldn't see or hear, so a page that only works when you look at it doesn't work for her. Claude already knows who she is. Her skill just reminds it how she gets around, with no code samples to copy. From there, it starts noticing everything she couldn't reach.

Her name gives you a way to talk about what she finds. Nothing else in your project is called Helen. When she comes up, you, Claude, and every agent on the job know it's about accessibility.

The others got hired the same way, each with a job their name brings to mind. Gordon Ramsay wants to see the kitchen on its worst night. Paul Blart takes the mall more seriously than anybody asked him to, loading dock included.

Simon Cowell doesn't care how hard you practiced if you skipped the second verse. Housekeeping comes through and picks up what everybody left behind.

They only need reminding who they are. The rest of us get reminded who we're serving.

<!-- kicker: Anywhere -->
## They're Not Only for Code

Code is only part of what we hand them. They're in on the writing, the infrastructure, and the pictures too, because somebody who knows their job can do it anywhere.

Show Helen a chart, an email, or a painting and she'll ask what's left for a person who can't see it. Gordon can go through a deploy plan and find the step that dies halfway. Simon can hold an essay up against the assignment.

Knowing their jobs also makes them easy to work with. When several agents share a job, each one knows what to take to Helen and what to leave for Gordon.

<!-- kicker: Along for the work -->
## Bring One Along

They don't have to wait until the work is done, either. Sometimes we send Helen along with an agent while it's still building.

With her in mind the whole way, the agent gives the button a real name when it's made instead of when she trips over it. Ask for it the way you'd say it to a person: **build the settings page and bring Helen with you**.

<!-- kicker: New models -->
## They Keep Their Jobs

The squad stays the same when the model changes. New models usually send people back to rewrite their prompts, but these five have been through one after another with only a small clarification here and there.

Every new model shows up already knowing who Gordon Ramsay is. There isn't much left to explain.

<!-- kicker: Your turn -->
## Hire Your Own

These five fit the work we do. Yours may call for somebody else, like a fact checker, a penny pincher, or a teacher who won't let a big word slide.

Think about who you'd want in the room and write them a skill.

- **Somebody Claude already knows** They can be real or made up, as long as the name brings the job with it.
- **A natural** Pick the person who'd notice the problem without being told to look.
- **A name of their own** If nothing else in your work is called that, everybody knows what it means when it comes up.
- **A short reminder** Write down what bothers them, the way they'd say it. Leave out the code samples.

If you use Trellis, it can run your person in place of one of ours. [Passes and Steps](../trellis/passes.md) shows you how.

<!-- kicker: The squad -->
## Who Checks What

| Skill | Pass | What it looks for |
|---|---|---|
| `/housekeeping` | Cleanup | Dead code, leftover debug lines, names that lie, copy-paste, stale docs and comments that narrate history |
| `/gordon-ramsay` | Durability | Double runs, races, work that dies halfway, missing null handling, things that never get cleaned up |
| `/paul-blart` | Security | Untrusted input, leaked secrets and customer data, missing auth checks, the other door into the same room |
| `/helen-keller` | Accessibility | Names for every control, keyboard paths, focus, contrast in both themes, anything only color or hover carries |
| `/simon-cowell` | Acceptance | Every line of the ask with proof, anything added that nobody asked for, and every guess the work made |

Ask for a pass by what it checks, like **run a security review** or **check this for accessibility**, and Claude picks the right one. You can also call one by name. Each one reviews the uncommitted work unless you add `branch`, which covers every commit since the branch split from its base, for a merge request. A path narrows either: `/paul-blart branch src/api`.

<!-- kicker: Walkthrough -->
## A Pass in Action

<!-- demo: housekeeping -->
```text
> /housekeeping

  Edited src/export.ts
  Edited src/export.test.ts
  Edited README.md
  Ran npm run lint && npm test && npm run build

Housekeeping, all under src/:

export.ts: removed a leftover debug log and an unused import, and renamed doStuff to exportRows.

export.test.ts: dropped a skipped test for the old CSV path.

README.md: the export section now names the new flag.

Lint, tests and build pass. Want a commit, a push or a pull request?
```

<!-- kicker: The report -->
## What Comes Back

Each pass ends with a short list, one bullet per finding or per file, with the path and what changed. The last line is always lint, tests and build. A clean pass says so in one line, like `mall's quiet` from Paul Blart or `golden buzzer` from Simon Cowell.

Simon Cowell is the exception to fixing everything: he finishes what's missing and fixes what's off, but reports anything extra and every guess the work made without removing it. Whether those stay is your call.

<!-- qa -->
## Questions

**Will a pass commit or push?**

No. Every pass stops after its report and asks before any commit, push or pull request.

**Can I run them together?**

Yes, and it often helps. Send them as a pair or bring the whole squad. Newer models are good at working with each other, and Claude knows how to keep them out of each other's way. On a bigger job it'll usually decide for itself who gets their own subagent.
