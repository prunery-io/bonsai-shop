# Cartridge

**Make and mod Nintendo DS, PlayStation, PSP and PlayStation 2 games by talking to Claude.**

[![License: MIT with Commons Clause](https://img.shields.io/badge/license-MIT%20with%20Commons%20Clause-blue.svg)](LICENSE)
![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d97757)
![Platforms](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)

Full docs: [shop.prunery.io/cartridge](https://shop.prunery.io/cartridge/).

Tell Claude the jump feels floaty, and it changes the code, rebuilds the game, plays it in an emulator
and looks at the screen to check. Hand it a copy of a game you own and ask for infinite lives, a new
title theme or your own art on the main character.

Cartridge is a [Claude Code](https://claude.com/claude-code) plugin. Under the hood it's one command line
tool, `cart`, that knows every toolchain, emulator and file format involved and answers each command
in a single line. Claude spends the session on your game instead of working out how to build a PS1
disc.

## Features

- 🕹️ **Make homebrew games** for DS, PS1, PSP and PS2, starting from a small project you can steer.
  Bring a PNG and it becomes a sprite; describe a sound or a tune and it gets generated. No C
  experience needed.
- 🎮 **Play and test** in RetroArch. Claude presses buttons, takes screenshots, saves and loads states,
  and can step input frame by frame so a sequence of presses always plays out the same way. When Claude
  checks its own work it plays with no window or sound, even while you're playing in one.
- 🎨 **Mod games you own.** Pull out art, text, sound, music and video, edit them anywhere, and get a
  modified copy of the game back. Only what you changed gets written.
- 🔍 **Find values in memory**, like lives, health or money, by narrowing them down as they change.
  Works on every console.
- 🧊 **Freeze values and use cheats** from libretro's cheat database, through each emulator's own cheat
  engine.
- ✨ **Upscale textures** with an image model. Results that come back redrawn, shifted or recoloured are
  rejected, and the rest become PPSSPP or PCSX2 texture packs.
- 📱 **Play on an Android handheld** that runs RetroArch, straight over USB.

## Requirements

- [Claude Code](https://claude.com/claude-code)
- One of:
  - macOS with [Homebrew](https://brew.sh)
  - Windows 10 or 11 with `winget` (experimental)
  - x86_64 Linux with Docker Engine and RetroArch from your package manager. ImageMagick is optional
    and keeps screenshots small. PSP and headless play haven't been tested on Linux yet.
- About 5 GB of disk space for Docker, RetroArch and the toolchains
- For PS2 games, a BIOS dumped from your own console. The PS2 core can't boot without one, and a BIOS
  can't be shared.

On macOS and Windows, setup installs Docker Desktop, RetroArch, the emulator cores and the toolchains
for you. On Linux it checks for Docker and RetroArch and prints the install command for your distro,
then fetches the cores and toolchains itself.

## Installation

In Claude Code:

```
/plugin marketplace add prunery-io/bonsai-shop
/plugin install cartridge@bonsai-shop
```

On Claude Code 2.1.275 or later, one command does both:

```
/plugin install cartridge --marketplace prunery-io/bonsai-shop
```

From a terminal:

```bash
claude plugin install cartridge --marketplace prunery-io/bonsai-shop
```

The marketplace also takes a full Git URL, such as `https://github.com/prunery-io/bonsai-shop.git`.

To run a local checkout without installing it:

```bash
git clone https://github.com/prunery-io/bonsai-shop.git
claude --plugin-dir ./bonsai-shop/cartridge
```

Then say **"set me up"**. Setup reports anything that still needs a click from you, such as Docker
Desktop's first-run screen.

## Quick start

```
> make me a ps1 game called dodge
> make the square faster and add a jump
> show me
> hold right for half a second and show me again
```

Claude creates the project, runs it and replies in game terms, like "jump is floatier, hang time about
doubled". The project is a regular folder of C code, so you can open it and edit it yourself too.

## Things to say

### Making games

| Say | What happens |
|---|---|
| "Make me a DS game called *starfall*" | A starter project is created and running |
| "It feels floaty" or "Make it harder" | The numbers behind the feel get tuned |
| "Use this picture as the player" | The PNG becomes a sprite the game can draw |
| "Add a coin sound" or "Make some music for it" | The sound or song is generated and wired in |
| "Hold right for a second and show me" | Buttons get pressed and you get a screenshot |

### Modding games you own

| Say | What happens |
|---|---|
| "Open up my copy of this game" | A `.nds`, `.cue` or `.iso` is unpacked into its files |
| "Pull all the sprites out of this game" | Every image in a standard format is exported to PNG |
| "Grab the art on screen right now" | The sprites and textures loaded in the running game are captured |
| "I edited the sprites, put them back in" | A `-mod` copy is written with only the changed pixels |
| "Change the menu text" | The text is found and rewritten in the space the game allows |
| "Swap the title music" or "Use my clip as the intro" | Audio or video is replaced at the original length |
| "Upscale this game's textures" | Textures are bundled for an image model, then checked and installed |

### Memory and cheats

| Say | What happens |
|---|---|
| "Find where it stores my lives" | Memory is searched and narrowed as the value changes |
| "Give me infinite health" | The game's known cheats are looked up and the right one switched on |
| "Freeze my money at 9999" | The value is pinned through the emulator's cheat engine |
| "Put it on my handheld" | The game is copied to an Android handheld and started there |

Mods are tested in emulators. They aren't checked on real consoles.

## Using `cart` directly

The skills turn requests into `cart` commands, and you can run them yourself. Each one prints a single
line: what happened, or what broke and the command that fixes it.

```bash
cart new psp racer              # start a project from the PSP starter
cart play racer                 # build it and run it in RetroArch
cart play --headless racer      # the same, with no window or sound (macOS and Linux)
                                # commands go to it until `cart stop --headless`; --window picks the window
cart press right:800 cross      # hold right for 800 ms, then tap cross
cart press right:10f            # hold right for exactly 10 frames, then stay paused
cart press a wait:500 look tap:128,96 look    # several steps, with numbered pictures
cart tap 128 96                 # touch the DS's lower screen
cart look                       # screenshot to ~/.cartridge/look.png
cart look --check               # "drawing", "blank" or "same frame", no image needed
cart save                       # save a state (cart load brings it back)
```

Finding and changing values in a running game:

```bash
cart find 3                     # search for the value 3, say your lives
cart find 2                     # lose a life, keep the addresses that now hold 2
cart find start                 # for a value you can't see, start from every address
cart find less                  # then narrow by how it moved: less, more, same, changed, +5, -1
cart freeze 0x000F448C:2 99     # pin a 2-byte value at 99 (the game restarts where you were)
cart freeze off                 # let go of everything
cart cheats                     # known cheats for the running game, with their addresses
cart cheats on 3                # switch cheat 3 on
cart poke 143c0 10 --expect 0e  # write a byte only if the byte there now is 0e
```

Modding:

```bash
cart rip "My Game (USA).nds"            # export the art to PNG folders
cart paint "My Game (USA) art"          # put edited PNGs back as My Game (USA)-mod.nds
cart words "My Game (USA).cue" find "NEW GAME"
cart sounds "My Game (USA).iso"         # export sound and music as WAV
cart textures dump                      # PSP: dump what's on screen for a texture pack
cart upscale bundle "My Game textures"  # package textures for an image model
cart sheet all.png shots --labels       # put a folder of pictures on one sheet
cart leftovers my-project "old hero"    # text that still has the old name
cart formats my-project                 # changed art that no longer matches the format git has
```

Run `cart` on its own for the full command list, and `cart doctor` to check your setup.

## Supported consoles

| | DS | PS1 | PSP | PS2 |
|---|---|---|---|---|
| Emulator core | melonDS DS | PCSX ReARMed | PPSSPP | LRPS2 |
| Toolchain | BlocksDS | PSn00bSDK | pspdev | ps2dev |
| Make games | Yes | Yes | Yes | Yes, without the sprite and sound helpers |
| Art, text and sound | Yes | Yes | Yes | Art and files |
| Video | Export only | Yes | Yes | No |
| Texture packs | No | No | Yes | In standalone PCSX2 |
| `find` | Yes | Yes | Yes | Yes |
| `freeze` and `cheats` | Yes | Yes | Yes | No |
| `peek` and `poke` | Yes | Yes | Use `find` and `freeze` | No |
| Needs a BIOS | No | No | No | Yes |

[GAMES.md](GAMES.md) tracks which commercial games have been tried and what worked on each.
[FIXES.md](FIXES.md) lists every known problem with its fix, and Claude checks it whenever something
breaks. [ARCHITECTURE.md](ARCHITECTURE.md) covers how the pieces fit together.

## How it works

- **Toolchains run in Docker**, pinned by digest, so every platform produces the same builds.
- **Games run in RetroArch** with one core per console and a config of their own, so your existing
  RetroArch setup stays as it is. With `--headless` the same core runs on its own, keeps its own saves,
  cheats and texture packs, and can run while you play in a window.
- **Memory tools read save states.** `find` pulls the console's RAM out of a save state, which is why
  it works where an emulator doesn't share memory with RetroArch.
- **Your files stay untouched.** Every put-back writes a new `-mod` copy next to the original.
- **RetroArch listens on your network while a game runs.** Its virtual gamepad port, and on Windows
  its command port, accept connections from other machines on the same network. Play on a network you
  trust.
- **Changes are verified.** Emulator cores are hash-locked on their first download. Test programs in `tests/` check
  every save state layout, and each check has a control that has to fail.

## Updating and uninstalling

```bash
claude plugin marketplace update bonsai-shop
claude plugin update cartridge@bonsai-shop
claude plugin uninstall cartridge@bonsai-shop
```

Emulator cores, config, save states and screenshots live in `~/.cartridge`. Delete that folder to
remove them too.

## Legal

Cartridge is for making your own games and modifying copies of games you own. It ships no games.

- It never downloads games, BIOS files or keys, and this repository holds no copyrighted game data.
- It doesn't decrypt anything. Encrypted files inside a game are skipped and reported.
- Modified games are written as new files next to the originals. To share a mod, share a patch.
- Nintendo DS is a trademark of Nintendo. PlayStation, PS1, PSP and PlayStation 2 are trademarks of
  Sony Interactive Entertainment. Cartridge isn't affiliated with or endorsed by either company.

## Credits

None of these projects are bundled here. Toolchains arrive as Docker images, and emulator cores come
from the libretro buildbot during setup.

| Project | Used for | License |
|---|---|---|
| [RetroArch](https://github.com/libretro/RetroArch) | Running every console | GPL-3.0 |
| [melonDS DS](https://github.com/JesseTG/melonds-ds) | DS emulation | GPL-3.0 |
| [PCSX ReARMed](https://github.com/libretro/pcsx_rearmed) | PS1 emulation | GPL-2.0 |
| [PPSSPP](https://github.com/hrydgard/ppsspp) | PSP emulation and texture pack naming | GPL-2.0-or-later |
| [LRPS2](https://github.com/libretro/ps2) and [PCSX2](https://github.com/PCSX2/pcsx2) | PS2 emulation and GS memory layout | GPL-3.0 |
| [BlocksDS](https://github.com/blocksds/sdk) | DS toolchain | MIT, zlib and CC0 by component |
| [maxmod](https://github.com/blocksds/maxmod) | DS sound and music | ISC |
| [PSn00bSDK](https://github.com/Lameguy64/PSn00bSDK) | PS1 toolchain | MPL-2.0, with GPL tools |
| [pspdev](https://github.com/pspdev/pspsdk) | PSP toolchain | BSD-3-Clause |
| [ps2dev](https://github.com/ps2dev/ps2sdk) and [gsKit](https://github.com/ps2dev/gsKit) | PS2 toolchain | AFL-2.0 |
| [ndspy](https://github.com/RoadrunnerWMC/ndspy) | Reading and rebuilding DS games | GPL-3.0 |
| [FFmpeg](https://ffmpeg.org) and [x264](https://www.videolan.org/developers/x264.html) | Audio and video | LGPL and GPL |
| [7-Zip](https://www.7-zip.org) and [xorriso](https://www.gnu.org/software/xorriso/) | Disc images | LGPL and GPL-3.0 |
| [libretro-database](https://github.com/libretro/libretro-database) | Cheat codes, fetched per game | CC BY-SA 4.0 |

Building from source works with [pokeplatinum](https://github.com/pret/pokeplatinum), a decompilation by
[pret](https://pret.github.io/) and its contributors. Cartridge doesn't include any of their work and isn't
affiliated with them.

The sound effect generator follows [sfxr](https://drpetter.se/project_sfxr.html) and its classic
presets. sfxr is Copyright (c) 2007 Tomas Pettersson, released under the MIT License.

Thanks to [romdev](https://github.com/monteslu/romdev), [emucap](https://github.com/mcpads/emucap) and
the [DuckStation Claude plugin](https://github.com/sadnescity/duckstation-claude-plugin), whose work
with agents inside emulators inspired the memory search, frame-exact input and guarded writes here.

## License

Copy it, change it and use it anywhere. You can't sell Cartridge, or sell something that's mostly
Cartridge. The games you make with it are yours. The full terms are in [`LICENSE`](LICENSE): MIT
with the Commons Clause.
