# Commands

Every `cart` command, for running Cartridge yourself. Claude runs the same commands when you talk to it.

Each command prints a single line: what happened, or what broke and the command that fixes it. Run `cart` on its own for the list and `cart doctor` to check your setup.

<!-- kicker: Setup -->
## Setup

| Command | What it does |
|---|---|
| `cart setup` | Installs or checks everything Cartridge needs. Safe to rerun |
| `cart doctor` | Checks the setup and names anything missing |

<!-- kicker: Make and play -->
## Making and Playing

| Command | What it does |
|---|---|
| `cart new <ds\|ps1\|psp\|ps2> <name>` | Starts a project from that console's starter |
| `cart build [folder]` | Builds the game |
| `cart play [folder or game file]` | Builds if needed and runs it in RetroArch. `--mute` keeps the sound off |
| `cart play --headless [folder or game file]` | The same with no window or sound, even while a game window is open. macOS and Linux |
| `cart look` | Saves a screenshot to `~/.cartridge/look.png` |
| `cart look --check` | Prints `drawing`, `blank` or `same frame`, with no image |
| `cart press right:800 cross` | Holds right for 800 ms, then taps cross. `a+b` presses together |
| `cart press right:10f` | Holds right for exactly 10 frames, then stays paused |
| `cart press a wait:500 look tap:128,96 save` | Runs several steps in one go. Steps can also be `look`, `look:name`, `tap:x,y`, `save` and `load`, and `cart press - < steps.txt` reads a long list |
| `cart tap <x> <y>` | Touches the DS lower screen, `0 0` to `255 191`. Takes `:ms` or `:10f` like a press |
| `cart pause` | Pauses, or resumes after a frame-exact press |
| `cart save` / `cart load` | Saves or loads a state |
| `cart reset` / `cart stop` | Restarts or closes the game |
| `cart sheet <out.png> <pictures or folders>` | Puts pictures on one sheet. `--labels` names them, `--distinct` leaves out blanks and repeats, `--across 4` sets the row |
| `cart sprite <png> [WxH] [colors]` | Turns a PNG into a header the game can draw |
| `cart sfx <kind> [number]` | Generates a sound effect: coin, jump, laser, explosion, powerup, hit or blip |
| `cart song <file.txt>` | Turns a song written as text into music |

<!-- kicker: Mod -->
## Modding

| Command | What it does |
|---|---|
| `cart unpack <game> [folder]` | Unpacks a `.nds`, `.cue`, `.bin` or `.iso` into its files |
| `cart repack <folder>` | Rebuilds it as `<name>-mod` |
| `cart rip <game> [folder]` | Exports the game's art to PNG folders |
| `cart grab [folder]` | Captures the art loaded in the running game |
| `cart paint <art folder>` | Puts edited PNGs back into a `-mod` copy |
| `cart textures dump` / `pack` / `off` | PSP texture packs: dump what's on screen, install edits, remove them |
| `cart upscale bundle <folder> [2\|4]` | Packages textures with a prompt for an image model |
| `cart upscale take <zip or folder>` | Checks what came back and keeps the good ones |
| `cart sounds <game> [folder]` | Exports sound and music as WAV |
| `cart dub <sound folder> [new game]` | Puts changed WAVs back |
| `cart listen [seconds] [file.wav]` | Records what the running game sounds like |
| `cart words <game> find "text"` | Finds where text is stored |
| `cart words <game> [folder]` | Exports the game's text to `words.txt` |
| `cart rewrite <words folder>` | Puts edited text back |
| `cart videos <game> [folder]` | Exports movies as MP4 |
| `cart splice <video folder> [new game]` | Puts edited clips back at the original length |
| `cart character <who> <new name> <art folder> [game folder]` | Puts drawn art and a new name on a character, in a supported game you build from source |
| `cart formats [project folder]` | Compares changed pictures and sounds with git's copy and names any in another format |
| `cart leftovers <folder> <words>` | Lists text a player can read that still has those words. Takes a source project or a `cart words` folder |

A `look` step saves numbered pictures to `~/.cartridge/looks`, which starts over each time. `--to <folder>` keeps them somewhere else.

After `cart play --headless`, commands go to that game until `cart stop --headless`. Add `--window` to any of them to reach the game window instead. A headless game keeps everything it writes in `~/.cartridge/headless`: pictures, saves, cheats, freezes and texture packs.

<!-- kicker: Memory -->
## Memory and Cheats

| Command | What it does |
|---|---|
| `cart find <number>` | Searches memory for a value, then narrows on each new number |
| `cart find start` | Starts a search from every address, for a value you can't see |
| `cart find less\|more\|same\|changed\|+n\|-n` | Narrows by how the value moved |
| `cart find new <number>` | Starts the search over |
| `cart freeze <address>:<size> <value>` | Pins a value. `cart freeze` lists them, `cart freeze off [address]` releases |
| `cart cheats [game file]` | Lists known cheats for the running game or a file |
| `cart cheats on <n>` / `off [n]` | Switches cheats on or off |
| `cart peek <address> <bytes>` | Reads memory. DS and PS1 |
| `cart poke <address> <bytes> --expect <bytes>` | Writes memory only if the current bytes match. DS and PS1 |

<!-- kicker: Handheld -->
## Handheld

| Command | What it does |
|---|---|
| `cart handheld play [folder or game file]` | Copies the game to the handheld and starts it |
| `cart handheld look` | Screenshots the handheld |
| `cart handheld press <buttons>` | Presses buttons on the handheld |
| `cart handheld stop` | Closes the game on the handheld |
