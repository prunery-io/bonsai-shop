"""cheats for the running game: libretro's cheat database plus values cart freezes. runs on the host.

the database (github.com/libretro/libretro-database, cht/, CC-BY-SA-4.0) is fetched per game on first
use and cached under <cartridge home>/cheats/db; nothing from it ships with cartridge. retroarch loads
<cartridge home>/cheats/<core>/<game>.cht at boot and hands each code to the core, which applies it
every frame in the console's own format. that's also how a freeze lands, so it works on psp, where
retroarch can't write memory itself.
"""
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

SYSTEMS = {"ds": "Nintendo - Nintendo DS", "ps1": "Sony - PlayStation", "psp": "Sony - PlayStation Portable"}
API = "https://api.github.com/repos/libretro/libretro-database/git/trees/"
RAW = "https://raw.githubusercontent.com/libretro/libretro-database/master/cht/"
LISTING_DAYS = 7
REGIONS = {"usa": "us", "us": "us", "europe": "eu", "eu": "eu", "japan": "jp", "jp": "jp"}
HEX = re.compile(r"[0-9A-Fa-f]+")


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "cartridge"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read()


def listing(db, console):
    """every cheat file name libretro has for a console, cached for a week."""
    cache = db / f"{SYSTEMS[console]}.json"
    if cache.exists() and time.time() - cache.stat().st_mtime < LISTING_DAYS * 86400:
        return json.loads(cache.read_text(encoding="utf-8"))
    root = json.loads(fetch(API + "master"))
    cht = next(t["sha"] for t in root["tree"] if t["path"] == "cht")
    sysd = next(t["sha"] for t in json.loads(fetch(API + cht))["tree"] if t["path"] == SYSTEMS[console])
    names = [t["path"] for t in json.loads(fetch(API + sysd))["tree"] if t["path"].endswith(".cht")]
    db.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(names), encoding="utf-8")
    return names


def words(name):
    """the title of a file name as lowercase words, without its (tags) and [tags]."""
    name = re.sub(r"^\d{3,4}\s*-\s*", "", name.lower())  # scene release numbers: "0556 - Mega Man ZX"
    return re.sub(r"[^a-z0-9]+", " ", re.sub(r"[(\[].*?[)\]]", " ", name)).split()


def tags(name):
    return {REGIONS.get(t.strip().lower(), t.strip().lower())
            for t in re.findall(r"[(\[]([^)\]]+)[)\]]", name) for t in t.split(",")}


def match(names, rom, disc_id=None):
    """the database file for a game file: psp by disc id, everything else by title, then region."""
    if disc_id:
        want = f"[{disc_id[:4]}-{disc_id[4:]}]".upper()
        hits = [n for n in names if want in n.upper()]
        if hits:
            return hits[0]
    title = words(Path(rom).stem)
    if not title:
        return None
    hits = [n for n in names if words(Path(n).stem) == title]
    if not hits:
        return None
    mine = tags(Path(rom).stem)
    # same region first, then plain entries over hacks and demos (fewer tags)
    return min(hits, key=lambda n: (-len(tags(n) & mine), len(tags(n)), n))


def parse(text):
    """[(description, code)] in file order; headers and separators come back with an empty code."""
    vals = dict(re.findall(r'^\s*(cheat\d+_(?:desc|code))\s*=\s*"(.*)"\s*$', text, re.MULTILINE))
    out, i = [], 0
    while f"cheat{i}_desc" in vals or f"cheat{i}_code" in vals:
        out.append((vals.get(f"cheat{i}_desc", "").strip(), vals.get(f"cheat{i}_code", "").strip()))
        i += 1
    return out


def placeholder(code):
    """section headers in the database carry a code of all zeros (or none)."""
    nums = [int(h, 16) for h in re.findall(r"[0-9A-Fa-f]{4,}", code.replace("0x", " "))]
    return not nums or not any(nums)


def writes(console, code):
    """[(address as cart prints it, size, value)] when a code is nothing but plain writes, else None."""
    out = []
    if console == "psp":
        parts = code.replace("_L", " ").split()
        if len(parts) % 2:
            return None
        for a, v in zip(parts[::2], parts[1::2]):
            a, v = int(a, 16), int(v, 16)
            size = {0: 1, 1: 2, 2: 4}.get(a >> 28)
            if size is None:
                return None
            out.append((0x08800000 + (a & 0x0FFFFFFF), size, v & ((1 << 8 * size) - 1)))
        return out or None
    lines = code.replace(" ", "+").split("+")
    if len(lines) % 2:
        return None
    for a, v in zip(lines[::2], lines[1::2]):
        if not (HEX.fullmatch(a) and HEX.fullmatch(v)):
            return None
        a, v = int(a, 16), int(v, 16)
        if console == "ps1":
            kind = a >> 24
            if kind == 0x80:
                out.append((a & 0x1FFFFF, 2, v & 0xFFFF))
            elif kind == 0x30:
                out.append((a & 0x1FFFFF, 1, v & 0xFF))
            else:
                return None
        else:  # ds action replay
            size = {0: 4, 1: 2, 2: 1}.get(a >> 28)
            if size is None:
                return None
            out.append((a & 0x0FFFFFFF, size, v & ((1 << 8 * size) - 1)))
    return out or None


def code_for(console, addr, size, value):
    """a plain write of value at addr, in the console's own cheat format."""
    if console == "psp":
        if not 0x08800000 <= addr < 0x0A000000:
            raise ValueError(f"0x{addr:08X} is outside psp game memory (0x08800000 up)")
        return f"_L 0x{({1: 0, 2: 1, 4: 2}[size] << 28) | (addr - 0x08800000):08X} 0x{value:08X}"
    if console == "ps1":
        a = addr & 0x1FFFFF
        if size == 1:
            return f"{0x30000000 | a:08X}+{value & 0xFF:04X}"
        if size == 2:
            return f"{0x80000000 | a:08X}+{value & 0xFFFF:04X}"
        return f"{0x80000000 | a:08X}+{value & 0xFFFF:04X}+{0x80000000 | (a + 2):08X}+{value >> 16 & 0xFFFF:04X}"
    if not 0x02000000 <= addr < 0x02400000:
        raise ValueError(f"0x{addr:08X} is outside ds main memory (0x02000000-0x023FFFFF)")
    return f"{({4: 0, 2: 1, 1: 2}[size] << 28) | (addr & 0x0FFFFFFF):08X}+{value:08X}"


def write_cht(path, entries):
    """retroarch's game cheat file: [(description, code)], every one switched on."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if not entries:
        path.unlink(missing_ok=True)
        return
    q = lambda t: t.replace('"', "'")
    body = "".join(f'cheat{i}_desc = "{q(d)}"\ncheat{i}_code = "{q(c)}"\ncheat{i}_enable = true\n\n'
                   for i, (d, c) in enumerate(entries))
    path.write_text(f"cheats = {len(entries)}\n\n{body}", encoding="utf-8")


def db_file(db, console, name):
    """a game's cheat file from the database, downloaded once."""
    local = db / SYSTEMS[console] / name
    if not local.exists():
        local.parent.mkdir(parents=True, exist_ok=True)
        local.write_bytes(fetch(RAW + urllib.parse.quote(f"{SYSTEMS[console]}/{name}")))
    return local.read_text(errors="replace", encoding="utf-8")
