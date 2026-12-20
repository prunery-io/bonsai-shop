Create a new skill: `/{name}`, for {purpose}.

Get it right before writing it:

1. Read two or three of the existing skills in `~/.claude/skills/` that are closest to this one, and match how they are structured and written. Do not invent a new format.
2. If there is a real choice about what this skill should do that you cannot settle from the request or the repo, ask me. Three questions at most, one line each, and none for anything with an obvious default.
3. If `~/.claude/skills/{name}/` or `~/.claude/commands/{name}.md` already exists, stop and ask me for another name. Never write over a skill or command I have.
4. Write `~/.claude/skills/{name}/SKILL.md`: frontmatter with `name` and a `description` that says when to use it (the phrases someone would actually type), then the steps. Keep it short. Each step is an action, not an explanation.
5. If it needs a script or a reference file, put it in the same folder and point to it from the steps.
6. Add it to the {toolkit} toolkit with `mcp__trellis__tag` (toolkit `{toolkit id}`), so it shows up as a move.

Finish with the path and one line on when it should be used.
