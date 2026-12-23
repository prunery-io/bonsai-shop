---
name: tone
description: "Rewrite text in a tone, or write something new in one, and strip what reads machine-made. Takes pasted text, a file, or a request"
argument-hint: "[tone] [stitch] then the text, a file path, or what to write"
allowed-tools: Read, Bash(node "${CLAUDE_SKILL_DIR}/stitch.mjs" *)
---

# Tone

`$ARGUMENTS`

## Read the Ask

The arguments open with an optional tone id and an optional `stitch`. What follows is one of three things:

- **Text to rewrite.** Pasted, or after a `Rewrite:` line. Keep its job: an email stays an email.
- **A file path.** Rewrite the prose in that file in place. Code, commands, paths, front matter, tables of values and quoted material stay as they are.
- **A request to write something.** Such as "a release note for the last three commits". Gather what it needs, then write it under the tone.

No tone means `deslop`. Nothing after the tone means the last thing you wrote in this conversation.

## Load the Tone

A tone is a JSON file named by its id:

- Built in: `tones/<id>.json` beside this file
- Personal: `.claude/tones/<id>.json` under the home folder (`$HOME`, or `%USERPROFILE%` on Windows)

A personal tone with a built-in's id is that built-in, edited. To resolve one, start from the tone its `from` names, resolved the same way, or from the built-in with the same id. Then its own fields win. Stop after three levels.

The fields are `label`, `about`, `from`, `voice`, `rules`, `stitch`, `allow` and `words`. `voice` holds the six controls: `reader` (who's reading), `relationship` (who's talking to them), `posture` (what it's doing), `uncertainty` (how sure it sounds), `vantage` (what kind of document) and `stitching` (how sentences connect). A control left empty keeps what the source text already does. `rules` are hard constraints on top of the contract.

`allow` and `words` are what the scrub leaves alone in this tone, inherited like the rest. `allow` names whole categories: `hype` (hype words), `sales` (sales and lead talk such as pipeline, upsell or circling back), `hedging`, `filler` (openers and closers), `punctuation` (punctuation tics) and `contrast` (staged contrast). `words` lists words and phrases to keep as written. Everything else still gets scrubbed.

The resolved `voice` is the contract. Write under it and don't re-resolve it. If no tone has the id asked for, list the ids you found in one line and stop.

When the working repo has a `VOICE.md`, or a voice section in `BRAND.md`, and the text is for that project's own pages or product, that file sets the register. The tone still sets the reader and the job.

## The Passes

Three scrub passes at most.

1. **Write.** Read `../stance/SKILL.md` from this skill's folder, then write or rewrite under the contract. Keep every fact, name, number, link and code span. Add none: no example, metric, scene or detail the source doesn't hold.
2. **Scrub.** Read `../stop-slop/SKILL.md` and the references it names, then run its full pass. Fix every hard hit and judge each heuristic hit in context. A hit inside a category the tone's `allow` names, or on one of its `words`, stays as written.
3. **Stitch.** Only when `stitch` is on, from the arguments or the tone. Follow the section below, then scrub again.

Stop at the first scrub that finds no hard hit, unless a stitch is still owed. After the third scrub, stop either way and name what's left in one line.

Without a stitch, the `stitching` control still guides the write and every scrub.

## Stitch with GPT

Stitching sends the text to OpenAI through the person's own `codex` login, so it only runs when asked.

1. Run `node "${CLAUDE_SKILL_DIR}/stitch.mjs"` as one command with the job on stdin through a quoted heredoc, and a six-minute timeout. Pick a delimiter the text doesn't contain:

   ```
   node "${CLAUDE_SKILL_DIR}/stitch.mjs" <<'STITCH_END'
   directive: <the tone's stitching control, or nothing>
   rule: <one line per tone rule>
   ---
   <the text as it stands after the first scrub>
   STITCH_END
   ```

   When the shell is PowerShell, pipe a single-quoted here-string instead: `@'` on its own line, the same job, `'@` on its own line, then `| node "${CLAUDE_SKILL_DIR}/stitch.mjs"`.

2. Exit 0 printed the stitched text. Undo any change it made to a fact, name, number, code span or step, and any detail it added.
3. Exit 3 means `codex` isn't installed, and any other exit failed with a reason. Either way, stitch it yourself under `stitch.md` beside this file and add one line at the end saying why GPT didn't.

## Return

- **Pasted text or a request.** Reply with the finished text only. No preamble, no list of what changed. Add one line after it only when a pass left something unresolved or GPT couldn't stitch, and never repeat that line before the text.
- **A file.** Write it in place, then say in one line which file changed and in which tone.
