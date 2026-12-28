"""pull the art out of a game file into plain png folders. runs inside the cartridge tools image.

usage: rip.py <game file> <out dir>
prints one summary line. every decoder is best effort: a file that won't parse is skipped.
"""
import io
import mmap
import struct
import sys
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

# ---------------- vector helpers ----------------

def np_bgr555(v, zero_clear=False, alpha_bit=False):
    v = np.asarray(v, dtype=np.uint16)
    r = ((v & 31).astype(np.uint32) * 255 // 31).astype(np.uint8)
    g = (((v >> 5) & 31).astype(np.uint32) * 255 // 31).astype(np.uint8)
    b = (((v >> 10) & 31).astype(np.uint32) * 255 // 31).astype(np.uint8)
    a = np.full(v.shape, 255, np.uint8)
    if alpha_bit:
        a = np.where(v & 0x8000, 255, 0).astype(np.uint8)
    if zero_clear:
        a = np.where(v == 0, 0, a).astype(np.uint8)
    return np.stack([r, g, b, a], -1)


def np_nibbles(raw, count):
    b = np.frombuffer(raw, np.uint8)
    out = np.empty(b.size * 2, np.uint8)
    out[0::2] = b & 15
    out[1::2] = b >> 4
    out = out[:count]
    if out.size < count:
        out = np.concatenate([out, np.zeros(count - out.size, np.uint8)])
    return out


def np_bytes(raw, count):
    b = np.frombuffer(raw[:count], np.uint8)
    if b.size < count:
        b = np.concatenate([b, np.zeros(count - b.size, np.uint8)])
    return b


def np_image(rgba, w, h):
    a = np.array(rgba, np.uint8).reshape(h, w, 4)
    a[a[:, :, 3] == 0] = 0  # fully transparent pixels carry no colour
    return Image.fromarray(a, "RGBA")


def np_lookup(pal, idx):
    pal = np.asarray(pal, np.uint8)
    if pal.shape[0] < 256:
        pal = np.concatenate([pal, np.zeros((256 - pal.shape[0], 4), np.uint8)])
    return pal[idx]


MIN_SIDE = 8
MAX_IMAGES = 50000  # hard stop so a crafted disc can't fill the disk
MAX_GZIP_TOTAL = 1 << 30


def keep(img):
    """drop blank and single-colour images; they're noise for an artist."""
    if img.width < MIN_SIDE or img.height < MIN_SIDE:
        return False
    rgba = img.convert("RGBA")
    if rgba.getextrema()[3][1] == 0:
        return False
    colors = rgba.getcolors(4)
    return colors is None or len(colors) > 1


class Out:
    """writes pngs; `src` records where an image came from so cart paint can put an edit back."""
    def __init__(self, root):
        self.root = Path(root)
        self.counts = {}
        self.seen = set()
        self.sources = {}

    def save(self, kind, name, img, src=None):
        if len(self.seen) >= MAX_IMAGES or not keep(img):
            return
        digest = zlib.crc32(img.tobytes()) ^ (img.width << 16) ^ img.height
        if digest in self.seen:
            return
        self.seen.add(digest)
        d = self.root / kind
        d.mkdir(parents=True, exist_ok=True)
        safe = "".join(c if c.isalnum() or c in "-_." else "_" for c in name).strip("_") or "image"
        path = d / f"{safe}.png"
        n = 1
        while path.exists():
            n += 1
            path = d / f"{safe}_{n}.png"
        img.save(path)
        self.counts[kind] = self.counts.get(kind, 0) + 1
        if src is not None:
            self.sources[path.relative_to(self.root).as_posix()] = dict(src, crc=zlib.crc32(img.tobytes()))


def bgr555(v, transparent=False):
    r, g, b = v & 31, (v >> 5) & 31, (v >> 10) & 31
    return (r * 255 // 31, g * 255 // 31, b * 255 // 31, 0 if transparent else 255)


# ---------------- DS ----------------

WANTED = (b"NARC", b"RGCN", b"RLCN", b"RECN", b"RCSN", b"BTX0", b"BMD0")


def lz_decompress(data, limit=None):
    """nintendo lz10 / lz11. returns None if it doesn't look compressed. limit stops early."""
    if len(data) < 4 or data[0] not in (0x10, 0x11):
        return None
    size = data[1] | data[2] << 8 | data[3] << 16
    if size == 0 or size > 32 * 1024 * 1024 or size < len(data) // 2:
        return None
    full = size
    if limit:
        size = min(size, limit)
    out = bytearray()
    i = 4
    try:
        while len(out) < size:
            flags = data[i]
            i += 1
            for bit in range(8):
                if len(out) >= size:
                    break
                if not flags & (0x80 >> bit):
                    out.append(data[i])
                    i += 1
                    continue
                if data[0] == 0x10:
                    b0, b1 = data[i], data[i + 1]
                    i += 2
                    length, disp = (b0 >> 4) + 3, ((b0 & 15) << 8 | b1) + 1
                else:
                    b0 = data[i]
                    ind = b0 >> 4
                    if ind == 0:
                        length = ((b0 & 15) << 4 | data[i + 1] >> 4) + 0x11
                        disp = ((data[i + 1] & 15) << 8 | data[i + 2]) + 1
                        i += 3
                    elif ind == 1:
                        length = ((b0 & 15) << 12 | data[i + 1] << 4 | data[i + 2] >> 4) + 0x111
                        disp = ((data[i + 2] & 15) << 8 | data[i + 3]) + 1
                        i += 4
                    else:
                        length = ind + 1
                        disp = ((b0 & 15) << 8 | data[i + 1]) + 1
                        i += 2
                if disp > len(out):
                    return None
                for _ in range(length):
                    out.append(out[-disp])
    except IndexError:
        return None
    return bytes(out[:size]) if size == full or limit else None


def sections(data):
    """nitro container sections: {magic: payload}. magic is as stored (reversed ascii)."""
    out = {}
    if len(data) < 16:
        return out
    hsize, count = struct.unpack_from("<HH", data, 12)
    off = hsize
    for _ in range(count):
        if off + 8 > len(data):
            break
        magic = data[off:off + 4]
        size = struct.unpack_from("<I", data, off + 4)[0]
        if size < 8:
            break
        out[magic] = data[off + 8:off + size]
        off += size
    return out


def parse_nclr(data):
    s = sections(data).get(b"TTLP")
    if not s:
        return None
    bpp, _ext, dsize, doff = struct.unpack_from("<IIII", s, 0)
    start = max(doff, 16)  # offset is relative to the section payload
    raw = s[start:start + dsize]
    colors = [struct.unpack_from("<H", raw, i)[0] for i in range(0, len(raw) - 1, 2)]
    return {"bpp": 4 if bpp == 3 else 8, "colors": colors}


def parse_ncgr(data):
    s = sections(data).get(b"RAHC")
    if not s:
        return None
    th, tw, bpp, mapping, linear, dsize, doff = struct.unpack_from("<HHIIIII", s, 0)
    start = max(doff, 24)  # offset is relative to the section payload
    tiles = s[start:start + dsize]
    return {"key": zlib.crc32(tiles) ^ len(tiles) << 32, "tw": tw, "th": th, "bpp": 4 if bpp == 3 else 8, "mapping": mapping,
            "linear": linear, "data": tiles}


def tile_pixels(cg, index):
    """64 palette indices for tile number `index` (in units of that bpp's tile)."""
    size = 32 if cg["bpp"] == 4 else 64
    raw = cg["data"][index * size:(index + 1) * size]
    if len(raw) < size:
        return None
    if cg["bpp"] == 4:
        px = []
        for b in raw:
            px += [b & 15, b >> 4]
        return px
    return list(raw)


def palette_rgba(pl, bank, bpp):
    n = 16 if bpp == 4 else 256
    base = bank * 16 if bpp == 4 else 0
    cols = pl["colors"] if pl else []
    out = []
    for i in range(n):
        if base + i < len(cols):
            out.append(bgr555(cols[base + i], transparent=(i == 0)))
        else:
            g = i * 255 // (n - 1)
            out.append((g, g, g, 0 if i == 0 else 255))
    return out


_TILE_CACHE = {}


def draw_tile(img, cg, index, pal, x, y, hflip=False, vflip=False):
    key = (cg["key"], index, tuple(pal), hflip, vflip)
    tile = _TILE_CACHE.get(key)
    if tile is None:
        px = tile_pixels(cg, index)
        if px is None:
            return
        tile = Image.frombytes("RGBA", (8, 8), b"".join(bytes(pal[i]) for i in px))
        if hflip:
            tile = tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if vflip:
            tile = tile.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        if len(_TILE_CACHE) > 20000:
            _TILE_CACHE.clear()
        _TILE_CACHE[key] = tile
    if x >= 0 and y >= 0 and x + 8 <= img.width and y + 8 <= img.height:
        img.alpha_composite(tile, (x, y))
    else:
        img.paste(tile, (x, y), tile)


def all_tiles(cg):
    """every tile as palette indices, shape (count, 8, 8)."""
    size = 32 if cg["bpp"] == 4 else 64
    count = len(cg["data"]) // size
    raw = cg["data"][:count * size]
    if cg["bpp"] == 4:
        return np_nibbles(raw, count * 64).reshape(count, 8, 8)
    return np.frombuffer(raw, np.uint8).reshape(count, 8, 8)


def render_sheet(cg, pl, bank=0):
    tiles = all_tiles(cg)
    count = tiles.shape[0]
    if count == 0:
        return None
    tw = cg["tw"] if 0 < cg["tw"] < 0x100 and cg["th"] < 0x100 and cg["tw"] * cg["th"] == count else 16
    th = -(-count // tw)
    grid = np.zeros((th * tw, 8, 8), np.uint8)
    grid[:count] = tiles
    idx = grid.reshape(th, tw, 8, 8).transpose(0, 2, 1, 3).reshape(th * 8, tw * 8)
    pal = np.array(palette_rgba(pl, bank, cg["bpp"]), np.uint8)
    rgba = np_lookup(pal, idx.reshape(-1))
    if count < th * tw:  # unused cells past the last tile stay clear
        mask = np.zeros((th * tw, 8, 8), bool)
        mask[count:] = True
        rgba[mask.reshape(th, tw, 8, 8).transpose(0, 2, 1, 3).reshape(-1)] = 0
    return np_image(rgba, tw * 8, th * 8)


OAM_SIZES = {  # (shape, size) -> (w, h)
    (0, 0): (8, 8), (0, 1): (16, 16), (0, 2): (32, 32), (0, 3): (64, 64),
    (1, 0): (16, 8), (1, 1): (32, 8), (1, 2): (32, 16), (1, 3): (64, 32),
    (2, 0): (8, 16), (2, 1): (8, 32), (2, 2): (16, 32), (2, 3): (32, 64),
}


def render_cells(ncer, cg, pl):
    s = sections(ncer).get(b"KBEC")
    if not s:
        return []
    ncells, attr_type, cells_off = struct.unpack_from("<HHI", s, 0)
    entry = 16 if attr_type == 1 else 8
    base = cells_off  # relative to the section payload
    oam_base = base + ncells * entry
    shift = {0x10: 1, 0x20: 2, 0x30: 3}.get(cg["mapping"] & 0x30, 0) if cg["mapping"] else 0
    unit = 32 << shift  # bytes per oam tile index step in 1d mapping
    tile_bytes = 32 if cg["bpp"] == 4 else 64
    frames = []
    for c in range(min(ncells, 2048)):
        try:
            noam, _a, ooff = struct.unpack_from("<HHI", s, base + c * entry)
        except struct.error:
            break
        objs = []
        for k in range(noam):
            try:
                a0, a1, a2 = struct.unpack_from("<HHH", s, oam_base + ooff + k * 6)
            except struct.error:
                break
            y = a0 & 0xFF
            y = y - 256 if y > 127 else y
            x = a1 & 0x1FF
            x = x - 512 if x > 255 else x
            w, h = OAM_SIZES.get((a0 >> 14, a1 >> 14), (8, 8))
            affine = bool(a0 & 0x100)
            objs.append((x, y, w, h, a2 & 0x3FF, a2 >> 12,
                         (not affine) and bool(a1 & 0x1000), (not affine) and bool(a1 & 0x2000)))
        if not objs:
            continue
        minx = min(o[0] for o in objs)
        miny = min(o[1] for o in objs)
        maxx = max(o[0] + o[2] for o in objs)
        maxy = max(o[1] + o[3] for o in objs)
        if maxx - minx > 512 or maxy - miny > 512:
            continue
        img = Image.new("RGBA", (maxx - minx, maxy - miny), (0, 0, 0, 0))
        for x, y, w, h, tile, bank, hf, vf in reversed(objs):
            first = tile * unit // tile_bytes
            pal = palette_rgba(pl, bank if cg["bpp"] == 4 else 0, cg["bpp"])
            tiles_w = w // 8
            for ty in range(h // 8):
                for tx in range(tiles_w):
                    idx = first + ty * tiles_w + tx
                    sx = (tiles_w - 1 - tx) if hf else tx
                    sy = (h // 8 - 1 - ty) if vf else ty
                    draw_tile(img, cg, idx, pal, x - minx + sx * 8, y - miny + sy * 8, hf, vf)
        frames.append((c, img))
    return frames


def render_screen(nscr, cg, pl):
    s = sections(nscr).get(b"NRCS")
    if not s:
        return None
    w, h, _fmt, dsize = struct.unpack_from("<HHII", s, 0)
    if not (0 < w <= 1024 and 0 < h <= 1024):
        return None
    cols, rows = w // 8, h // 8
    n = cols * rows
    have = min(len(s[12:12 + dsize]) // 2, n)  # some screens declare more cells than they store
    ents = np.frombuffer(s[12:12 + dsize][:n * 2].ljust(n * 2, b"\0"), "<u2").astype(np.int64)
    tiles = all_tiles(cg)
    if tiles.shape[0] == 0:
        return None
    tidx = ents & 0x3FF
    missing = (tidx >= tiles.shape[0]) | (np.arange(n) >= have)  # foreign or unstored cells stay clear
    t = tiles[np.minimum(tidx, tiles.shape[0] - 1)].copy()
    t[missing] = 0
    hf, vf = (ents & 0x400) > 0, (ents & 0x800) > 0
    t[hf] = t[hf][:, :, ::-1]
    t[vf] = t[vf][:, ::-1, :]
    idx = t.reshape(rows, cols, 8, 8).transpose(0, 2, 1, 3).reshape(h, w).astype(np.int64)
    if cg["bpp"] == 4:
        bank = np.repeat(np.repeat((ents >> 12).reshape(rows, cols), 8, 0), 8, 1)
        full = np.array([c for b in range(16) for c in palette_rgba(pl, b, 4)], np.uint8)
        rgba = full[(bank * 16 + idx).reshape(-1)]
    else:
        rgba = np_lookup(np.array(palette_rgba(pl, 0, 8), np.uint8), idx.reshape(-1).astype(np.uint8))
    return np_image(rgba, w, h)


def ds_walk(rom):
    """yield (path, bytes, chain) for every file, unpacking compressed data and NARC archives.

    chain is the way back in: [["rom", name, lz], ["narc", index, lz], ...], lz being the
    compression byte (0x10/0x11) the step was stored with, or 0.
    """
    import ndspy.narc
    stack = []
    for name in _ds_names(rom):
        stack.append((name, rom.getFileByName(name), [["rom", name]]))
    while stack:
        name, data, chain = stack.pop()
        if not data:
            continue
        data = bytes(data)
        lz = 0
        if data[:1] in (b"\x10", b"\x11"):
            head = lz_decompress(data, limit=4)
            if head and head[:4] in WANTED:
                full = lz_decompress(data)
                if full:
                    lz, data = data[0], full
        chain = [*chain[:-1], [*chain[-1], lz]]
        if data[:4] not in WANTED:
            continue
        if data[:4] == b"NARC":
            try:
                arc = ndspy.narc.NARC(data)
            except Exception:  # noqa: BLE001, S112 - malformed archive, skip it
                continue
            names = {}
            try:
                for path, fid in _narc_names(arc):
                    names[fid] = path
            except (AttributeError, TypeError):
                names = {}
            for i, f in enumerate(arc.files):
                stack.append((f"{name}/{names.get(i, str(i))}", f, [*chain, ["narc", i]]))
            continue
        yield name, data, chain


def _ds_names(rom):
    out = []

    def rec(folder, prefix):
        out.extend(prefix + f for f in folder.files)
        for sub_name, sub in folder.folders:
            rec(sub, prefix + sub_name + "/")
    rec(rom.filenames, "")
    return out


def _narc_names(arc):
    out = []

    def rec(folder, prefix):
        for i, f in enumerate(folder.files):
            out.append((prefix + f, folder.firstID + i))
        for sub_name, sub in folder.folders:
            rec(sub, prefix + sub_name + "/")
    if arc.filenames is not None:
        rec(arc.filenames, "")
    return out


def rip_ds(path, out):
    import ndspy.rom
    import ndspy.texture
    rom = ndspy.rom.NintendoDSRom.fromFile(str(path))
    groups = {}
    for name, data, chain in ds_walk(rom):
        magic = data[:4]
        folder = name.rsplit("/", 1)[0] if "/" in name else ""
        stem = name.rsplit("/", 1)[-1].rsplit(".", 1)[0]
        g = groups.setdefault(folder, {"cg": [], "pl": [], "ce": [], "sc": []})
        if magic == b"RGCN":
            g["cg"].append((stem, data, chain))
        elif magic == b"RLCN":
            g["pl"].append((stem, data, chain))
        elif magic == b"RECN":
            g["ce"].append((stem, data, chain))
        elif magic == b"RCSN":
            g["sc"].append((stem, data, chain))
        elif magic in (b"BTX0", b"BMD0"):
            rip_nds_textures(name, data, out, chain)
    for folder, g in groups.items():
        pals = [(s, parse_nclr(d), c) for s, d, c in g["pl"]]
        pals = [(s, p, c) for s, p, c in pals if p]

        def pick_pal(stem, pals=pals):
            for s, p, c in pals:
                if s == stem:
                    return p, c
            for s, p, c in pals:
                if stem[:4] and s[:4] == stem[:4]:
                    return p, c
            return (pals[0][1], pals[0][2]) if pals else (None, None)
        for stem, d, cg_chain in g["cg"]:
            try:
                cg = parse_ncgr(d)
            except struct.error:
                continue
            if not cg or not cg["data"]:
                continue
            pl, pl_chain = pick_pal(stem)
            label = f"{folder}/{stem}" if folder else stem
            lone = len(g["cg"]) == 1
            cells = [(c, k) for s, c, k in g["ce"] if s == stem] or (
                [(g["ce"][0][1], g["ce"][0][2])] if len(g["ce"]) == 1 and lone else [])
            screens = [(c, k) for s, c, k in g["sc"] if s == stem] or (
                [(g["sc"][0][1], g["sc"][0][2])] if len(g["sc"]) == 1 and lone else [])
            base = {"cg": cg_chain, "pl": pl_chain}
            try:
                for ce, ce_chain in cells:
                    for i, (cell, frame) in enumerate(render_cells(ce, cg, pl)):
                        out.save("characters", f"{label}_{i:03d}", frame,
                                 dict(base, t="ds_cell", ce=ce_chain, cell=cell))
                for sc, sc_chain in screens:
                    img = render_screen(sc, cg, pl)
                    if img:
                        out.save("backgrounds", label, img, dict(base, t="ds_screen", sc=sc_chain))
                sheet = render_sheet(cg, pl)
                if sheet:
                    out.save("tile sheets", label, sheet, dict(base, t="ds_sheet"))
            except (struct.error, IndexError, ValueError):
                continue


def nds_texture(tex, colors):
    """decode a nitro 3d texture. ndspy 4.2's own renderer is broken (missing LUT), so it's done here."""
    fmt, w, h = int(tex.format), tex.width, tex.height
    d1, d2 = bytes(tex.data1 or b""), bytes(tex.data2 or b"")
    pal = [(c.r * 255 // 31, c.g * 255 // 31, c.b * 255 // 31, 255) for c in colors] if colors else []

    def pc(i):
        return pal[i] if 0 <= i < len(pal) else (0, 0, 0, 255)
    clear = (0, 0, 0, 0)
    out = bytearray(w * h * 4)

    def put(x, y, c):
        o = (y * w + x) * 4
        out[o:o + 4] = bytes(c)
    t0 = bool(tex.isColor0Transparent)
    n = w * h
    if fmt in (2, 3, 4, 1, 6, 7):
        if fmt == 7:
            rgba = np_bgr555(np.frombuffer(d1[:n * 2].ljust(n * 2, b"\0"), "<u2"), alpha_bit=True)
        else:
            palarr = np.array(pal or [(0, 0, 0, 255)], np.uint8)
            if fmt in (2, 3):
                bits = 2 if fmt == 2 else 4
                b8 = np.frombuffer(d1[:(n * bits + 7) // 8].ljust((n * bits + 7) // 8, b"\0"), np.uint8)
                shifts = np.arange(0, 8, bits, dtype=np.uint8)
                idx = ((b8[:, None] >> shifts) & ((1 << bits) - 1)).reshape(-1)[:n]
            else:
                idx = np_bytes(d1, n)
            if fmt in (1, 6):
                ib = 5 if fmt == 1 else 3
                ci = idx & ((1 << ib) - 1)
                al = (idx >> ib).astype(np.uint32) * 255 // ((1 << (8 - ib)) - 1)
                rgba = np_lookup(palarr, ci).copy()
                rgba[:, 3] = al.astype(np.uint8)
            else:
                rgba = np_lookup(palarr, idx).copy()
                if t0:
                    rgba[idx == 0] = 0
        return np_image(rgba, w, h)
    if fmt == 5:
        bw = w // 4
        for blk in range(min((w // 4) * (h // 4), len(d1) // 4, len(d2) // 2)):
            texels = struct.unpack_from("<I", d1, blk * 4)[0]
            info = struct.unpack_from("<H", d2, blk * 2)[0]
            base, mode = (info & 0x3FFF) * 2, info >> 14
            c0, c1 = pc(base), pc(base + 1)
            if mode == 0:
                cs = [c0, c1, pc(base + 2), clear]
            elif mode == 1:
                cs = [c0, c1, tuple((a + b) // 2 for a, b in zip(c0, c1, strict=True)), clear]
            elif mode == 2:
                cs = [c0, c1, pc(base + 2), pc(base + 3)]
            else:
                cs = [c0, c1, tuple((5 * a + 3 * b) // 8 for a, b in zip(c0, c1, strict=True)),
                      tuple((3 * a + 5 * b) // 8 for a, b in zip(c0, c1, strict=True))]
            bx, by = (blk % bw) * 4, (blk // bw) * 4
            for t in range(16):
                put(bx + t % 4, by + t // 4, cs[(texels >> (t * 2)) & 3])
    else:
        return None
    return Image.frombytes("RGBA", (w, h), bytes(out))


def rip_nds_textures(name, data, out, chain=None):
    import ndspy.texture
    try:
        if data[:4] == b"BMD0":
            off = data.find(b"TEX0")
            if off < 0:
                return
            size = struct.unpack_from("<I", data, off + 4)[0]
            block = data[off:off + size]
            hdr = b"BTX0" + struct.pack("<HHIHHI", 0xFEFF, 1, 0x14 + len(block), 0x10, 1, 0x14)
            data = hdr + block
        btx = ndspy.texture.NSBTX(data)
    except Exception:  # noqa: BLE001 - not every block parses
        return
    pals = list(btx.palettes)
    for tname, tex in btx.textures:
        pal = None
        for pname, p in pals:
            if pname.replace("_pl", "") == tname or pname.startswith(tname):
                pal = p
                break
        if pal is None and pals:
            pal = pals[0][1]
        try:
            img = nds_texture(tex, pal.colors if pal is not None else None)
            if img is None:
                continue
        except Exception:  # noqa: BLE001, S112 - one bad texture shouldn't stop the rip
            continue
        out.save("textures", f"{name.rsplit('.', 1)[0]}_{tname}", img,
                 {"t": "ds_tex", "file": chain, "tex": tname} if chain else None)


# ---------------- PS1 ----------------

def ps1_user_data(f):
    """the 2048-byte user area of every mode 2 form 1 sector in a raw .bin."""
    data = f.read()
    if len(data) % 2352 != 0:
        return data  # already a plain iso
    out = bytearray()
    for off in range(0, len(data), 2352):
        sub = data[off + 18]
        if sub & 0x20:  # form 2 (xa audio/video), skip
            continue
        out += data[off + 24:off + 24 + 2048]
    return bytes(out)


def tim_at(data, i):
    if data[i:i + 4] != b"\x10\x00\x00\x00":
        return None
    flags = struct.unpack_from("<I", data, i + 4)[0]
    if flags & ~0xF:
        return None
    bpp_mode, has_clut = flags & 7, bool(flags & 8)
    if bpp_mode > 3 or (bpp_mode < 2 and not has_clut):
        return None
    p = i + 8
    clut = None
    if has_clut:
        blen, _x, _y, cw, ch = struct.unpack_from("<IHHHH", data, p)
        if blen != 12 + cw * ch * 2 or not (0 < cw <= 256 and 0 < ch <= 512):
            return None
        clut = [struct.unpack_from("<H", data, p + 12 + k * 2)[0] for k in range(cw * ch)]
        p += blen
    blen, _x, _y, w16, h = struct.unpack_from("<IHHHH", data, p)
    if blen != 12 + w16 * h * 2 or not (0 < w16 <= 1024 and 0 < h <= 512):
        return None
    pix = data[p + 12:p + blen]
    if len(pix) < w16 * h * 2:
        return None
    width = {0: w16 * 4, 1: w16 * 2, 2: w16, 3: w16 * 2 // 3}[bpp_mode]
    return bpp_mode, clut, width, h, pix, p + blen - i


def tim_image(bpp_mode, clut, width, h, pix):
    n = width * h
    if bpp_mode == 0:
        return np_image(np_lookup(np_bgr555(clut[:16], zero_clear=True), np_nibbles(pix, n)), width, h)
    if bpp_mode == 1:
        return np_image(np_lookup(np_bgr555(clut[:256], zero_clear=True), np_bytes(pix, n)), width, h)
    if bpp_mode == 2:
        v = np.frombuffer(pix[:n * 2], "<u2")
        return np_image(np_bgr555(v, zero_clear=True), width, h)
    rgb = np_bytes(pix, n * 3).reshape(n, 3)
    return np_image(np.concatenate([rgb, np.full((n, 1), 255, np.uint8)], 1), width, h)


def rip_ps1(path, out):
    if path.suffix.lower() == ".cue":
        path = path.with_suffix(".bin")
    with open(path, "rb") as f:
        data = ps1_user_data(f)
    i, n = 0, 0
    while True:
        i = data.find(b"\x10\x00\x00\x00", i)
        if i < 0:
            break
        try:
            t = tim_at(data, i)
        except struct.error:
            t = None
        if t:
            bpp_mode, clut, w, h, pix, length = t
            try:
                out.save("textures", f"tim_{n:04d}", tim_image(bpp_mode, clut, w, h, pix), {"t": "tim", "at": i})
            except (IndexError, struct.error):
                pass
            n += 1
            i += length
        else:
            i += 4


# ---------------- PSP ----------------

def unswizzle(raw, width_bytes, height):
    out = bytearray(len(raw))
    rows = -(-height // 8)
    blocks_w = width_bytes // 16
    src = 0
    for by in range(rows):
        for bx in range(blocks_w):
            for r in range(8):
                y = by * 8 + r
                if y >= height:
                    src += 16
                    continue
                d = y * width_bytes + bx * 16
                out[d:d + 16] = raw[src:src + 16]
                src += 16
    return bytes(out)


def gim_colors(fmt, v):
    v = np.asarray(v, np.uint16)
    if fmt == 0:
        r, g, b = v & 31, (v >> 5) & 63, (v >> 11) & 31
        return np.stack([(r * 255 // 31), (g * 255 // 63), (b * 255 // 31), np.full(v.shape, 255)], -1).astype(np.uint8)
    if fmt == 1:
        r, g, b = v & 31, (v >> 5) & 31, (v >> 10) & 31
        return np.stack([(r * 255 // 31), (g * 255 // 31), (b * 255 // 31), np.where(v >> 15, 255, 0)], -1).astype(np.uint8)
    return np.stack([(v & 15) * 17, ((v >> 4) & 15) * 17, ((v >> 8) & 15) * 17, ((v >> 12) & 15) * 17], -1).astype(np.uint8)


def gim_block_image(data, off):
    """parse an image/palette block body at `off` -> (fmt, w, h, pixel bytes)."""
    _hlen, _u, fmt, order, w, h, _bpp, pitch_align, _height_align = struct.unpack_from("<HHHHHHHHH", data, off)
    pix_start, pix_end = struct.unpack_from("<II", data, off + 0x1C)
    if not (0 < w <= 4096 and 0 < h <= 4096) or fmt > 5:
        return None
    raw = data[off + pix_start:off + pix_end]
    bits = {0: 16, 1: 16, 2: 16, 3: 32, 4: 4, 5: 8}[fmt]
    align = max(pitch_align, 1)
    width_bytes = -(-(w * bits // 8) // align) * align if bits >= 8 else -(-((w + 1) // 2) // align) * align
    if order == 1 and width_bytes % 16 == 0:
        raw = unswizzle(raw, width_bytes, h)
    return fmt, w, h, raw, width_bytes


def gim_images(data):
    imgs = []
    pos = 16
    image = palette = None
    while pos + 16 <= len(data):
        bid, _u, size, _nxt, doff = struct.unpack_from("<HHIII", data, pos)
        if size < 16:
            break
        if bid == 0x04:
            image = gim_block_image(data, pos + doff)
        elif bid == 0x05:
            palette = gim_block_image(data, pos + doff)
        step = doff if bid in (0x02, 0x03) else size  # descend into root / picture, else skip the block
        if step < 16:  # a zero offset would spin here forever
            break
        pos += step
        if image and (image[0] < 4 or palette):
            imgs.append((image, palette))
            image = palette = None
    out = []
    for (fmt, w, h, raw, wb), pal in imgs:
        rows = np.frombuffer(raw[:wb * h].ljust(wb * h, b"\0"), np.uint8).reshape(h, wb)
        if fmt == 3:
            rgba = rows[:, :w * 4].reshape(h * w, 4)
        elif fmt < 3:
            v = rows[:, :w * 2].copy().view("<u2").reshape(-1)
            rgba = gim_colors(fmt, v)
        else:
            pfmt, pw, _ph, praw, _pwb = pal
            ncol = min(pw, 256)
            if pfmt == 3:
                colors = np_bytes(praw, ncol * 4).reshape(ncol, 4)
            else:
                colors = gim_colors(pfmt, np.frombuffer(praw[:ncol * 2].ljust(ncol * 2, b"\0"), "<u2"))
            if fmt == 4:
                idx = np.stack([rows[:, :(w + 1) // 2] & 15, rows[:, :(w + 1) // 2] >> 4], -1).reshape(h, -1)[:, :w]
            else:
                idx = rows[:, :w]
            rgba = np_lookup(colors, idx.reshape(-1))
        out.append(np_image(rgba, w, h))
    return out


def tim2_images(data):
    """TIM2 (ps2-era, common in psp ports): 16/24/32-bit direct and 4/8-bit indexed."""
    if data[:4] != b"TIM2":
        return []
    count = struct.unpack_from("<H", data, 6)[0]
    pos = 16 if data[5] == 0 else 128
    out = []
    for _ in range(min(count, 64)):
        total, clut_size, img_size, hsize, clut_n = struct.unpack_from("<IIIHH", data, pos)
        _pf, _mips, clut_type, img_type = data[pos + 16:pos + 20]
        w, h = struct.unpack_from("<HH", data, pos + 20)
        if not (0 < w <= 4096 and 0 < h <= 4096) or total == 0:
            break
        pix = data[pos + hsize:pos + hsize + img_size]
        clut_raw = data[pos + hsize + img_size:pos + hsize + img_size + clut_size]

        n = w * h
        if img_type == 3:
            rgba = np_bytes(pix, n * 4).reshape(n, 4).copy()
            rgba[:, 3] = np.minimum(rgba[:, 3].astype(np.uint16) * 2, 255).astype(np.uint8)
        elif img_type == 2:
            rgba = np.concatenate([np_bytes(pix, n * 3).reshape(n, 3), np.full((n, 1), 255, np.uint8)], 1)
        elif img_type == 1:
            rgba = np_bgr555(np.frombuffer(pix[:n * 2].ljust(n * 2, b"\0"), "<u2"), alpha_bit=True)
        elif img_type in (4, 5):
            ckind = clut_type & 0x1F
            ncol = min(clut_n, 256)
            if ckind == 3:
                pal = np_bytes(clut_raw, ncol * 4).reshape(ncol, 4).copy()
                pal[:, 3] = np.minimum(pal[:, 3].astype(np.uint16) * 2, 255).astype(np.uint8)
            elif ckind == 2:
                pal = np.concatenate([np_bytes(clut_raw, ncol * 3).reshape(ncol, 3), np.full((ncol, 1), 255, np.uint8)], 1)
            else:
                pal = np_bgr555(np.frombuffer(clut_raw[:ncol * 2].ljust(ncol * 2, b"\0"), "<u2"), alpha_bit=True)
            if img_type == 5 and ncol == 256 and not clut_type & 0x80:
                # ps2 csm1 clut order: swap the middle two blocks of every 32 entries
                order = [(i & ~0x18) | ((i & 0x08) << 1) | ((i & 0x10) >> 1) for i in range(256)]
                pal = pal[order]
            idx = np_nibbles(pix, n) if img_type == 4 else np_bytes(pix, n)
            rgba = np_lookup(pal, idx)
        else:
            break
        img = np_image(rgba, w, h)
        out.append(img)
        pos += total
    return out


def gzip_blobs(data, limit=16 * 1024 * 1024):
    """decompress every gzip stream in a disc image; many psp archives pack their files this way.

    streams are fed in 1MB pieces through a zero-copy view and skipped past once read.
    """
    view = memoryview(data)
    i, total = 0, 0
    while total < MAX_GZIP_TOTAL:
        i = data.find(b"\x1f\x8b\x08", i)
        if i < 0:
            return
        d = zlib.decompressobj(16 + zlib.MAX_WBITS)
        parts, size, pos = [], 0, i
        try:
            while not d.eof and pos < len(data) and size < limit:
                chunk = view[pos:pos + (1 << 20)]
                pos += len(chunk)
                piece = d.decompress(chunk, limit - size)
                parts.append(piece)
                size += len(piece)
                if d.unconsumed_tail:
                    break
        except zlib.error:
            i += 3
            continue
        if size > 64:
            total += size
            yield b"".join(parts)
        i = max(i + 3, pos - len(d.unused_data)) if d.eof else max(i + 3, pos)


def rip_psp(path, out):
    # mapped, not read in: a ps2 dvd image runs past 4GB
    with open(path, "rb") as f:
        data = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
    scan_psp_images(data, out, on_disc=True)
    for blob in gzip_blobs(data):
        scan_psp_images(blob, out)


def scan_psp_images(data, out, on_disc=False):
    """on_disc: offsets point into the iso itself, so paint can write edits back there."""
    n = len(out.seen)
    i = 0
    while True:
        i = data.find(b"MIG.00.1PSP\x00", i)
        if i < 0:
            break
        try:
            for k, img in enumerate(gim_images(data[i:i + 16 * 1024 * 1024])):
                out.save("textures", f"gim_{n:04d}", img, {"t": "gim", "at": i, "n": k} if on_disc else None)
                n += 1
        except (struct.error, IndexError, ValueError, TypeError):
            pass
        i += 12
    for magic in (b"TIM2\x03", b"TIM2\x04"):  # ps2 games use both versions; the layout is the same
        i = 0
        while True:
            i = data.find(magic, i)
            if i < 0:
                break
            try:
                for k, img in enumerate(tim2_images(data[i:tim2_end(data, i)])):
                    out.save("textures", f"tim2_{n:04d}", img, {"t": "tim2", "at": i, "n": k} if on_disc else None)
                    n += 1
            except (struct.error, IndexError, ValueError, TypeError):
                pass
            i += 6

    i = 0
    while True:
        i = data.find(b"\x89PNG\r\n\x1a\n", i)
        if i < 0:
            break
        end = data.find(b"IEND", i)
        if end < 0:
            break
        try:
            img = Image.open(io.BytesIO(data[i:end + 8]))
            img.load()
            out.save("images", f"png_{n:04d}", img.convert("RGBA"),
                     {"t": "png", "at": i, "len": end + 8 - i} if on_disc else None)
            n += 1
        except (OSError, ValueError):
            pass
        i = end


def tim2_end(data, i):
    """where a TIM2 file ends, from its pictures' sizes; slicing a fixed 16MB per hit crawls on ps2 discs."""
    pos = i + (16 if data[i + 5] == 0 else 128)
    for _ in range(min(struct.unpack_from("<H", data, i + 6)[0], 64)):
        total = struct.unpack_from("<I", data, pos)[0]
        if not 0 < total <= 16 * 1024 * 1024:
            break
        pos += total
    return min(pos, i + 16 * 1024 * 1024)


def main():
    src, dest = Path(sys.argv[1]), Path(sys.argv[2])
    out = Out(dest)
    ext = src.suffix.lower()
    if ext == ".nds":
        rip_ds(src, out)
    elif ext in (".cue", ".bin"):
        rip_ps1(src, out)
    elif ext == ".iso":
        rip_psp(src, out)
    else:
        print(f"FAIL can't rip {ext} files")
        sys.exit(1)
    if not out.counts:
        print("FAIL found no art this game stores in a standard format")
        sys.exit(1)
    if out.sources:
        import json
        (dest / "art.json").write_text(json.dumps({"game": src.name, "art": out.sources}) + "\n", encoding="utf-8")
    print(" ".join(f"{v} {k}" for k, v in sorted(out.counts.items())))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
