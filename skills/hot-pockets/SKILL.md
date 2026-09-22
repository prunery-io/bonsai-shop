---
name: hot-pockets
description: Send an unreadable Claude response to GPT (via the codex cli) and print back a version a human can read on one pass. Use when the user types /hot-pockets, or says they can't read / can't parse / can't follow the last message. Operates on the previous assistant message by default.
metadata:
  trigger: the user types /hot-pockets, or says they can't read the last message
---

# Hot Pockets

microwave the last response through a different model, get something edible back.

## the whole point: Claude does not do the rewrite

You reach for this when the voice in the current session can't be trusted or steered. a self-cleanup is the weak version of that, because the same transcript that produced the unreadable text also shapes the cleanup. so the rewrite is done by GPT, through the codex cli, and Claude only moves text.

**never rewrite the text yourself.** if the script fails, say it failed and print the error. do not fall back to doing it in-session.

## how to run it

1. take the target text (default: the previous assistant message in this conversation, verbatim, no trimming)
2. write it to a temp file
3. run `python3 hot-pocket.py /path/to/temp.txt`, with `hot-pocket.py` the one sitting next to this
   SKILL.md. on windows the interpreter is `python` or `py`.
4. print exactly what comes back, in a markdown quote block or as-is, and nothing else

pass the temp file as an argument rather than redirecting it in. powershell has no `<`
redirection, so `hot-pocket.py < file` only works in a posix shell.

no commentary before or after. no "here's what gpt said". no notes about how the original was written or how the next one will be better. the whole response for this turn is the rewrite.

the script takes about 15-25 seconds because codex has to spin up a session, so it is not instant.

## the target

`/hot-pockets` with no arguments means the message Claude just sent. if the user pastes text or points at a file, use that instead.

## pieces

| file | role |
|------|------|
| `hot-pocket.py` | file-or-stdin to stdout wrapper around `codex exec` |
| `rules.md` | the rewrite prompt sent to GPT. also the thing to paste into chatgpt.com by hand if the cli is down |

auth is the codex cli's ChatGPT login, so there is no API key and no per-call billing beyond the user's subscription. `codex login status` shows the state, `codex login` fixes it.

## the rules GPT is running

they live in `rules.md`. the short version: fewer claims fully explained rather than every claim compressed, gloss project terms at first use, restore the causal links between claims, keep every number exact, and come out shorter than the input.

## if it breaks

- `codex cli not found` → `npm install -g @openai/codex`
- `codex not logged in` → the user runs `codex login` themselves, it opens a browser
- `codex returned nothing` → print that. do not substitute your own rewrite
