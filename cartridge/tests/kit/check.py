"""end-to-end check of cart's live-game commands on each console's starter. runs on the host.

usage: python3 tests/kit/check.py [--headless] [ds] [ps1] [psp] [ps2]   (default: ds ps1 psp, plus ps2 with a bios)

--headless runs the same checks with no window. without it, game windows open and take the focus.

per console it makes the starter with the square's x moved to a global, plays it, then checks:
  frames   right:<n>f moves x by exactly n * SPEED, twice in a row
  find     cart find tracks x through relative steps
  look     cart look --check says the game is drawing
  freeze   cart freeze pins x while the square is pushed, read after one cheat refresh (not ps2)
  expect   cart poke --expect refuses a wrong guess (ds and ps1)
every check also runs a control that has to fail (a wrong step count, a blank frame, a wrong guess), so a
checker that passes everything gets caught. the emulators' process count has to end where it started.
"""
import os
import re
import struct
import subprocess
import sys
import tempfile
import time
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CART = [sys.executable, str(ROOT / "bin" / "cart")]
MAIN = {"ds": "source/main.c", "ps1": "main.c", "psp": "main.c", "ps2": "main.c"}
GAME = {"ds": "game.nds", "ps1": "build/game.exe", "psp": "EBOOT.PBP", "ps2": "game.elf"}
BOOT_WAIT = {"ds": 2, "ps1": 3, "psp": 4, "ps2": 8}
# PPSSPP rewrites cheats every 77ms, so a pushed value drifts for up to 4 frames before the next write.
# Reading after 5 frames with no input always lands after one; the other cores rewrite every frame
CHEAT_REFRESH = "wait:5f"
HEADLESS = "--headless" in sys.argv
failures = []


def cart(*args, ok=True):
    r = subprocess.run(CART + [str(a) for a in args], capture_output=True, text=True, check=False)
    out = (r.stdout.strip().splitlines() or [""])[-1]
    if ok and (r.returncode or out.startswith("FAIL")):
        raise RuntimeError(f"cart {' '.join(map(str, args))}: {out}")
    return out


def check(console, name, good, detail=""):
    print(f"{console} {name}: {'ok' if good else 'FAILED'}{' (' + detail + ')' if detail and not good else ''}")
    if not good:
        failures.append(f"{console} {name}")


def ghosts():
    if os.name == "nt":
        return 0
    r = subprocess.run(["pgrep", "-if", "retroarch|headless.py"], capture_output=True, text=True, check=False)
    return len(r.stdout.split())


def x_rows(line):
    """the 4-byte candidates in a cart find line, as {address: value}."""
    return {a: int(v) for a, v in re.findall(r"(0x[0-9A-F]{8}):4=(\d+)", line)}


def blank_png(path):
    raw = b"".join(b"\0" + b"\x10\x20\x30" * 8 for _ in range(8))
    chunk = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def run(console, work):
    cart("new", console, f"kit{console}", work)
    game = work / f"kit{console}"
    src = game / MAIN[console]
    text = src.read_text()
    speed = int(re.search(r"#define SPEED\s+(\d+)", text).group(1))
    text = re.sub(r"\n(\s+)int x = (\(.*?\)) / 2, y = (\(.*?\)) / 2;", r"\n\1x = \2 / 2; y = \3 / 2;", text, count=1)
    src.write_text(text.replace("\nint main(void)", "\nvolatile int x, y;\n\nint main(void)", 1))
    cart("build", game)
    cart("play", "--headless" if HEADLESS else "--mute", game / GAME[console])
    time.sleep(BOOT_WAIT[console])
    try:
        cart("find", "start")
        cart("press", "right:10f")
        rows = x_rows(cart("find", f"+{10 * speed}"))
        cart("press", "right:10f")
        rows = {a: v for a, v in x_rows(cart("find", f"+{10 * speed}")).items() if a in rows}
        check(console, "frames", len(rows) >= 1, f"no address moved by {10 * speed} twice")
        addr = next(iter(rows), None)
        cart("press", "left:2f")
        check(console, "find", addr in x_rows(cart("find", f"-{2 * speed}")), "x lost on a step back")
        seen = cart("look", "--check", ok=False)
        check(console, "look", seen.startswith(("drawing", "same frame")), seen)
        png = work / "blank.png"
        blank_png(png)
        verdict = subprocess.run([sys.executable, "-c", (
            "import importlib.machinery as m, importlib.util as u;"
            f"l = m.SourceFileLoader('cart', {str(ROOT / 'bin' / 'cart')!r});"
            "s = u.spec_from_loader('cart', l); c = u.module_from_spec(s); l.exec_module(c);"
            f"c.SESSION = c.Path({str(work / 'fake-session.json')!r});"
            f"print(c.frame_check({str(png)!r}, {{}}))")], capture_output=True, text=True, check=False).stdout
        check(console, "look control", verdict.startswith("blank"), verdict.strip() or "no verdict")
        if console != "ps2" and addr:
            cart("freeze", f"{addr}:4", 7)
            cart("press", "right:5f", CHEAT_REFRESH)
            check(console, "freeze", addr in x_rows(cart("find", "7")), "x moved while frozen")
            cart("freeze", "off")
            cart("press", "right:5f", CHEAT_REFRESH)
            check(console, "freeze control", addr in x_rows(cart("find", f"+{5 * speed}")), "x stuck after unfreeze")
        if console in ("ds", "ps1") and addr:
            a = addr[2:].lstrip("0") or "0"
            now = cart("peek", a, 1).split()[1]
            wrong = f"{(int(now, 16) + 1) & 255:02X}"
            refused = cart("poke", a, "00", "--expect", wrong, ok=False).startswith("FAIL")
            check(console, "expect", refused, "a wrong --expect still wrote")
            check(console, "expect control", not cart("poke", a, now, "--expect", now).startswith("FAIL"))
        # last, because a wrong step empties the search: an off-by-one step must not keep x
        cart("press", "right:3f")
        check(console, "frames control", addr not in x_rows(cart("find", f"+{3 * speed + 1}")),
              "an off-by-one step still matched")
    finally:
        cart("stop", "--headless" if HEADLESS else "--window", ok=False)


def main():
    consoles = [a for a in sys.argv[1:] if a != "--headless"]
    if not consoles:
        consoles = ["ds", "ps1", "psp"] + (["ps2"] if "ps2 bios" not in cart("doctor", ok=False) else [])
    before = ghosts()
    with tempfile.TemporaryDirectory(prefix="cartkit-") as tmp:
        for c in consoles:
            try:
                run(c, Path(tmp))
            except RuntimeError as e:
                check(c, "run", False, str(e))
    check("all", "no leftover emulators", ghosts() == before, f"{before} before, {ghosts()} after")
    print("passed" if not failures else "FAILED: " + ", ".join(failures))
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
