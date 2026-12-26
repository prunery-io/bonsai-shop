"""check of `cart formats`, `cart leftovers` and `cart sheet` on made-up projects. runs on the host, needs git and docker.

usage: python3 tests/project/check.py

  formats    a changed picture or sound is reported when its size, depth, colour type or channels moved, and
             only then. files that were added, deleted or left alone don't count
  leftovers  old words are found across line breaks, accents, capitals and plurals, and not in keys, ids,
             {codes}, other languages or longer words
  strangers  a project can't get its git config run, or have the build write through a link it brought along
  sheet      the right number of pictures, in order, with repeats and blanks dropped only when asked, and a
             picture of yours never written over
"""
import json
import os
import struct
import subprocess
import sys
import tempfile
import wave
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
failures = []


def check(name, good, detail=""):
    print(f"{name}: {'ok' if good else 'FAILED'}{' (' + str(detail) + ')' if detail and not good else ''}")
    if not good:
        failures.append(name)


def png(path, w, h, colour=(200, 40, 40), bits=8, kind=2, square=None):
    """a flat picture, with a white square at (x, y, size) if asked. kind is png's colour type: 2 rgb, 3 palette."""
    if kind == 3:
        row = b"\0" * -(-w * bits // 8)
        rows, extra = (b"\0" + row) * h, [(b"PLTE", bytes(colour) * 2)]
    else:
        px = [[colour] * w for _ in range(h)]
        if square:
            x, y, size = square
            for r in px[y:y + size]:
                r[x:x + size] = [(255, 255, 255)] * size
        rows, extra = b"".join(b"\0" + b"".join(map(bytes, r)) for r in px), []
    parts = [(b"IHDR", struct.pack(">IIBBBBB", w, h, bits, kind, 0, 0, 0)), *extra, (b"IDAT", zlib.compress(rows)), (b"IEND", b"")]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + b"".join(struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
                                                    for k, d in parts))


def wav(path, channels, rate, sound=b"\1\0"):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(sound * channels * 50)


def cart(home, *args):
    r = subprocess.run([sys.executable, "-B", str(ROOT / "bin" / "cart"), *map(str, args)], capture_output=True, text=True,
                       check=False, env={**os.environ, "CARTRIDGE_HOME": str(home)})
    return (r.stdout.strip().splitlines() or [r.stderr.strip()[-300:]])[-1]


def formats(top, home):
    proj = top / "game"
    art = proj / "art"
    for name in ("same", "repainted", "size", "depth", "kind", "gone"):
        png(art / f"{name}.png", 16, 16, bits=4, kind=3)
    wav(art / "rate.wav", 1, 8000)
    wav(art / "stereo.wav", 1, 8000)
    git = ["git", "-C", str(proj), "-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"]
    check("formats no git", cart(home, "formats", proj).startswith("FAIL game has no git history"))
    for step in (["init", "-q"], ["add", "."], ["commit", "-q", "--no-verify", "-m", "first"]):
        subprocess.run([*git, *step], check=True)
    check("formats untouched", cart(home, "formats", proj).startswith("no pictures or sounds changed"))
    png(art / "repainted.png", 16, 16, (9, 9, 200), bits=4, kind=3)
    wav(art / "rate.wav", 1, 11025)
    png(art / "new.png", 99, 9)
    (art / "gone.png").unlink()
    line = cart(home, "formats", proj)
    check("formats kept", line.startswith("2 pictures and sounds changed, all"), line)
    png(art / "size.png", 16, 24, bits=4, kind=3)
    png(art / "depth.png", 16, 16, bits=8, kind=3)
    png(art / "kind.png", 16, 16)
    wav(art / "stereo.wav", 2, 8000)
    line = cart(home, "formats", proj)
    for want in ("FAIL 4 of 6", "size.png was 16x16 4-bit palette, now 16x24 4-bit palette",
                 "depth.png was 16x16 4-bit palette, now 16x16 8-bit palette", "kind.png was 16x16 4-bit palette, now 16x16 8-bit rgb",
                 "stereo.wav was 1 channel"):
        check(f"formats says {want.split()[0]}", want in line, line)
    check("formats inside a folder", "| size.png was" in cart(home, "formats", art) or "format: depth.png" in cart(home, "formats", art))


def strangers(top, home):
    proj, ran = top / "game", top / "ran"
    hook = top / "hook.sh"
    hook.write_text(f"#!/bin/sh\ntouch '{ran}'\ncat\n")
    hook.chmod(0o755)
    (proj / ".git" / "info").mkdir(exist_ok=True)
    (proj / ".git" / "info" / "attributes").write_text("*.png filter=theirs\n")
    for key in ("core.fsmonitor", "filter.theirs.clean"):
        subprocess.run(["git", "-C", str(proj), "config", key, f"'{hook}'"], check=True)
    png(proj / "art" / "repainted.png", 16, 16, (9, 200, 9), bits=4, kind=3)
    line = cart(home, "formats", proj)
    check("strangers git config", "of 6 changed" in line and not ran.exists(), line)
    subprocess.run(["git", "-C", str(proj), "diff", "--name-only", "HEAD"], capture_output=True, check=False, input=b"")
    check("strangers control", ran.exists(), "plain git diff didn't run it either")

    source, outside = top / "source", top / "outside"
    for folder in (source / "platinum.us", source / "res" / "pokemon", outside):
        folder.mkdir(parents=True)
    (source / "build").symlink_to("../outside")
    line = cart(home, "build", source)
    check("strangers linked build", line.startswith("FAIL source/build isn't") and not any(outside.iterdir()), line)


def leftovers(top, home):
    text = top / "text"
    text.mkdir()
    (text / "talk.json").write_text(json.dumps({"key": "Boxton", "Boxton": 1, "messages": [
        {"id": "Boxton", "en": "nothing here"},
        {"id": "a", "text": ["Welcome to old\n", "town, friend!"]},
        {"id": "b", "text": "{BOXTON 1} says hi to the Boxtonian"},
        {"id": "c", "text": "two B\u00f3xtons walk in"},
        {"id": "d", "text": "MUSIC_BOXTON"},
        {"id": "e", "text": "BOXTON\u2019s hat"},
        {"id": "f", "en": "fine", "fr": "Boxton"},
        {"id": "g", "text": ["Boxton", "Marla"]}]}), encoding="utf-8")
    (text / "words.txt").write_text("# Boxton in a comment\nBoxton1\tplain\nw2\tthe Boxton inn\n", encoding="utf-8")
    line = cart(home, "leftovers", text, "boxton", "Old Town")
    want = ["talk.json: Welcome to old town, friend!", "talk.json: two B\u00f3xtons walk in", "talk.json: BOXTON\u2019s hat",
            "talk.json: Boxton", "words.txt: the Boxton inn"]
    check("leftovers", line == "5 texts in 2 files: " + " | ".join(want), line)
    check("leftovers none", cart(home, "leftovers", text, "zeppelin").startswith("none left in"))
    check("leftovers no text", cart(home, "leftovers", home, "boxton").startswith("FAIL"))


def sheet(top, home):
    from_folder = top / "shots"
    for i, x in enumerate((8, 8, 60)):
        png(from_folder / f"{i}.png", 128, 96, square=(x, 40, 16))
    png(from_folder / "3.png", 128, 96)
    out = top / "sheet.png"
    line = cart(home, "sheet", out, from_folder, "--across", 4)
    check("sheet", line.startswith("4 pictures, 4 across ->") and out.is_file(), line)
    size = struct.unpack_from(">II", out.read_bytes(), 16)
    check("sheet size", size == (4 * 134 + 6, 96 + 12), size)
    line = cart(home, "sheet", out, from_folder, "--labels", "--distinct")
    check("sheet distinct", line.startswith("2 pictures") and "(2 blank or repeated left out)" in line, line)
    mine = from_folder / "0.png"
    before = mine.read_bytes()
    line = cart(home, "sheet", mine, from_folder / "2.png")
    check("sheet keeps yours", line.startswith("FAIL") and mine.read_bytes() == before, line)
    (top / "broken.png").write_bytes(b"not a picture")
    line = cart(home, "sheet", top / "new.png", top / "broken.png")
    check("sheet bad picture", line.startswith("FAIL broken") and not (top / "new.png").exists(), line)
    check("sheet cleans up", not [f for f in [*home.iterdir(), *top.iterdir()] if f.name.startswith("sheet-") or f.suffix == ".part"])


def main():
    with tempfile.TemporaryDirectory(prefix="cartproject-") as tmp:
        top = Path(tmp).resolve()
        home = top / "home"
        home.mkdir()
        for part in (formats, strangers, leftovers, sheet):
            part(top, home)
    print("passed" if not failures else "FAILED: " + ", ".join(failures))
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
