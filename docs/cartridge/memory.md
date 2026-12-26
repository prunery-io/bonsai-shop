# Memory and Cheats

Find where a game keeps a value like lives or money, then pin it or switch on the game's known cheats.

<!-- kicker: Walkthrough -->
## Infinite Lives

<!-- demo: lives -->
```text
> Find where it stores my lives. I have 3 right now.

  Ran cart find 3

Lots of addresses hold a 3 right now. Lose a life and tell me.

> Ok, I died. 2 left.

  Ran cart find 2

Down to one address, 0x000F448C. That's your lives.

> Keep it at 9

  Ran cart freeze 0x000F448C:1 9

Lives are pinned at 9, and the game picked up where you were. Say let it go to undo it.
```

<!-- kicker: Talk to it -->
## Things to Say

| Say | What happens |
|---|---|
| "Find where it stores my lives" | Memory is searched and narrowed as the value changes |
| "Give me infinite health" | The game's known cheats are looked up and the right one switched on |
| "Freeze my money at 9999" | The value is pinned through the emulator's cheat engine |
| "Let it go" | Every frozen value is released |

<!-- kicker: Search -->
## Finding a Value

Start from the number on screen, change it in the game, and search for the new number. Each round keeps only the addresses that now hold it, and a few rounds usually leave one.

A value you can't see, like a hidden timer, starts from every address. Each round then narrows by how the value moved: less, more, the same, changed, or up or down by a set amount.

<!-- kicker: Pin it -->
## Freezing and Cheats

- **Freeze** Pins a value at a number you choose, then restarts the game right where you were. Not on PS2, and on PSP the value can drift for a few frames between rewrites.
- **Known cheats** Claude looks up libretro's cheat database for the running game and switches on the one you ask for. Not on PS2.
- **Change it once** On DS and PS1, a single write that only goes through if the value there is what Claude expects. On PSP, freeze it and then let it go.

<!-- qa -->
## Questions

**Does this change my game file?**

No. Freezes and cheats live in the emulator session, and your game file stays as it was.

**Why does the game restart when I freeze something?**

Because the emulator's cheat engine only loads with the game, Cartridge saves your spot, restarts with the cheat on and puts you back.
