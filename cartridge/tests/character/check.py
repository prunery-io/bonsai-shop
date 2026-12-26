"""end-to-end check of `cart character` on a made-up checkout with made-up art. runs on the host, needs docker.

usage: python3 tests/character/check.py

the art is a boxy figure with a black outline and one small green badge, drawn here. it checks:
  sheets    both poses land at 160x80 in 16 colours, on their floor, in every sheet the character already had
  colours   one palette for front and back, and the badge keeps its green
  icon      32x64, using the shared palette that fits
  data      only the name and icon palette change in data.json, and the old height offsets go to zero
  flat      art on flat magenta comes out the same as art on a transparent background
  refusals  bad art, names and folders get a FAIL and change nothing
  cut       one that's killed at any moment leaves the old files or the new ones, and nothing extra
  build     a failed build shows the line that names the problem
the comparer also runs on a copy with one pixel changed, which has to be noticed.
"""
import hashlib
import importlib.machinery
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CART = [sys.executable, str(ROOT / "bin" / "cart")]
RED, GREEN, INK, MAGENTA = (200, 48, 40), (40, 200, 80), (0, 0, 0), (255, 0, 255)
DATA = '{\n    "icon_palette": 0,\n    "types": [ "A", "B" ],\n    "pokedex_data": {\n        "en": {\n' \
       '            "name": "OLDNAME",\n            "height": 12\n        }\n    }\n}\n'
failures = []


def check(name, good, detail=""):
    print(f"{name}: {'ok' if good else 'FAILED'}{' (' + str(detail) + ')' if detail and not good else ''}")
    if not good:
        failures.append(name)


# ---------- in the tools image, which has numpy and pillow ----------

def draw(top):
    import numpy as np
    from PIL import Image

    def figure(lean):
        a = np.zeros((400, 400, 4), np.uint8)
        a[40:360, 120 + lean:280 + lean] = (*INK, 255)
        a[56:344, 136 + lean:264 + lean] = (*RED, 255)
        a[120:150, 185 + lean:215 + lean] = (*GREEN, 255)
        return a

    def save(folder, name, a, flat=False):
        folder.mkdir(parents=True, exist_ok=True)
        if flat:
            a = a.copy()
            a[a[..., 3] == 0] = (*MAGENTA, 255)
        Image.fromarray(a).save(folder / f"{name}.png")

    both, one = np.hstack([figure(0), figure(40)]), figure(0)
    for folder, flat in (("art", False), ("flat", True)):
        for side in ("front", "back"):
            save(top / folder, side, both, flat)
        save(top / folder, "icon", one, flat)
    busy = one.copy()
    busy[..., 3] = 255
    busy[0, 0] = (255, 255, 255, 255)  # corners that disagree: there's no background to cut away
    save(top / "busy", "front", both)
    save(top / "busy", "back", busy)
    save(top / "empty", "front", np.zeros_like(one))
    save(top / "empty", "back", both)
    save(top / "half", "front", both)

    game = top / "game"
    (game / "platinum.us").mkdir(parents=True)
    shared = game / "res" / "pokemon" / ".shared"
    shared.mkdir(parents=True)
    banks = [(0, 0, 255), RED, (255, 255, 0)]  # only the middle one suits the figure
    rows = [c for bank in banks for c in [(0, 255, 0), INK, bank, *[(9, 9, 9)] * 12, (255, 255, 255)]]
    (shared / "pl_poke_icon.pal").write_text("JASC-PAL\n0100\n48\n" + "".join(f"{r} {g} {b}\n" for r, g, b in rows))
    for who, sexes in (("two_sexes", ("male", "female")), ("one_sex", ("male",)), ("flat_art", ("male",))):
        folder = shared.parent / who
        folder.mkdir()
        for sex in sexes:
            for side in ("front", "back"):
                Image.new("P", (160, 80)).save(folder / f"{sex}_{side}.png")
        Image.new("P", (32, 64)).save(folder / "icon.png")
        (folder / "data.json").write_text(DATA)
        place = {"y_offset": {"male": 18, "female": 18}, "frames": [{"frame_delay": 8}]}
        (folder / "sprite_data.json").write_text(json.dumps({"front": {**place, "addl_y_offset": -4}, "back": place}))


def compare(top):
    import numpy as np
    from PIL import Image
    mons = top / "game" / "res" / "pokemon"
    a = mons / "two_sexes"
    sheets = {side: Image.open(a / f"male_{side}.png") for side in ("front", "back")}
    px = {side: np.array(s) for side, s in sheets.items()}
    for side, last in (("front", 77), ("back", 79)):
        s, p = sheets[side], px[side]
        check(f"sheets {side}", s.mode == "P" and s.size == (160, 80) and p.max() < 16, (s.mode, s.size, p.max()))
        floors = [int(np.where(half.any(1))[0].max()) for half in (p[:, :80], p[:, 80:])]
        check(f"sheets {side} floor", floors == [last, last], floors)
        check(f"sheets {side} poses", (p[:, :80] != p[:, 80:]).any(), "both halves are the same picture")
        check(f"sheets {side} both sexes", (np.array(Image.open(a / f"female_{side}.png")) == p).all())
    names = sorted(f.name for f in (mons / "one_sex").glob("*.png"))
    check("sheets one sex", names == ["icon.png", "male_back.png", "male_front.png"], names)

    text = (a / "normal.pal").read_text()
    pal = np.array([[int(v) for v in r.split()] for r in text.split("\n")[3:] if r.strip()])
    check("colours files", len(pal) == 16 and text == (a / "shiny.pal").read_text())
    check("colours shared", all(s.getpalette()[:48] == pal.reshape(-1).tolist() for s in sheets.values()))
    for colour, what in ((RED, "body"), (GREEN, "badge"), (INK, "outline")):
        near = [i for i in range(1, 16) if np.abs(pal[i] - colour).max() <= 12]
        check(f"colours {what}", np.isin(px["front"], near).any(), pal.tolist())

    icon = Image.open(a / "icon.png")
    check("icon", icon.mode == "P" and icon.size == (32, 64) and np.array(icon).max() < 16 and np.array(icon).any())
    want = DATA.replace("OLDNAME", "Boxy").replace('"icon_palette": 0', '"icon_palette": 1')
    check("data", (a / "data.json").read_text() == want, (a / "data.json").read_text())
    place = json.loads((a / "sprite_data.json").read_text())
    check("data heights", [place[s]["y_offset"] for s in place] == [{"male": 0, "female": 0}] * 2
          and place["front"]["addl_y_offset"] == 0 and place["back"]["frames"] == [{"frame_delay": 8}], place)

    flat = np.array(Image.open(mons / "flat_art" / "male_front.png"))
    check("flat", (flat == px["front"]).all(), f"{(flat != px['front']).sum()} pixels differ")
    flat[40, 40] ^= 1
    check("flat control", (flat != px["front"]).any(), "a changed pixel went unseen")


# ---------- on the host ----------

def cart(*args):
    r = subprocess.run(CART + [str(a) for a in args], capture_output=True, text=True, check=False)
    return (r.stdout.strip().splitlines() or [r.stderr.strip()[-200:]])[-1]


def inside(step, top):
    user = ["--user", f"{os.getuid()}:{os.getgid()}"] if sys.platform == "linux" else []
    r = subprocess.run(["docker", "run", "--rm", "--network", "none", "--platform", "linux/amd64", *user,
                        "-v", f"{ROOT}:/cartridge:ro", "-v", f"{top}:/top", "cartridge/ps1:latest",
                        "python3", "-B", "/cartridge/tests/character/check.py", step, "/top"],
                       capture_output=True, text=True, check=False)
    print(r.stdout, end="")
    if r.returncode:
        failures.append(f"{step}: {r.stderr.strip()[-300:] or 'see above'}")


def hashes(folder):
    return {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in folder.iterdir()}


def refusals(top):
    game, target = top / "game", top / "game" / "res" / "pokemon" / "one_sex"
    shutil.copytree(target, top / "outside")
    (target.parent / "linked").symlink_to("../../../outside")
    before = hashes(target)
    cases = {
        "no background": ("one_sex", "Boxy", top / "busy", game),
        "empty art": ("one_sex", "Boxy", top / "empty", game),
        "no back": ("one_sex", "Boxy", top / "half", game),
        "long name": ("one_sex", "Boxy the Great", top / "art", game),
        "odd name": ("one_sex", 'Bo"xy', top / "art", game),
        "unknown character": ("nobody", "Boxy", top / "art", game),
        "path as a character": ("../one_sex", "Boxy", top / "art", game),
        "link out of the project": ("linked", "Boxy", top / "art", game),
        "wrong folder": ("one_sex", "Boxy", top / "art", top),
    }
    for name, args in cases.items():
        line = cart("character", *args)
        check(f"refusals {name}", line.startswith("FAIL") and hashes(target) == hashes(top / "outside") == before, line)


def cut_short(top):
    target = top / "game" / "res" / "pokemon" / "cut_off"
    shutil.copytree(top / "outside", target)
    before = hashes(target)
    for wait in (0.1, 0.4, 0.7, 1.0):
        p = subprocess.Popen(CART + ["character", "cut_off", "Boxy", str(top / "art"), str(top / "game")], stdout=subprocess.PIPE)
        time.sleep(wait)
        p.terminate()
        p.communicate()
        now = hashes(target) if all(f.is_file() for f in target.iterdir()) else {}
        whole = now == before or (now.keys() - before.keys() == {"normal.pal", "shiny.pal"}
                                  and not any(now[f] == before[f] for f in before))
        check(f"cut after {wait}s", whole, sorted(f.name for f in target.iterdir()))
    line = cart("character", "cut_off", "Boxy", top / "art", top / "game")
    check("cut then again", line.endswith("is now Boxy") and hashes(target) == hashes(target.parent / "one_sex"), line)


def build_lines():
    loader = importlib.machinery.SourceFileLoader("cart", str(ROOT / "bin" / "cart"))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader("cart", loader))
    sys.dont_write_bytecode = True
    loader.exec_module(module)

    def why(out, err=""):
        return module.why_failed(subprocess.CompletedProcess([], 2, out, err))
    owner = "tar: tool/readme: Cannot change ownership to uid 1000, gid 1000: Operation not permitted"
    check("build owner", why("SYS=linux get_tool.sh\n", f"+ tar xf error.tar\n{owner}\nmake: *** [Makefile:9: x] Error 2\n")
          == owner)
    check("build progress", why("[3/900] Compiling network_error.c\nsrc/a.c:4: error: no such thing\n")
          == "src/a.c:4: error: no such thing")
    check("build silent download", why("SYS=linux get_tool.sh\n", "+ wget tool.tar.xz\nmake: *** [x] Error 4\n")
          == "+ wget tool.tar.xz")
    said = subprocess.CompletedProcess([], 1, "[1/2] Compiling error.c\nFAILED: a.o\n..\\src\\a.c:204: undefined identifier\n"
                                       "src/b.c:9: Warning: unused\n", "")
    check("build compiler", module.error_lines(said) == ["..\\src\\a.c:204: undefined identifier"], module.error_lines(said))
    check("build control", why("[1/2] Compiling error.c\n") == "it said nothing")


def main():
    with tempfile.TemporaryDirectory(prefix="cartcharacter-") as tmp:
        top = Path(tmp).resolve()
        inside("draw", top)
        if not failures:
            refusals(top)
            for who, art in (("two-sexes", "art"), ("one_sex", "art"), ("flat_art", "flat")):
                line = cart("character", who, "Boxy", top / art, top / "game")
                check(f"put in {who}", line == "OLDNAME is now Boxy", line)
            cut_short(top)
            inside("compare", top)
    build_lines()
    print("passed" if not failures else "FAILED: " + ", ".join(failures))
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] in ("draw", "compare"):
        {"draw": draw, "compare": compare}[sys.argv[1]](Path(sys.argv[2]))
        sys.exit(1 if failures else 0)
    main()
