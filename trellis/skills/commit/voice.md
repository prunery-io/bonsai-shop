# Whose voice a commit or a pull request is written in

It ships under the person's name and should read like them. Take the first of these that has something to say, and let the next ones fill in only what it leaves open:

1. **The repo's rules.** What its `CLAUDE.md`, `AGENTS.md`, contributing guide, commit lint config or pull request template say about commits and pull requests, and a `VOICE.md` that says it covers them. A `VOICE.md` about the product's own copy doesn't.
2. **The person's own.** Their instructions are already in your context: anything in their `CLAUDE.md` about commits, tone or writing, and any voice file it points to. Read that file if you haven't. When it has separate rules for pull requests, use those for a pull request.
3. **The repo's habit.** The shape of its recent subjects from `git log --no-merges -15 --format=%s`: the case, the length, any prefix or ticket.
4. **`/shears:tone brief`**, when none of those say how to write and shears is installed. Otherwise a short subject that says what changed, then why when it isn't obvious.

A rule about what must be there, such as a ticket or a sign-off, holds whichever voice wins. Leave out AI attribution and co-author lines unless the repo asks for them.
