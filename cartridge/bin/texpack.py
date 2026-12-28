"""texture replacement packs for PPSSPP, built from a save state. runs inside the cartridge tools image.

usage: texpack.py psp <state file> <out dir>

the libretro PPSSPP core can load replacement packs but can't dump textures, so the dump is done
here: grab.py's display-list replay finds every bound texture, and each one is written under the
exact name PPSSPP looks for (GPU/Common/TextureReplacer.cpp HashName: 16 hex digits of cache key,
8 of data hash). edit any png, `cart textures pack` installs the changed ones.
"""
import json
import struct
import sys
import zlib
from pathlib import Path

import grab
import numpy as np

M32 = 0xFFFFFFFF
P1, P2, P3, P4, P5 = 2654435761, 2246822519, 3266489917, 668265263, 374761393


def rotl(x, r):
    return ((x << r) | (x >> (32 - r))) & M32


def xxh32(data, seed):
    n, i = len(data), 0
    if n >= 16:
        v = [(seed + P1 + P2) & M32, (seed + P2) & M32, seed, (seed - P1) & M32]
        words = struct.unpack_from(f"<{(n // 16) * 4}I", data)
        for k in range(0, len(words), 4):
            for j in range(4):
                v[j] = (rotl((v[j] + words[k + j] * P2) & M32, 13) * P1) & M32
        h = (rotl(v[0], 1) + rotl(v[1], 7) + rotl(v[2], 12) + rotl(v[3], 18)) & M32
        i = (n // 16) * 16
    else:
        h = (seed + P5) & M32
    h = (h + n) & M32
    while i + 4 <= n:
        h = (rotl((h + struct.unpack_from("<I", data, i)[0] * P3) & M32, 17) * P4) & M32
        i += 4
    while i < n:
        h = (rotl((h + data[i] * P5) & M32, 11) * P1) & M32
        i += 1
    h ^= h >> 15
    h = (h * P2) & M32
    h ^= h >> 13
    h = (h * P3) & M32
    return h ^ (h >> 16)


CURSOR2 = (0xC00B, 0x9BD9, 0x4B73, 0xB651, 0x4D9B, 0x4309, 0x0083, 0x0001)


def quick_hash(data, addr):
    """PPSSPP's StableQuickTexHash (TextureDecoder.cpp QuickTexHashNonSSE, which its SSE/NEON paths match)."""
    size = len(data)
    if addr & 0xF == 0 and size & 0x3F == 0:
        blocks = np.frombuffer(data, np.uint8).reshape(-1, 4, 16)
        cur = np.zeros(8, np.uint16)
        cur2 = np.array(CURSOR2, np.uint16)
        p16 = blocks.view("<u2").reshape(-1, 4, 8)
        p32 = blocks.view("<u4").reshape(-1, 4, 4)
        with np.errstate(over="ignore"):
            for b in range(blocks.shape[0]):
                cur = cur + p16[b, 0] * cur2
                c32 = cur.view("<u4") ^ p32[b, 1]
                c32 = c32 + p32[b, 2]
                cur = c32.view("<u2") ^ (p16[b, 3] * cur2)
                cur2 = cur2 + np.uint16(0x2455)
            c32 = cur.view("<u4") + cur2.view("<u4")
        return int(c32.astype(np.uint64).sum()) & M32
    check = 0
    words = struct.unpack_from(f"<{(size // 8) * 2}I", data)
    for k in range(0, len(words), 2):
        check = ((check + words[k]) & M32) ^ words[k + 1]
    return check


def hash_rows(t):
    """rows PPSSPP hashes: all of them, except a 512-tall texture drawn only in 2d hashes the rows it has
    sampled (ComputeTextureHash: a swizzled 4-bit 512-tall texture always hashes all 512). None if unknown."""
    if t["h"] != 512 or (t["fmt"] == 4 and t["swizzle"]):
        return t["h"]
    seen = t.get("seen", 0)
    return seen or None


def data_hash(ram, vram, t):
    """TextureReplacer::ComputeHash with the default quick hash."""
    bits, w, bufw = grab.GE_BITS[t["fmt"]], t["w"], t["stride"]
    h = hash_rows(t)
    if h is None:
        return None
    if bufw <= w:
        size = bits * (bufw * h + (w - bufw)) // 8
        raw = grab.psp_mem(ram, vram, t["addr"], size)
        return quick_hash(raw, t["addr"]) if len(raw) == size else None
    line, stride, result = bits * w // 8, bits * bufw // 8, 0
    for y in range(h):
        raw = grab.psp_mem(ram, vram, t["addr"] + y * stride, line)
        if len(raw) < line:
            return None
        result = ((result * 11) & M32) ^ quick_hash(raw, t["addr"] + y * stride)
    return result


def cache_key(ram, vram, t):
    """TexCacheEntry::CacheKey: address high, texture dimension low, xor the clut hash for indexed formats."""
    dim = (t["w"].bit_length() - 1) | (t["h"].bit_length() - 1) << 8
    key = (t["addr"] & 0x3FFFFFFF) << 32 | dim
    if t["fmt"] & 4:
        cf = t["clutfmt"]
        base = ((cf >> 16) & 0x1F) * 16 * (4 if cf & 3 == 3 else 2)
        clut = grab.psp_mem(ram, vram, t["clut"], t["clutbytes"] + base)
        # the replacer hashes the loaded clut with xxh32; clutformat is xored in with its command byte
        key ^= xxh32(clut, 0xC0108888) ^ (0xC5000000 | cf)
    return key


def dump_psp(state, out):
    """dump into out, adding to an earlier dump there: a png the user already edited is left alone."""
    ram, vram = grab.psp_regions(state)
    old = json.loads((out / "dump.json").read_text(encoding="utf-8")) if (out / "dump.json").exists() else {}
    old_aliases = json.loads((out / "aliases.json").read_text(encoding="utf-8")) if (out / "aliases.json").exists() else {}
    made, aliases, kept = {}, {}, 0
    for t in grab.ge_bindings(ram, vram, state):
        if t["fmt"] > 10 or hash_rows(t) is None:
            continue
        try:
            img = grab.ge_texture(ram, vram, t)
            h = data_hash(ram, vram, t) if img is not None else None
        except (ValueError, IndexError):
            continue
        # one flat colour is nothing to edit, and mostly stray words the ram scan took for a draw
        # (MHFU's title: 12 of 13 were flat, most at addresses the gpu can't even use)
        if h is None or img.convert("RGBA").getcolors(1) is not None:
            continue
        name = f"{cache_key(ram, vram, t):016x}{h:08x}.png"
        if name in made:
            continue
        if name in old and (out / name).exists() and zlib.crc32((out / name).read_bytes()) != old[name]:
            made[name] = old[name]  # edited since the last dump: keep the edit and its original crc
            kept += 1
        else:
            img.save(out / name)
            made[name] = zlib.crc32((out / name).read_bytes())
        if hash_rows(t) not in (None, t["h"]):
            # PPSSPP keeps a texture's sampled rows for its whole life, so one drawn further on an
            # earlier screen (or a glyph cache that keeps changing) is already named by all 512 rows
            full = data_hash(ram, vram, dict(t, seen=512))
            if full is not None:
                aliases[name] = f"{cache_key(ram, vram, t):016x}{full:08x}.png"
    if not made:
        return 0, 0, 0
    new = len(set(made) - set(old))
    (out / "textures.ini").write_text("[options]\nversion = 1\nhash = quick\n", encoding="utf-8")
    (out / "dump.json").write_text(json.dumps({**old, **made}, indent=1) + "\n", encoding="utf-8")
    (out / "aliases.json").write_text(json.dumps({**old_aliases, **aliases}, indent=1) + "\n", encoding="utf-8")
    return len(made), new, kept


def main():
    console, state_path, dest = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    if console != "psp":
        print(f"FAIL texture packs are a psp thing; {console} games change art with cart paint")
        sys.exit(1)
    found, new, kept = dump_psp(state_path.read_bytes(), dest)
    if not found:
        print("FAIL nothing textured is on screen right now; dump again during play")
        sys.exit(1)
    extra = f", {new} new to this folder" if new != found else ""
    extra += f", {kept} you edited left alone" if kept else ""
    print(f"{found} textures{extra}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
