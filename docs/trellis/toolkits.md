# Toolkits

A toolkit is a named set of moves: checks and prompts you use often enough to want one press away. The Toolkits tab is where you look through them, change them, and grow them from the skills you already have.

<!-- kicker: What ships -->
## The Built-in Toolkits

| Toolkit | For | Moves |
|---|---|---|
| Code | Passes, gates, review and proof for any repo | The five review passes, a tone pass, run the gates, code review, QA checklist, simplify, montage, explain, fix, and the git moves |
| Docs | Keeping the docs in line with the code | Refresh docs from the diff, check docs match the code, tone pass |
| Plan | Shaping the work before starting it | Plan it, premortem, ticket check |
| Research | Reading before you build | Look into, compare, map the repo |

<!-- kicker: One toolkit -->
## Looking at a Toolkit

Pick a toolkit at the top of the tab. Its card shows where it comes from, what it's for, and the file it lives in. **View file** shows that file as it sits on disk.

![The Code toolkit, with Run, Default and remove on each move](../assets/trellis/toolkit@2x.png)

Each move has three controls:

- **Run** Sends the move to Claude right now as work. A move with a `{blank}` says **Fill in** instead and drops into your prompt box so you can fill the blank before sending.
- **Default** A starred move is part of the toolkit's starter set, the ones **Add defaults** puts in the queue on the Checks tab. Press it to add or drop a move from that set.
- **Trash** Removes the move from the toolkit.

The field at the bottom adds a move: a `/command`, or a prompt with `{blanks}` in it.

<!-- kicker: Who gets it -->
## Shelves

Where a toolkit's file lives decides who has it. When two toolkits share an id, the closest one wins: a repo's Code toolkit replaces the built-in one for everyone working in that repo.

| Shelf | Folder | Who gets it |
|---|---|---|
| This repo | `.claude/trellis/toolkits/` | Everyone working in that repo |
| Personal | `~/.claude/trellis/toolkits/` | You |
| Built in | `toolkits/` in the plugin | Everyone with Trellis |

**Copy to This repo** at the bottom of a toolkit copies it onto the repo's shelf, ready to commit for your team. To tailor a built-in toolkit, copy it to the repo first and change the copy there, out of reach of plugin updates.

<!-- kicker: Everything you have -->
## Skills and Commands

Below the toolkit is every skill and slash command in your session, sorted into groups like **Passes and reviews**, **Tests and QA**, **Build and ship** and **Writing and voice**. When three or more come from the same plugin, they fold under the plugin's name.

![Skills and commands, filtered to All, with the Passes and reviews group open](../assets/trellis/skills@2x.png)

- **Search** Filters by name and description.
- **Lane filter** Shows only what fits a lane, like Backend or UX.
- **Add** Puts that skill into the picked toolkit as a move. **In Code** means it's already there.

Trellis sorts a skill by its name and description. Anything the words can't place goes to Haiku once, in the background, and the answer is kept.

<!-- kicker: Making more -->
## Create

![The Create card, with New toolkit and New skill](../assets/trellis/create@2x.png)

- **New toolkit** Name it and press **Create toolkit**. It lands on your Personal shelf, empty, ready for moves.
- **New skill** Write `name: what it should do` and press **Create skill**. Claude writes the skill, using your existing skills as the pattern, and adds it to the picked toolkit.

You can also ask from the prompt: `/trellis tag code-review Code` adds a skill to a toolkit, and `/trellis skill <name>: <what it does>` drafts a new one.

<!-- kicker: By hand -->
## The Toolkit File

A toolkit is one JSON file. `"pause": true` puts a move in the queue with Pause before already on, the way the built-in Commit and Push moves arrive.

```json
{
  "id": "code",
  "label": "Code",
  "about": "Gates, review and proof for any repo",
  "moves": [
    { "id": "gates", "label": "Run the gates", "run": "Run lint, the tests and the build. Report failures only." },
    { "id": "fix", "label": "Fix", "run": "Fix this: {problem}. Find the cause first." },
    { "id": "push", "label": "Push", "run": "Push this branch. Never force-push.", "pause": true }
  ],
  "checks": ["gates"]
}
```

`checks` lists the move ids that **Add defaults** lines up.
