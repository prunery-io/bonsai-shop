# How It Works

What Cartridge runs under the hood, and what it will never do with your games.

<!-- kicker: Under the hood -->
## The Pieces

- **Toolchains run in Docker** Pinned by digest, which gives every platform the same builds.
- **Games run in RetroArch** One core per console and a config of their own. Your existing RetroArch setup stays as it is.
- **Claude checks its work without a window** The same emulator core runs in the background with no window or sound. It can run while you play, and never touches your window or your saves. It starts from a copy of your in-game save. On Windows it plays muted in a window.
- **Memory tools read save states** Value searches pull the console's memory out of a save state, which is why they work on every emulator.
- **Your files stay untouched** Every put-back writes a new `-mod` copy next to the original.
- **RetroArch listens on your network** While a game runs, its virtual gamepad port, and on Windows its command port, accept connections from other machines on the same network. Play on a network you trust.
- **Changes are verified** Emulator cores are hash-locked on their first download. Test programs check every save state layout, and each check has a control that has to fail.

| | DS | PS1 | PSP | PS2 |
|---|---|---|---|---|
| Emulator core | melonDS DS | PCSX ReARMed | PPSSPP | LRPS2 |
| Toolchain | BlocksDS | PSn00bSDK | pspdev | ps2dev |

<!-- kicker: When it breaks -->
## Troubleshooting

A failed command prints its own fix. For anything else, [FIXES.md](https://github.com/prunery-io/bonsai-shop/blob/main/cartridge/FIXES.md) lists every known problem with its cause and fix, and Claude checks it whenever something breaks. [GAMES.md](https://github.com/prunery-io/bonsai-shop/blob/main/cartridge/GAMES.md) tracks which commercial games have been tried and what worked on each.

<!-- kicker: Legal -->
## Your Games, Your Copies

Cartridge is for making your own games and modifying copies of games you own. It ships no games.

- It never downloads games, BIOS files or keys, and the repository holds no copyrighted game data.
- It doesn't decrypt anything, and encrypted files inside a game are skipped and reported.
- Modified games are written as new files next to the originals. To share a mod, share a patch.
- Nintendo DS is a trademark of Nintendo. PlayStation, PS1, PSP and PlayStation 2 are trademarks of Sony Interactive Entertainment. Cartridge isn't affiliated with or endorsed by either company.

<!-- kicker: Thanks -->
## Credits

None of these projects are bundled with Cartridge. Toolchains arrive as Docker images, and emulator cores come from the libretro buildbot during setup. The full list with licenses is in the [README](https://github.com/prunery-io/bonsai-shop/tree/main/cartridge#credits).

- **Emulation** [RetroArch](https://github.com/libretro/RetroArch), [melonDS DS](https://github.com/JesseTG/melonds-ds), [PCSX ReARMed](https://github.com/libretro/pcsx_rearmed), [PPSSPP](https://github.com/hrydgard/ppsspp), [LRPS2](https://github.com/libretro/ps2) and [PCSX2](https://github.com/PCSX2/pcsx2).
- **Toolchains** [BlocksDS](https://github.com/blocksds/sdk), [maxmod](https://github.com/blocksds/maxmod), [PSn00bSDK](https://github.com/Lameguy64/PSn00bSDK), [pspdev](https://github.com/pspdev/pspsdk), [ps2dev](https://github.com/ps2dev/ps2sdk) and [gsKit](https://github.com/ps2dev/gsKit).
- **Files and media** [ndspy](https://github.com/RoadrunnerWMC/ndspy), [FFmpeg](https://ffmpeg.org), [x264](https://www.videolan.org/developers/x264.html), [7-Zip](https://www.7-zip.org) and [xorriso](https://www.gnu.org/software/xorriso/).
- **Cheats** [libretro-database](https://github.com/libretro/libretro-database).
- **Sound effects** Follow [sfxr](https://drpetter.se/project_sfxr.html) and its classic presets, Copyright (c) 2007 Tomas Pettersson, MIT License.
- **Inspiration** [romdev](https://github.com/monteslu/romdev), [emucap](https://github.com/mcpads/emucap) and the [DuckStation Claude plugin](https://github.com/sadnescity/duckstation-claude-plugin), whose work with agents inside emulators inspired the memory search, frame-exact input and guarded writes.

## License

Copy it, change it and use it anywhere. You can't sell Cartridge, or sell something that's mostly Cartridge. The games you make with it are yours. The full terms are in its [LICENSE](https://github.com/prunery-io/bonsai-shop/blob/main/cartridge/LICENSE): MIT with the Commons Clause.
