"""find a value in a running game's memory, cheat-engine style, from save states.

usage (tools image): memscan.py <console> <state> <search dir> <step> [value]
  step: start (keep every address), = <value>, less, more, same, changed, up <n>, down <n>

each run reads the game's main ram out of the save state, narrows the candidates kept in
<search dir>/cands.npz (one bit per address and size), keeps this ram as the baseline for the next
relative step and prints one line:
"<n> left" followed by up to LIST of them. sizes 1, 2 and 4 bytes are searched together; 2 and 4 only
at addresses they'd be aligned to. addresses are printed the way cart peek, poke and freeze take them.
"""
import os
import struct
import sys
import zipfile
from pathlib import Path

import numpy as np

LIST = 20
DS_RAM = 0x400000  # the ds's 4MB; melonDS saves the dsi's 16MB array and the ds uses the front of it
SIZES = ((1, np.dtype("<u1")), (2, np.dtype("<u2")), (4, np.dtype("<u4")))


def ram_of(console, data):
    """(main ram bytes, the address its first byte sits at, as cart prints it)."""
    if console == "ds":
        import grab
        # NDSG starts with a u32 console type, then main ram (melonDS NDS::DoSavestate)
        return grab.melon_sections(data)[b"NDSG"][4:4 + DS_RAM], 0x02000000
    if console == "ps1":
        import grab
        return grab.ps1_regions(data)[0], 0x00000000  # retroarch maps ps1 ram at its physical address
    if console == "psp":
        import grab
        return grab.psp_regions(data)[0], 0x08000000
    if console == "ps2":
        import ps2grab
        return ps2grab.regions(data)["ram"], 0x00000000
    raise ValueError(f"find doesn't know {console}")


def view(ram, dt):
    b = np.frombuffer(ram, np.uint8)
    return b[:len(b) // dt.itemsize * dt.itemsize].view(dt)


def keep(step, arg, cur, was, dt):
    """which of cur (this ram) pass the step against was (the last ram, same addresses)."""
    if step == "=":
        return cur == dt.type(int(arg, 0) & ((1 << (8 * dt.itemsize)) - 1))
    if step == "less":
        return cur < was
    if step == "more":
        return cur > was
    if step == "same":
        return cur == was
    if step == "changed":
        return cur != was
    if step in ("up", "down"):
        n = dt.type(int(arg, 0) & ((1 << (8 * dt.itemsize)) - 1))
        with np.errstate(over="ignore"):
            return cur == (was + n if step == "up" else was - n)
    raise ValueError(f"unknown step {step}")


def save_whole(path, write):
    """write through a temp file and rename it in, so a kill mid-write never leaves half a search."""
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "wb") as f:
        write(f)
    os.replace(tmp, path)


def load_cands(path, ram):
    """{size: element indexes} from the bit masks in cands.npz; a size that isn't there is every address."""
    try:
        with np.load(path) as old:
            cands = {}
            for s, dt in SIZES:
                if str(s) in old:
                    n = len(view(ram, dt))
                    cands[s] = np.flatnonzero(np.unpackbits(old[str(s)], count=n))
            return cands
    except (OSError, ValueError, TypeError, EOFError, zipfile.BadZipFile) as e:  # damaged, or from an older cart
        raise ValueError(f"the saved search is damaged ({type(e).__name__}) | fix: cart find new <value>, "
                         "or cart find start") from e


def main():
    console, state, sdir, step = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4]
    arg = sys.argv[5] if len(sys.argv) > 5 else None
    if step in ("=", "up", "down") and arg is None:
        raise ValueError(f"{step} needs a number")
    ram, base = ram_of(console, state.read_bytes())
    cands_f, prev_f = sdir / "cands.npz", sdir / "ram.bin"
    cands = {}  # size -> element indexes into that size's view; None means every address
    if step == "start":
        cands = {s: None for s, _dt in SIZES}
    elif step == "=" and not cands_f.exists():
        for s, dt in SIZES:
            cands[s] = np.flatnonzero(keep("=", arg, view(ram, dt), None, dt))
    else:
        if not cands_f.exists() or not prev_f.exists():
            raise ValueError("no search going for this game; start one with a value or with start")
        prev = prev_f.read_bytes()
        if len(prev) != len(ram):
            raise ValueError("the last search was on a different game; start a new one")
        old = load_cands(cands_f, ram)
        for s, dt in SIZES:
            cur, was = view(ram, dt), view(prev, dt)
            idx = old.get(s)
            if idx is None:
                cands[s] = np.flatnonzero(keep(step, arg, cur, was, dt))
            else:
                cands[s] = idx[keep(step, arg, cur[idx], was[idx], dt)]
    sdir.mkdir(parents=True, exist_ok=True)
    # a bit per address instead of an 8-byte index: a ps2 search step stays a few MB, not ~470MB
    masks = {}
    for s, dt in SIZES:
        if cands[s] is not None:
            m = np.zeros(len(view(ram, dt)), bool)
            m[cands[s]] = True
            masks[str(s)] = np.packbits(m)
    save_whole(cands_f, lambda f: np.savez_compressed(f, **masks))
    save_whole(prev_f, lambda f: f.write(ram))
    if step == "start":
        print("searching every address: change the value in game, then cart find less|more|same|changed")
        return
    total = sum(len(i) for i in cands.values())
    if total == 0:
        print("0 left: nothing matches. start over with cart find new <value> or cart find start")
        return
    if total > 200:
        print(f"{total} left: change it in game and step again")
        return
    rows = []
    for s, dt in reversed(SIZES):
        cur = view(ram, dt)
        rows += [f"0x{base + int(i) * s:08X}:{s}={int(cur[i])}" for i in cands[s]]
    print(f"{total} left" + (f" (first {LIST})" if total > LIST else "") + ": " + " ".join(rows[:LIST]))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as e:
        print(f"FAIL {e}")
        sys.exit(1)
