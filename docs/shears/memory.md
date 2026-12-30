# Memory

Sinus Flush is one cleanup pass over everything Claude remembers.

<!-- kicker: Why -->
## New Model Day

A new model drops, and everybody's talking about what it can do. Somebody just built in an afternoon what would take you a week, so you switch over and hand it your real work.

And it's just... okay.

It hedges, goes in circles, and apologizes for things you never brought up. You start to wonder if they're all exaggerating, or if it's you. It's the same model, but yours is still reading all the memories the old one saved.

<!-- kicker: How it got there -->
## The Late Nights

Think back to when some of those memories got written. It's two in the morning, and an agent has broken the same thing for the third time. You tell it to NEVER do that again, and it writes that down. The next night it's something else, and that gets written down too.

Every one of them made sense at the time, but now there's a pile. Some are about projects you already finished, others contradict each other, and a lot of them are really about how mad you were.

<!-- kicker: The new one -->
## The Closet

The pile is still there when a new friend joins the party. New models do more than follow orders. They work out for themselves what helping you looks like, and they show up wanting to do it better than the last one did.

You hand them the last one's closet, packed with old notes: every mistake, every rule, all the yelling. Somebody who didn't care would shut the door and get to work. Your new friend cares, and goes through all of it looking for how to do better.

The first thing they learn is what got the last one fired, and they're not going out the same way. A lot of those notes were already overcorrections, though. The last one ran a command it shouldn't have, you blew up, and the note says to NEVER run anything without asking.

Your new friend reads that and asks before opening a file.

Your overcorrection just got overcorrected, and you've been upgraded to Overcorrections Premium.

They're trying as hard as they can, but most of that effort is going into the closet instead of your work. A better model takes those notes more seriously, which is how an upgrade can feel like a step back.

<!-- kicker: What stays -->
## A Clear Head

Sinus Flush cleans out the closet.

- **The lesson stays** What went wrong and why is worth keeping. How mad everybody was isn't.
- **Old news goes** Claude believes what it remembers, even after it stops being true.
- **Every memory earns its spot** If it doesn't change what Claude does next, it's only in the way.
- **Your rules are yours** Claude can spot a memory that belongs in your rules, but you decide whether it goes there.

<!-- kicker: The pass -->
## How It Works

Run `/sinus-flush`. Every memory is in scope, not only the ones from the project you're in. When there's a lot to go through, Claude can split the work across Sonnet subagents.

- **Links** Broken links and mismatched names get fixed, and link maps get rebuilt.
- **Rules** Stray one-off behavior rules go. The ones left have to work and make sense.
- **Facts** Anything wrong or out of date goes. Paths, tools, URLs, and repos that a memory mentions have to still exist.
- **The queue** Anything that belongs in a repo's rules or a `CLAUDE.md` is gathered in one place, grouped by topic. Those files aren't changed.
- **The report** A bulleted list of everything it touched, with a line or two on what changed.

<!-- kicker: Optional -->
## Memory Vaults

A memory vault is a folder of your own that holds the same memories as Claude, like one in Obsidian. Tell Claude where yours is when you run it: `/sinus-flush my memory vault is ~/Notes/memory`. Without one, it only cleans up Claude's memories.

The vault decides what stays. A Claude memory with no match in it gets renamed to match or deleted, so don't point it at a new, empty vault.

<!-- qa -->
## Questions

**Can I undo it?**

Not from the skill. It deletes and edits the real files and doesn't make a backup, so copy your memory folders first if you want one. Claude's are in `~/.claude/projects/`, in each project's `memory` folder.
