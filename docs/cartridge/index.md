# Cartridge

A Claude Code plugin for making and modding Nintendo DS, PlayStation, PSP and PlayStation 2 games by talking to Claude.

<!-- kicker: Why -->
## Straight to the Fun Part

You own a game and want your own character in it. Claude is happy to help and starts by working out how the disc is laid out, where the art lives, and which tool might open it. It writes a script that's close, then writes another one. Your tokens are going fast and you haven't changed a pixel.

Cartridge already knows that part. Every file format, emulator, and toolchain it supports sits behind one command line tool, `cart`. Claude runs a command and gets one line back, and the same command works the same way each time. What you spend goes to the mod.

It doesn't replace anything you use, and there's no MCP server to run. Edit the art in your own image app. Your RetroArch setup stays as it is, and so does the original game, because every change goes into a copy.

You don't have to be much of a gamer, either. Taking a game apart to see what happens is fun by itself.

<!-- kicker: What it does -->
## Talk About the Game

Tell Claude the jump feels floaty, and it changes the code, rebuilds the game, plays it in an emulator and looks at the screen to check. Hand it a copy of a game you own and ask for infinite lives, a new title theme or your own art on the main character.

- **Make games** Start a homebrew game for DS, PS1, PSP or PS2 from a small working project. Bring a PNG and it becomes a sprite; describe a sound or a tune and it gets generated.
- **Play and test** Games run in RetroArch, where Claude presses buttons, takes screenshots, and saves and loads states.
- **Mod games you own** Pull out art, text, sound, music and video, edit them anywhere, and get a modified copy back.
- **Find values** Lives, health or money, narrowed down as they change in the game. Works on every console.
- **Cheats and freezes** Switch on a game's known cheats, or pin any value you found.
- **Upscale textures** An image model redraws textures in more detail, and any result that changes the art is rejected.
- **Handhelds** Play on an Android handheld that runs RetroArch, straight over USB.

<!-- kicker: Before you start -->
## Requirements

- **Claude Code** In the terminal, or the Code tab of the Claude desktop app.
- **A computer** macOS with [Homebrew](https://brew.sh), Windows 10 or 11 with `winget`, or x86_64 Linux with Docker Engine and RetroArch from your package manager.
- **Disk space** About 5 GB for Docker, RetroArch and the toolchains.
- **A PS2 BIOS** Only for PS2 games, dumped from your own console. It can't be downloaded or shared.

<!-- kicker: Step 1 -->
## Install

In Claude Code, run these two commands:

```text
/plugin marketplace add prunery-io/bonsai-shop
/plugin install cartridge@bonsai-shop
```

Or from a terminal:

```bash
claude plugin install cartridge --marketplace prunery-io/bonsai-shop
```

<!-- kicker: Step 2 -->
## Set Up

Say **set me up**. On macOS and Windows, setup installs Docker Desktop, RetroArch, the emulator cores and the toolchains. On Linux it checks for Docker and RetroArch, prints the install command for your distro if one is missing, then fetches the rest itself.

<!-- demo: setup -->
```text
> Set me up

  Ran cart setup

Almost there. Docker Desktop is installed but needs one click from you: open it, finish its welcome screen, then tell me.

> Done

  Ran cart setup

You're set. Say make me a DS game to start.

PS2 also needs a BIOS from your own console, dropped in the folder setup named. The other consoles work without one.
```

<!-- kicker: Step 3 -->
## Make Something

Say what you want in plain words. The project Claude makes is a regular folder of C code you can open and edit yourself.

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

<!-- kicker: Consoles -->
## What Works Where

| | DS | PS1 | PSP | PS2 |
|---|---|---|---|---|
| Make games | Yes | Yes | Yes | Yes, without the sprite and sound helpers |
| Art, text and sound | Yes | Yes | Yes | Art and files |
| Video | Export only | Yes | Yes | No |
| Texture packs | No | No | Yes | In standalone PCSX2 |
| Find values | Yes | Yes | Yes | Yes |
| Freeze and cheats | Yes | Yes | Yes | No |
| Needs a BIOS | No | No | No | Yes |

Mods are tested in emulators and aren't checked on real consoles.

<!-- kicker: Later -->
## Update and Uninstall

```bash
claude plugin marketplace update bonsai-shop
claude plugin update cartridge@bonsai-shop
claude plugin uninstall cartridge@bonsai-shop
```

Emulator cores, config, save states and screenshots live in `~/.cartridge`. Delete that folder to remove them too.
