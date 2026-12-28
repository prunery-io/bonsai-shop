# What It Costs

Trellis keeps about 1,600 tokens in a conversation when everything is on. In real sessions that fit a 200k context, all of Trellis came to about 1.5% of what they used.

<!-- kicker: The human version -->
## Put Another Way

If Claude worked a 40-hour week for you, Trellis would be a little over half an hour of it. Following the win on every lane would be about two minutes.

It's a slice of what you use, so it's the same slice on any plan. A bigger plan only makes the same work a smaller part of your limit:

| Plan | Work that fills Pro's limit | Trellis's part of your limit |
|---|---|---|
| **Pro** | All of it | About 1.5% |
| **Max** | A fifth of yours | About 0.3% |
| **Ultra** | A tenth of your week | About 0.15% |

Anthropic doesn't say how many tokens a limit holds, so these go by how [the plans compare](https://claude.com/pricing): Max is five times Pro, and Ultra is ten times Pro each week.

What Trellis keeps in a conversation doesn't grow with it. The more there is around it, the smaller its share:

| How big the conversation got | Trellis's share |
|---|---|
| Under 100k tokens | About 2% |
| 100k to 150k | 1.7% |
| 150k to 200k | 1.3% |
| 200k to 400k | 1.2% |
| 400k to 1M | 0.5% |

<!-- kicker: Where they go -->
## What Uses Tokens

| What | Tokens | When |
|---|---|---|
| Installed and not open | None we could measure | Until you run `/trellis` |
| Open | About 700 | Once. It stays in the conversation |
| Steps lined up | About 430 | Once, and again only if you change the line |
| Being a lane | About 460 | Once |
| Being the pergola | About 820 | Once, in that session only |
| Following the win | About 2,250, on Haiku | Each message you send a lane |
| Asking if the work is finished | One short turn on your model | Only when steps are waiting and Claude didn't say |
| Checking a montage screenshot | One small Haiku call | Each screenshot |
| Naming a session called Trellis | One small Haiku call | Once |
| Sorting your skills for the Toolkits tab | One small Haiku call | When you add new ones |

What stays in the conversation is cached with everything else in it, so Claude reads it at the cached price after the first time.

Haiku is the only model Trellis calls by itself. Turn off **Follow each lane's win** under `/config` and lanes make no calls for it.

<!-- kicker: The part you choose -->
## The Checks You Line Up

A check runs as a turn in your session, on your model. It costs what it would if you typed it yourself, and a security review of a big change is real work. This is the part that adds up, and you're the one who picks it.

- **See them first** Pick reviews lists the reviewers before any of them runs. Untick the ones you don't need.
- **Drop what you don't need** Any waiting step comes off with the trash can.
- **Stay inside your limit** With [Quota](../quota/index.md#with-trellis) installed, the line pauses before a step that would run past it.

Pieces are background agents, so each one costs what an agent costs.

<!-- kicker: Free -->
## What Costs Nothing

- Watching lanes on the pergola, all four of them, all day
- Where each lane stands, and the checkpoint, snag and check marks
- What shipped, which comes from git
- Knowing the code changed and housekeeping has to run again
- Working out which folder and which reviews the work calls for
- Montage PDFs, GIFs and videos, and blurring what's private in them

<!-- kicker: Out of the way -->
## It Stays Out of Your Work

- It's off in every session until you run `/trellis`, unless you ask for it everywhere.
- It adds no files to your repo.
- You keep working the way you do. Nothing has to be started from Trellis, and a session you bring in halfway carries on where it was.
- It only stops you for something you'd decide yourself, such as a commit, a problem a review found or a question from Claude.

<!-- kicker: Show the work -->
## How We Measured

Measured in December 2026 with Claude Code 2.1.358.

The token counts come from Claude Code's own usage numbers. We ran the same short session with Trellis missing, installed, open, with steps lined up and as a lane, and compared what each one started a turn with. Repeat runs landed within ten tokens of each other.

The share comes from 203 real sessions on Opus, Sonnet and Haiku, subagents included. They're one heavy user's, and 150 of them went past 200k tokens, so the numbers up top use only the 53 that didn't. All 203 together came to 0.65%. We took what each one used, added everything above as if it had been a lane from start to finish, and weighed both by [API prices](https://platform.claude.com/docs/en/about-claude/pricing). Nine out of ten of those 53 came in at 2.3% or less, and the smallest session was the highest, at 3.1%. Checks you line up aren't in it, since those are yours. Neither is the odd turn asking if the work is finished, nor the short updates a lane writes as it goes, since Claude talks while it works anyway.
