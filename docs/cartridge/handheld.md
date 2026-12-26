# Handheld

Play a Cartridge game on an Android handheld that runs RetroArch, such as a Miyoo Flip, Retroid or Odin.

<!-- kicker: Walkthrough -->
## Send It Over

<!-- demo: handheld -->
```text
> Put dodge on my handheld

  Ran cart handheld play dodge

dodge is running on the handheld.

> What's it showing?

  Ran cart handheld look

The yellow square in the middle of the purple sky, waiting for input.
```

<!-- kicker: Before you start -->
## What It Needs

- **USB debugging** Turn it on in the handheld's Settings, under Developer options, and plug it in over USB.
- **RetroArch and the core** The handheld needs RetroArch and the core for the console: melonDS DS for DS, PCSX ReARMed for PS1 and PPSSPP for PSP. Get a missing core in RetroArch under Online Updater, then Core Downloader.

<!-- kicker: Talk to it -->
## Things to Say

| Say | What happens |
|---|---|
| "Put it on my handheld" | The game is copied over and started |
| "What's it showing?" | Claude reads the handheld's screen |
| "Press start on it" | Buttons get pressed on the handheld |
| "Close it" | The game stops on the handheld |

<!-- qa -->
## Questions

**It opens to RetroArch's menu instead of the game.**

The core for that console isn't on the handheld. Download it in RetroArch, then try again.

**It runs on my computer but chugs on the handheld.**

Because the handheld is slower, ask Claude to do less each frame, with fewer objects or smaller redraws.
