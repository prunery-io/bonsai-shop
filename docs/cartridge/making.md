# Making Games

Start a homebrew game and shape it by describing how it should play.

<!-- kicker: Start -->
## Start a Game

Name the console and the game: **make me a DS game called starfall**. Claude creates a project from the starter for that console and runs it in RetroArch.

<!-- demo: first-game -->
```text
> Make me a PS1 game called dodge

  Ran cart new ps1 dodge
  Ran cart play dodge

dodge is running in RetroArch. It's a yellow square on a purple sky that moves with the d-pad. Tell me how it should play.

> Make the square faster and add a jump

  Edited main.c
  Ran cart play

The square moves half again as fast, and cross jumps.

> Show me

  Ran cart press right:500 cross
  Ran cart look

Mid-jump on the right side of the screen, about two squares off the ground.
```

<!-- kicker: Talk to it -->
## Things to Say

| Say | What happens |
|---|---|
| "Make me a DS game called *starfall*" | A starter project is created and running |
| "It feels floaty" or "Make it harder" | The numbers behind the feel get tuned |
| "Use this picture as the player" | The PNG becomes a sprite the game can draw |
| "Add a coin sound" or "Make some music for it" | The sound or song is generated and wired in |
| "Hold right for a second and show me" | Buttons get pressed and you get a screenshot |
| "Save this moment" or "Go back" | A save state is made or loaded |

<!-- kicker: How it changes -->
## The Loop

Claude runs the same loop for every change you ask for.

1. Claude changes the code, usually a number in the `// tuning` block at the top of the main source file.
2. It rebuilds the game and runs it out of sight, or in a window when you ask to try it. A build error comes back with the compiler's message, and Claude fixes it without asking.
3. When the change is visible, it presses buttons and looks at the screen once.
4. It replies in game terms, like "jump is floatier, hang time about doubled".

### Feel Words

Claude maps how a game feels to the numbers behind it, changing one or two by about a quarter to a half each round.

- **Floaty or heavy** Gravity and jump strength.
- **Slippery or sticky** Acceleration and friction.
- **Sluggish or twitchy** Speed and input delay.
- **Too hard or too easy** Enemy speed, damage and spawn rate.

<!-- kicker: Assets -->
## Art, Sound and Music

- **Sprites** Bring a PNG and say what it's for. It becomes a header file the game includes, with a preview image to check.
- **Sound effects** Coin, jump, laser, explosion, powerup, hit and blip, each with variations. Ask for another one for a different take on the same sound.
- **Music** Describe the tune, or write it yourself as text.

Images, sounds and music you bring go in as they are. When Claude makes art itself, it makes original characters.

### Writing a Song

A song is a text file with up to four lines. One step is a 16th note, `.` is a rest, `-` holds the note and `|` is only there for reading.

```text
tempo 120
lead square: C5 . E5 . G5 - - . | E5 . C5 . D5 - - .
bass saw:    C3 - . . G2 - . .  | A2 - . . F2 - . .
drums:       k . h . s . h .    | k . h k s . h h
```

Lines can be `square`, `saw`, `triangle` or `noise`, or a line called `drums` using `k`, `s` and `h`. A shorter line repeats under the longer ones.

<!-- kicker: Limits -->
## Console Limits

| Console | Screen | Worth knowing |
|---|---|---|
| DS | 256x192, two screens | The top screen is the main one. Built on libnds through BlocksDS |
| PS1 | 320x240 | No floating point unit and 2 MB of RAM, so keep floats out of hot loops |
| PSP | 480x272 | Colors are written `0xAABBGGRR` |
| PS2 | 640x448 | Needs a BIOS. No sprite, sound or music helpers yet |
