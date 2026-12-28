# Toolkits

A toolkit is a named set of moves and checks you use often enough to want one press away. The Toolkits tab is where you look through them, change them, and grow them from the skills you already have.

<!-- kicker: What ships -->
## The Built-in Toolkits

| Toolkit | For | What's in it |
|---|---|---|
| Code | Passes, gates, review and proof for any repo | The five review passes, pick reviews, a tone pass, run the gates, code review, QA checklist, pipeline, PR status, montage and explain, plus the moves: simplify, fix, new branch, new worktree, sync, commit, push, open PR and hand off |
| Docs | Keeping the docs in line with the code | Refresh docs from the diff, check docs match the code, tone pass, hand off |
| Plan | Shaping the work before starting it | Plan it, premortem, ticket check, hand off |
| Research | Reading before you build | Look into, compare, map the repo, hand off |

With Shears installed there's one more at the end, **Library**. Trellis fills it with every pass it knows, the ones your work calls for first. You can run what's in it, but there's nothing to change.

<!-- kicker: One toolkit -->
## Looking at a Toolkit

Pick a toolkit at the top of the tab. Its card shows where it comes from, what it's for, and the file it lives in. **View file** shows that file as it sits on disk.

![The Code toolkit, with Run, Default and remove on each row](../assets/trellis/toolkit@2x.png)

Each row has three controls:

- **Run** Sends it to Claude right now as work. A row with a `{blank}` says **Fill in** instead, and drops into your prompt box to fill in before sending.
- **Default** A starred row is part of the toolkit's starter set. Press it to add or drop that row.
- **Trash** Removes it from the toolkit.

**Add defaults** on the Work tab lines up the starter set of the toolkit you picked here, or the first one that has a starter set when you haven't picked.

The field at the bottom adds a check: a `/command`, or a prompt with `{blanks}` in it. To make it a move, set its `kind` in [the toolkit's file](#the-toolkit-file).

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

Below the toolkit is every skill and slash command in your session, sorted into groups like **Passes and reviews**, **Tests and QA**, **Build and ship** and **Writing and voice**. When three or more in a group come from the same plugin, they fold under the plugin's name.

![Skills and commands, filtered to All, with the Passes and reviews group open](../assets/trellis/skills@2x.png)

- **Search** Filters by name and description.
- **Lane filter** Shows only what fits a lane, like Backend or UX.
- **Add** Puts that skill into the picked toolkit. **In Code** means it's already there.

Trellis sorts a skill by its name and description. Anything the words can't place goes to Haiku once, in the background, and the answer is kept.

<!-- kicker: Making more -->
## Create

![The Create card, with New toolkit and New skill](../assets/trellis/create@2x.png)

- **New toolkit** Name it and press **Create toolkit**. It lands on your Personal shelf, empty and ready to fill. A name that's already taken is turned away, since an empty toolkit would hide the one you have.
- **New skill** Write `name: what it should do` and press **Create skill**. Claude writes the skill, using your existing skills as the pattern, and adds it to the picked toolkit.

You can also ask from the prompt: `/trellis tag code-review Code` adds a skill to a toolkit, making the toolkit if there isn't one, and `/trellis skill <name>: <what it does>` drafts a new one.

<!-- kicker: By hand -->
## The Toolkit File

A toolkit is one JSON file whose `moves` list holds moves and checks alike. Each entry is a check unless it says `"kind": "move"`.

```json
{
  "id": "code",
  "label": "Code",
  "about": "Gates, review and proof for any repo",
  "moves": [
    { "id": "gates", "label": "Run the gates", "group": "Review", "run": "Run lint, the tests and the build. Report failures only." },
    { "id": "branch", "label": "New branch", "kind": "move", "at": "before", "group": "Git", "run": "Create a branch for the work and switch to it." },
    { "id": "fix", "label": "Fix", "kind": "move", "group": "Change", "run": "Fix this: {problem}. Find the cause first." },
    { "id": "commit", "label": "Commit", "kind": "move", "group": "Git", "pause": true, "wants": ["gates"], "run": "/trellis:commit" }
  ],
  "checks": ["gates"],
  "groups": ["Review", "Change", "Git"]
}
```

On each entry:

| Field | What it does |
|---|---|
| `run` | The prompt or `/command` it sends. `{blanks}` get filled in on the row |
| `kind` | `"move"` for something that just does its thing, like a fix or a commit. Leave it out for a check, which ends with a verdict |
| `at` | `"before"` runs a move ahead of the work |
| `wants` | The ids of the checks offered in front of this move |
| `group` | The heading it sits under in the add sheet |
| `icon` | The icon it wears, by name or as one emoji. Leave it out and a check wears its number |
| `pause` | `true` puts it in the queue with **Pause before** already on |

The steps Trellis ships already have icons. For your own, `icon` takes an emoji like `"🧪"` or one of these names: `accessibility`, `security`, `acceptance`, `durability`, `housekeeping`, `gates`, `tone`, `qa`, `explain`, `book`, `film`, `search`, `flag`, `star`, `file`, `note`, `image`, `ticket`, `branch`, `commit`, `share`, `refresh`, `broom`, `pencil`.

On the toolkit itself, `checks` lists the ids **Add defaults** lines up, and `groups` sets the order of the headings.
