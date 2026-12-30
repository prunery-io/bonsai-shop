---
name: sinus-flush
description: Full cleanup pass over every memory, in the memory vault and on Claude's side. Use when asked to clean up, audit, or flush Claude's memories.
---

Scope is ALL memories, not just whatever ones you think are the ones to work with. Every single one is in scope for cleanup. If it's been a while and we have a lot to go through, use Sonnet subagents appropriately.

The memory vault is the folder where I keep the same memories outside Claude. If I don't have one, skip the vault rules and clean up Claude's memories.

- No broken links or slug mismatches, and fix anything that would be causing them. Rebuild any link maps.
- Fix any invalid pointers. Queue misplaced ones.
- No emotional baggage.
- No isolated individual "behavior rules".
- Verify any remaining behavioral rules are even legit, work, and make sense.
- If there are things that belong elsewhere, like repo rules or `CLAUDE.md` type files, queue and consolidate those in a single place for immediate action, and group them by definition, like voice, git, or tests. Don't change those target files themselves. Just queue a place for me to analyze each myself when I'm ready.
- If we remove memories from the memory vault, delete the corresponding Claude memories. The vault IS Claude, Claude IS the vault.
- Any Claude memory with no match in the memory vault gets deleted or renamed to match. No orphans in either direction.
- No stale project plans or statuses, or anything that's "wrong" or "time bound".
- Verify anything any remaining memory cites still exists (paths, tool names, URLs, repos).

Return a bulleted list of all items addressed, with a one-liner (two at most) summary of what changed.
