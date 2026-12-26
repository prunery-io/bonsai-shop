# Architecture

## One command, thin skills

`bin/cart` does all the work and prints one line per command. The skills only map plain requests to
`cart` calls. That keeps a session cheap: Claude doesn't explore or rediscover how to build anything,
and a failure comes back as one line with its fix attached.

## Build in Docker, play in RetroArch

- **Toolchains run in Docker**, so every platform builds the same way. DS uses the official BlocksDS
  image and PSP the official pspdev image. PS2 uses the official ps2dev image, pinned by digest, plus
  `make` (`toolchains/ps2/Dockerfile`). On Linux every container runs as your user with `HOME=/tmp`,
  since Docker Engine would otherwise leave root-owned files in your game folders. Rootless Docker
  already maps root to your user, so it gets no `--user`.
- **PS1 uses PSn00bSDK's own release zips**, baked into `toolchains/ps1/Dockerfile`. Distro MIPS
  compilers produce code an R3000 can't run (see `FIXES.md`). The zips are x86_64 only, so the PS1
  image is amd64 and runs under Rosetta on Apple Silicon. The same image carries 7-Zip and xorriso for
  PSP unpacking, and FFmpeg with x264 for sound and movies.
- **Every console plays in RetroArch**, with melonDS DS, PCSX ReARMed, PPSSPP and LRPS2 (libretro's
  PCSX2). One emulator means one control surface, and the same cores run on Android handhelds. LRPS2
  needs a real BIOS and has no texture replacement, so PS2 texture packs go through standalone PCSX2.
  PS1 needs no BIOS file, because the core's HLE BIOS runs PSn00bSDK output.
- **`cart` drives RetroArch through a pipe on its stdin** for screenshots, save, load, reset, memory
  and frame advance, and reads replies from its stdout. RetroArch's command port has no bind setting
  and would listen on every network interface, so it stays off on macOS and Linux. Windows has no
  stdin interface and still uses the port, so on Windows anything on the same network can reach it
  while a game runs.
- **Button presses go to RetroArch's virtual gamepad port**, the one port left open. It only takes
  button state, but it also listens on every interface, so anything on the same network can press
  buttons in a running game. The session lives in `~/.cartridge/session.json`.
- **Downloads are checked.** Toolchain images are pinned by digest and the PS1 image's downloads by
  SHA-256. Emulator cores come from libretro's buildbot over HTTPS and aren't pinned: setup trusts
  the first copy it gets, records its hash in `~/.cartridge/cores.lock`, and every launch refuses a
  core that changed since.
- **RetroArch gets its own config** at `~/.cartridge/retroarch.cfg`, rewritten on every launch, so a
  user's own RetroArch setup is never touched.

## Playing with no window

`cart play --headless` runs the same emulator core without RetroArch. `bin/headless.py` loads the libretro
core into a background process of its own, on the host, with the standard library only.

- **Same commands.** It reads the commands RetroArch would, from a pipe open to your user only, so grab, find,
  freeze, cheats and the rest work on it unchanged. Each request carries an id that its answer repeats, so a
  late answer to a killed `cart` isn't taken for the next one's.
- **Beside a window.** Everything it writes is under `~/.cartridge/headless`: session, lock, pipe, pictures,
  saves, cheats, texture packs and searches. `use_headless` in `cart` points one run of `cart` there. A plain
  command goes to the headless game from its `cart play --headless` until its `cart stop`, and to the window
  otherwise. `--headless` and `--window` say it outright. A headless game that crashed keeps its claim, so
  commands fail then, and never land in a window somebody is playing in. Opening a window leaves a headless
  game running and says so.
- **Alive or not.** The process inherits a lock from the `cart` that starts it and holds it until it's gone.
  That can't go stale, and no other process can pass for it.
- **Time.** Between commands the game runs in real time, sleeping between frames. Presses and waits run as
  fast as the core can, counted in frames. A paused game takes no CPU, and after five minutes without a
  command a running one stands still until the next.
- **Consoles.** All four work. The cores are told there's no graphics card, and each one falls back to
  drawing in software. A core that can't gets a one-line `FAIL`.
- **Saves.** States and in-game saves go to `~/.cartridge/headless`. The first time a game runs there it
  copies the in-game save made in the window, and `cart load` falls back to the window's save state until it
  has one of its own. It never writes to the window's. States have the same format both ways. A copy or a
  state that's caught half-written is refused.
- **Ending.** `cart stop` asks, then kills after five seconds, which is safe with no graphics context. A
  process whose pipe is gone or was taken over by another session ends itself. A core that crashes ends the
  process through C's `_exit`, which keeps the system's crash dialog away. An in-game save that couldn't be
  written is named by `cart stop`.
- **Limits.** One headless game and one window per `CARTRIDGE_HOME`. Windows has no named pipe to use, so
  it's macOS and Linux only.

**`cart tap`** gives a headless DS game a pointer position. In a window it steers the core's touch cursor with
the right stick: into the nearest corner, then a counted number of frames each way, then R2.

## Games built from source

`cart build` also takes a clone of [pokeplatinum](https://github.com/pret/pokeplatinum), pret's
decompilation, which the user makes themself. `cart` knows it by its folders, so the clone needs no
`cartridge.json`.

- **The build** (`toolchains/platinum`) works on a copy of the clone in a Docker volume, or under
  `~/.cartridge/platinum` on Linux, because tens of thousands of small files crawl over a folder share.
  The clone is mounted read only, and only `build/` in it gets written. A `build` that's a link is refused.
- **The first build downloads** the compiler and libraries the project asks for. That one step has
  network and sees only the copy, which has no `.git`. Every later build is offline. A checkout that moves to
  other versions downloads again.
- **The copy follows file contents** and ignores dates. What the project fetched or generated is left out
  of the sync, so a later build can't delete it.
- **`cart character`** (`bin/character.py`, tools image) shrinks drawn art to two 80x80 poses per side with
  one 15-color palette, fits an icon to one of the game's shared palettes and sets the name. It makes
  every file in a folder beside the old ones and swaps them in once all of them are there.
- **`cart formats`** compares the header of every changed picture and sound with the copy git has. It never
  runs `git diff`, which would run commands named in the project's own git config.
  A build prints what it finds and carries on, since a new size can be meant.
- **`cart leftovers`** reads the project's JSON, or the `words.txt` that `cart words` writes, and skips keys,
  ids and `{codes}`. The words to look for always come from the user.

## Pulling art out

There are two routes, and both run in the tools image (`bin/rip.py`, `bin/grab.py`).

- **Rip** reads the game file and records where every image came from in `art.json`. It knows the
  standard formats: DS Nitro 2D (tiles, palettes, cells, screens) and 3D textures, PS1 TIM, PSP GIM,
  TIM2, PNG and BMP. That includes files inside NARC archives, Nintendo LZ compression and PSP gzip
  streams. Games with their own formats give nothing.
- **Grab** reads a save state, so it works for any game.
  - DS: rebuilds both engines' VRAM from the bank mapping, then exports every live sprite, every
    background layer and the textures on the 3D polygons drawn last frame.
  - PS1: walks the ordering tables in RAM and decodes each textured sprite and polygon with the exact
    texture page and palette it used. It also saves the screen as shown, in 15 or 24-bit colour.
  - PSP: replays the GPU display lists and decodes every bound texture, swizzled or not.
  - All three also scan RAM for standard images the game has unpacked.

Save state layouts were read from each emulator's source (melonDS `GPU::DoSavestate`, pcsx_rearmed
`SaveState`, PPSSPP's memory section). Test programs that draw known patterns pin them.

## Putting art back

- **Paint** (`bin/paint.py`) reads the `art.json` that rip leaves beside the PNGs. It says where each
  image lives: a path through the ROM's files, NARCs and LZ layers for DS, or a byte offset on the disc
  for PS1 and PSP. Only changed pixels are rewritten, snapped to the palette the image already uses, so
  nothing else sharing that palette moves. DS files go back through ndspy, with LZ streams re-stored
  literally. PS1 sectors get their EDC/ECC recomputed, and PSP data is written in place.
- **Texture packs** (`bin/texpack.py`, PSP only): the libretro PPSSPP core loads packs but can't dump
  them. The dump names each texture from a save state exactly as PPSSPP's replacer looks it up. The
  textures come from running the real display lists, found through the start and stop pointers in the
  state's `GPUCommon` section and started from the saved GPU register file.
- **PSP repack** (`bin/iso.py`, runs on the host): a changed file is written over its old sectors when
  it fits. A file that grew moves to the end, and its directory entry follows it.

## Sound, text and movies

All three work like the art side. Each piece comes out with a record of where it came from, gets
edited, and goes back into a `-mod` copy, where only what changed is written.

- **Sound** (`bin/audio.py`) handles DS SDAT streams and samples, with sequences exported as MIDI
  (export only). On PS1 it handles CD tracks (any length, with a new cue sheet), plus XA and VAB/VAG,
  which have to fit their slot (form 2 EDC is recomputed for XA). PSP VAG and PCM are written in place,
  and ATRAC is export only. SPU ADPCM is decoded in-house, because FFmpeg's `adpcm_psx` drops packets.
  `cart listen` records what the game plays, to check a dub by ear or by correlation.
- **Text** (`bin/words.py`) rebuilds DS BMG messages through NARC and LZ, so they can grow. Everything
  else is a scan for ASCII, UTF-8, Shift-JIS and UTF-16 runs that must fit their slot. PSP edits to
  `BOOT.BIN` are copied over the encrypted `EBOOT.BIN`'s slot, since that's what the emulator runs.
- **Movies** (`bin/video.py`) come out through FFmpeg. PS1 STR goes back through an in-house MDEC
  encoder that requantises each frame until it fits its sectors. PSP PMF goes back through x264 with
  per-GOP bitrate zones, keeping the ATRAC packs and the PSMF header byte for byte. DS Mobiclip is
  export only, and VX isn't supported at all.

## AI upscales

`bin/upscale.py` checks everything the image model touches, on the way out and on the way back.

- **Bundle** sends each texture already scaled to its target size and flattened onto a key colour that
  clashes with it. A texture that tiles carries its own wrapped edges around it, and key colour pads
  everything out to 2:1. The textures go out in small zips with a manifest and a prompt.
- **Take** undoes the padding and pulls the key colour back out of soft edges. It then checks shape,
  framing (a 1px drift is slid back), colour error weighted by alpha, soft edges on their own and tile
  seams.
- What passes keeps the original's colour, layout and transparency and gains only the model's fine
  detail. Near edges, the original wins outright.
- PSP keeps the large image for a texture pack, and rip folders get it shrunk back for `cart paint`.
  Results from an emulator's own dump folder (PPSSPP, PCSX2, DuckStation, Dolphin) are copied into
  that emulator's replacement folder.

## Memory, cheats and timing

- **Find** (`bin/memscan.py`, tools image) reads main RAM out of a save state, using the section
  layouts grab already pins:
  - melonDS `NDSG` plus 4 bytes, the DS's 4 MB at 0x02000000
  - pcsx_rearmed's RAM block, printed at RetroArch's physical addresses
  - PPSSPP's `Memory` section, from 0x08000000
  - LRPS2's EE RAM

  Reading a state works where RetroArch has no memory map (PSP, PS2), at the cost of one state save per
  step. Sizes 1, 2 and 4 are searched together at aligned addresses. The candidates and the last RAM
  snapshot stay in `~/.cartridge/find/<game>/`, so relative steps like `less`, `more` and `+n` compare
  against the previous step.
- **Freeze and cheats** use the cores' own cheat engines instead of RetroArch's memory writes. `cart`
  writes `~/.cartridge/cheats/<core>/<game>.cht` with every entry switched on, and RetroArch hands each
  code to the core at boot (`apply_cheats_after_load`). A freeze becomes the console's native code
  (Action Replay, GameShark or CWCheat), which is why it works on PSP too.
- **Restarting for cheats**: the game restarts in place to pick up a change. The cheat file is written
  after the old session quits, because RetroArch writes its own copy back on exit. PPSSPP keeps a
  separate cheat INI under `saves/PPSSPP/PSP/Cheats`, which is cleared at every PSP boot for the same
  reason.
- **The cheat database**: `cart cheats` matches the game against libretro-database's `cht/` listing,
  PSP by disc ID and the rest by title, then region. Files are fetched per game and cached under
  `cheats/db`. `bin/cheats.py` runs on the host.
- **Frame-exact input**: `cart press <button>:<n>f` pauses, then holds the button through n
  `FRAMEADVANCE` commands. It waits for a `VERSION` reply after each one, because two inside one pass of
  RetroArch's loop count as one. It releases on one more frame and stays paused. The paused flag lives
  in the session, since `GET_STATUS` hangs RetroArch. Save and load commands are dropped while paused,
  so `cart` resumes around them.
- **`look --check`** decodes the screenshot with the standard library and reports drawing, blank or
  unchanged, without handing Claude an image.
- **Guarded pokes**: `cart poke ... --expect <bytes>` reads first and refuses a mismatch.

## Tests

- `tests/grab/*` are test programs that draw known patterns. A grab of each must come out exact, and
  `ps2gs/check.py` also proves its comparer notices a changed pixel.
- `tests/kit/check.py` builds each starter with the square's position in memory. It then checks
  frames, find, look, freeze and guarded pokes end to end, each with a control that has to fail, and
  confirms no emulator process is left behind. The games play muted, and
  `--headless` runs the same checks with no window.
- `tests/headless/check.py` plays a small DS game with no window and checks touches, frame counts, step
  lists, saves, two homes at once, a stand-in window beside it and every way a session can end. It also
  runs the window's touch steering against the same core.
- `tests/project/check.py` checks `formats`, `leftovers` and `sheet` on made-up projects, and that a project
  can't get its git config run or have a build write outside its folder.
- `tests/character/check.py` draws a made-up figure and puts it into a made-up checkout with
  `cart character`. It checks the sheets, palettes, icon and data, that bad input changes nothing, and
  that a failed build shows the line that matters.

## Making assets

`bin/sprite.py` forces a PNG to a console's sprite limits and writes a C header. `bin/sound.py` renders
sfxr-style effects and tracker-text songs: a 4-channel `.mod` for DS and maxmod, SPU ADPCM for PS1 and
PCM for PSP. Both are deterministic, so the same input always gives the same bytes. `bin/sheet.py` lays
pictures out on one sheet. All three run in the tools image.

## Handhelds

`cart handheld` pushes the build over adb and starts Android RetroArch with the matching core. It was
built against the Miyoo Flip running GammaOS, and any Android handheld with RetroArch and USB debugging
works the same way.

## What stays out of Git

Game projects live wherever the user creates them, outside this folder. `~/.cartridge/` holds
downloaded cores and per-machine state.
