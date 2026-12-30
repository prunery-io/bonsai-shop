# Answer Styles

Output styles that set how Claude answers, one for working at a keyboard and one for reading on a phone.

<!-- kicker: The idea -->
## You Already Said That

You're in line at the store, and you ask Claude a yes or no question from your phone. The answer has headings, a table, and a recap. The yes is in there somewhere.

You've asked for short answers before, and Claude was great about it until that session ended. The next session never heard you say it.

An output style lets you say it once. It's a standing set of rules for every reply, and each new session starts out already knowing how you like to be answered.

| Style | For |
|---|---|
| Shorts | A peer at a keyboard: the answer first, nothing explained that you can already see, no recap and no trailing offer |
| Phone | Reading on a phone: the headline first, one to three short sentences, no structure |

`/p` switches to Phone for the rest of a session without changing your settings.

<!-- kicker: Make it yours -->
## Set Up Your Own

1. Copy `shorts.md` and `phone.md` from [`patterns/answer-styles`](https://github.com/prunery-io/bonsai-shop/tree/main/patterns/answer-styles) to `~/.claude/output-styles/`, and `p.md` to `~/.claude/commands/`.
2. Pick one as your output style in Claude Code's settings.
3. Edit the rules to match how you like to be answered.
