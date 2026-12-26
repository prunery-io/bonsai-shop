# Modding Games

Change the art, text, sound and video in a copy of a game you own.

> Cartridge works on files you give it. It never downloads games, BIOS files or keys, and it doesn't decrypt anything.

<!-- kicker: Walkthrough -->
## Swap the Art

<!-- demo: mod -->
```text
> Pull the sprites out of Star Quest (USA).nds

  Ran cart rip "Star Quest (USA).nds"

The art is in Star Quest (USA) art, as PNG folders for characters, backgrounds and tile sheets. Edit any of them in your image app and keep the file names.

> I recolored the hero, put it back in

  Ran cart paint "Star Quest (USA) art"

Wrote Star Quest (USA)-mod.nds with your new hero. The original file is untouched.

> Play it

  Ran cart play "Star Quest (USA)-mod.nds"

It's running with the recolored hero.
```

<!-- kicker: Talk to it -->
## Things to Say

| Say | What happens |
|---|---|
| "Open up my copy of this game" | A `.nds`, `.cue` or `.iso` is unpacked into its files |
| "Pull all the sprites out of this game" | Every image in a standard format is exported to PNG |
| "Grab the art on screen right now" | The sprites and textures loaded in the running game are captured |
| "I edited the sprites, put them back in" | A `-mod` copy is written with only the changed pixels |
| "Change the menu text" | The text is found and rewritten in the space the game allows |
| "Swap the title music" or "Use my clip as the intro" | Audio or video is replaced at the original length |
| "Upscale this game's textures" | Textures are bundled for an image model, then checked and installed |

<!-- kicker: The rules -->
## How Put-Backs Work

A put-back is the step that writes your edits into a copy of the game.

- **New file every time** Each put-back writes `<name>-mod` next to the original. A second one writes `-mod2`, never over the first.
- **Only changes go back** Art put-backs rewrite only the pixels that changed, snapped to colors the image already uses. Pick colors from the image itself.
- **Stacking changes** Each put-back starts from the game its rip came from. To combine art, sound and text, rip from the newest `-mod` and put back into that.
- **Sharing** To share a mod, share a patch.

<!-- kicker: By type -->
## Art

Claude gets art out of a game in two ways. Ripping reads the standard formats straight off the game file: DS Nitro graphics, PS1 TIM, PSP GIM, TIM2 on PSP and PS2, PNG and BMP, including inside gzip archives. A game with its own format comes back with nothing found; grab from the running game instead.

Grabbing works on any game whatever its format, because it captures what's loaded at that moment. Move to the screen with the art you want, then grab. Repeat in a few spots to collect a full set.

### Textures and Upscaling

On PSP, Claude can dump what's on screen as a texture pack, and edited PNGs go back in with the same names. For upscaling, textures are bundled into zips with a prompt for an image model. Results that come back redrawn, shifted or recolored are rejected, and the rest go in.

## Text

Claude finds the text you saw first, then exports the game's text to a file you edit. DS text can grow. PS1 and PSP text has to fit the space it had, and a failure says how much to cut. Text that isn't stored as letters is a picture, and it's changed as art.

## Sound and Music

Sounds and music come out as WAV files, plus MIDI for DS music, but only the WAVs you change go back. DS and PS1 CD tracks can be any length; other PS1 and PSP sounds are cut to fit their old slot. PSP `.at3` audio can't go back in.

## Video

Movies come out as MP4, and edited clips go back at the original's length and size, squeezed to fit. That works for PS1 STR and PSP PMF; DS movies are export only.

<!-- kicker: Per console -->
## Console Notes

- **DS** The unpacked folder has `data/` with the game's files, `arm9.bin` with the main code and `banner.bin` with the title and icon. DSi-enhanced games rebuild as their DS half; DSi-only games can't be rebuilt.
- **PS1** `files/` holds the disc contents and `layout.xml` the order. Keep file sizes the same unless you know the game reads them by name.
- **PSP** Files come out of the ISO as they are. Same size or smaller keeps them in place, and new files can't be added. A game that hangs after an art put-back checks its archives; use texture packs for it instead.
- **PS2** `.iso` only. Keep `.IRX` and `.ELF` files the same size. On a two-layer disc every edited file has to fit its old space.
