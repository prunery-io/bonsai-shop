# Writing

Rewrite any text in a tone and strip what reads like AI wrote it, or write something new the same way.

<!-- kicker: Why -->
## They Didn't Write This

You open a message from somebody you know and a few lines in you can tell they didn't write it. Every sentence is polished but none of it sounds like them. You start skimming and miss the thing they needed from you.

They probably had a good point when they asked AI to help them make it. What came back could have been sent by anybody. People skim yours for the same reason.

The writing tools start with what you were trying to say and take out what the machine added. You keep your point and the way you'd put it. When that point needs to reach a customer or your boss, you can change the tone to suit who you're writing for.

Sometimes the one you can't read is Claude. Hot Pockets is for that.

<!-- kicker: Start here -->
## Tone

Give `/tone` some text, a file, or a request, and it comes back rewritten. With no tone named it uses `deslop`, which keeps your own voice and only removes what reads machine-made.

<!-- demo: tone -->
```text
> /tone In today's fast-paced world, our new export feature seamlessly empowers teams to unlock their data. It's not just a download, it's a game-changer.

  Read tone/tones/deslop.json

The new export feature lets your team download its data.
```

Name a tone first to change who the text is for: `/tone executive` then the text.

| Tone | For |
|---|---|
| `deslop` | Any text that reads like AI wrote it. Keeps the writer's own voice |
| `peer` | A teammate who already knows the background |
| `brief` | A quick answer in the fewest words |
| `teaching` | Someone capable learning something they'll use |
| `outsider` | People new to the project, its names and shorthand |
| `customer` | People using what you made, trying to get unstuck |
| `executive` | Leadership: business, risk, cost and dates without the code |

Add `stitch` after the tone to have GPT smooth the joins between sentences once the scrub is done. It runs through your own Codex login and only when you ask.

### Your Own Tones

A tone is a small JSON file you put in `~/.claude/tones/<id>.json`. One with a built-in's id replaces that built-in, and `from` starts from another tone and changes only what you set.

```json
{
  "label": "Release Notes",
  "about": "What shipped, for the people who use it",
  "from": "customer",
  "rules": ["Lead with what changed for the reader", "One line per change"]
}
```

<!-- kicker: Under the hood -->
## The Pieces Tone Uses

- **stance** Settles who's reading, who's talking, what the text is doing, how sure it sounds, what kind of document it is and how sentences join. Every rewrite starts here.
- **stop-slop** The pattern pass: banned phrases, staged contrasts, recap paragraphs, sentences over 30 words, a ", so" on every fact and the rest. It fixes hard hits and judges the rest in context.
- **voice-loop** For copy that has to land. One writer holds the pen while fresh readers check fit, task success and whether it still reads machine-made, round after round.

<!-- kicker: Can't read it -->
## Hot Pockets

When a Claude reply is too dense to follow, `/hot-pockets` sends it to GPT through your Codex login and prints back a version you can read in one pass. It works on the last reply unless you point it somewhere else.
