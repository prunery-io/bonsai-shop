# Shears

A Claude Code plugin for writing that doesn't read machine-made, reviews that fix what they find, and docs worth handing to people.

<!-- kicker: What's in it -->
## The Kit

- **Writing** Rewrite any text in a tone, strip what reads like AI wrote it, and rescue a reply you can't follow. [Writing](writing.md)
- **Reviewers** Five review passes over your uncommitted work, each fixing what it finds before it reports. [Reviewers](reviewers.md)
- **Memory** Sinus Flush, one cleanup pass over everything Claude remembers. [Memory](memory.md)
- **Doc builders** Styled doc sets, Show and Grow pages, Garden Tours, animated Claude sessions, honest rundowns and scoped build breakdowns. [Doc Builders](doc-builders.md)

<!-- kicker: Step 1 -->
## Install

In Claude Code, run these two commands:

```text
/plugin marketplace add prunery-io/bonsai-shop
/plugin install shears@bonsai-shop
```

Or from a terminal:

```bash
claude plugin install shears --marketplace prunery-io/bonsai-shop
```

Everything loads in your next Claude Code session.

<!-- kicker: Before you start -->
## What It Needs

- **Claude Code** In the terminal, or the Code tab of the Claude desktop app.
- **Codex CLI** Only for the GPT passes: the stitch in `tone` and `voice-loop`, and `hot-pockets`. They use your own Codex login.
- **Node and Python** The tone stitch runs on Node and the voice-loop stitch on Python 3.

<!-- kicker: Later -->
## Update and Uninstall

```bash
claude plugin marketplace update bonsai-shop
claude plugin update shears@bonsai-shop
claude plugin uninstall shears@bonsai-shop
```
