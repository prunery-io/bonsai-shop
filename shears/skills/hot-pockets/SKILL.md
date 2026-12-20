---
name: hot-pockets
description: Send an unreadable Claude response to GPT (via the Codex CLI) and print back a version a human can read on one pass. Use when the user types /hot-pockets, or says they can't read / can't parse / can't follow the last message. Operates on the previous assistant message by default.
metadata:
  trigger: the user types /hot-pockets, or says they can't read the last message
---

# Hot Pockets

Microwave the last response through a different model, get something edible back.

## The Whole Point: Claude Does Not Do the Rewrite

You reach for this when the voice in the current session can't be trusted or steered. A self-cleanup is the weak version of that, because the same transcript that produced the unreadable text also shapes the cleanup. So the rewrite is done by GPT, through the Codex CLI, and Claude only moves text.

**Never rewrite the text yourself.** If the script fails, say it failed and print the error. Do not fall back to doing it in-session.

## How to Run It

1. Take the target text (default: the previous assistant message in this conversation, verbatim, no trimming)
2. Write it to a temp file
3. Run `python3 hot-pocket.py /path/to/temp.txt`, with `hot-pocket.py` the one next to this SKILL.md. On Windows the interpreter is `python` or `py`.

Pass the temp file as an argument rather than redirecting it in: PowerShell has no `<` redirection.
4. Print exactly what comes back, in a Markdown quote block or as-is, and nothing else

No commentary before or after. No "here's what gpt said". No notes about how the original was written or how the next one will be better. The whole response for this turn is the rewrite.

The script takes about 15-25 seconds because Codex has to spin up a session, so it is not instant.

## The Target

`/hot-pockets` with no arguments means the message Claude just sent. If the user pastes text or points at a file, use that instead.

## Pieces

| File | Role |
|------|------|
| `hot-pocket.py` | File-or-stdin to stdout wrapper around `codex exec` |
| `rules.md` | The rewrite prompt sent to GPT. Also the thing to paste into chatgpt.com by hand if the CLI is down |

Auth is the Codex CLI's ChatGPT login, so there is no API key and no per-call billing beyond the user's subscription. `codex login status` shows the state, `codex login` fixes it.

## The Rules GPT Is Running

They live in `rules.md`. The short version: fewer claims fully explained rather than every claim compressed, gloss project terms at first use, restore the causal links between claims, keep every number exact, and come out shorter than the input.

## If It Breaks

- `codex cli not found` → `npm install -g @openai/codex`
- `codex not logged in` → The user runs `codex login` themselves, it opens a browser
- `codex returned nothing` → Print that. Do not substitute your own rewrite
