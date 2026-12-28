"""put edited art back into a game. runs inside the cartridge tools image.

usage: paint.py <game file> <art folder> <output game file>
reads the art.json `cart rip` left beside the pngs, finds the pngs that changed, and writes them
back in the game's own format. edits snap to the colours the game already uses (each sprite keeps
its palette), so nothing else that shares that palette shifts. only changed 8x8 tiles are touched.
the output is a fresh copy; the original isn't modified. prints one summary line.
"""
import io
import json
import struct
import sys
import zlib
from pathlib import Path

import numpy as np
import rip
from PIL import Image

# ---------------- shared ----------------


def load_rgba(path):
    return np.array(Image.open(path).convert("RGBA"), np.uint8)


def nearest(rgba, pal, skip0=True):
    """palette index for each pixel: transparent -> 0, else the closest opaque palette colour."""
    flat = rgba.reshape(-1, 4)
    out = np.zeros(flat.shape[0], np.int64)
    opaque = flat[:, 3] >= 128
    if not opaque.any():
        return out.reshape(rgba.shape[:2])
    cand = np.arange(1 if skip0 else 0, len(pal))
    if cand.size == 0:
        return out.reshape(rgba.shape[:2])
    colors, inv = np.unique(flat[opaque, :3].astype(np.int32), axis=0, return_inverse=True)
    p = np.asarray(pal, np.int32)[cand, :3]
    d = ((colors[:, None, :] - p[None, :, :]) ** 2).sum(-1)
    out[opaque] = cand[d.argmin(1)][inv.reshape(-1)]
    return out.reshape(rgba.shape[:2])


def rgb555(rgba, keep_top=None):
    """rgba -> bgr555 words. transparent pixels become 0x0000 (the psx/ds 'see-through' colour)."""
    r, g, b, a = (rgba[..., i].astype(np.uint16) for i in range(4))
    v = (r * 31 + 127) // 255 | ((g * 31 + 127) // 255) << 5 | ((b * 31 + 127) // 255) << 10
    if keep_top is not None:
        v |= keep_top & 0x8000
    v = np.where((v & 0x7FFF) == 0, np.uint16(0x0421) | (v & 0x8000), v)  # opaque black can't be 0x0000
    return np.where(a < 128, 0, v).astype(np.uint16)


def changed(art_dir, rel, info):
    p = art_dir / rel
    if not p.exists():
        return None
    img = load_rgba(p)
    if zlib.crc32(img.tobytes()) == info["crc"]:
        return None
    return img


def pack4(idx):
    flat = idx.reshape(-1).astype(np.uint8)
    if flat.size % 2:
        flat = np.append(flat, 0)
    return (flat[0::2] & 15 | (flat[1::2] & 15) << 4).astype(np.uint8)


def unpack4(raw, count):
    return rip.np_nibbles(raw, count)


def only_changed(img, old_rgba, new_vals, old_vals):
    """keep the stored value for every pixel the edit didn't touch, so nothing re-encodes by accident."""
    mask = (img != old_rgba).any(-1)
    return np.where(mask, new_vals, old_vals)


class Skip(Exception):
    """an edit that can't go back in; reported, the rest still lands."""


# ---------------- DS ----------------

def lz_store(data, kind):
    """a valid lz10/lz11 stream with every byte stored literally. bigger, never wrong."""
    out = bytearray([kind, len(data) & 0xFF, (len(data) >> 8) & 0xFF, (len(data) >> 16) & 0xFF])
    for i in range(0, len(data), 8):
        out.append(0)
        out += data[i:i + 8]
    while len(out) % 4:
        out.append(0)
    return bytes(out)


def section_spans(data):
    """{magic: (payload start, payload end)} for a nitro file."""
    out = {}
    hsize, count = struct.unpack_from("<HH", data, 12)
    off = hsize
    for _ in range(count):
        if off + 8 > len(data):
            break
        size = struct.unpack_from("<I", data, off + 4)[0]
        if size < 8:
            break
        out[data[off:off + 4]] = (off + 8, off + size)
        off += size
    return out


class DsFiles:
    """read and write files anywhere in a rom, through NARC archives and lz compression."""

    def __init__(self, path):
        import ndspy.rom
        self.rom = ndspy.rom.NintendoDSRom.fromFile(str(path))
        self.data, self.lz, self.dirty = {}, {}, set()

    def key(self, chain):
        return tuple((s[0], s[1]) for s in chain)

    def get(self, chain):
        import ndspy.narc
        k = self.key(chain)
        if k in self.data:
            return self.data[k]
        if len(chain) == 1:
            raw = bytes(self.rom.getFileByName(chain[0][1]))
        else:
            raw = bytes(ndspy.narc.NARC(self.get(chain[:-1])).files[chain[-1][1]])
        lz = chain[-1][2] if len(chain[-1]) > 2 else 0
        data = rip.lz_decompress(raw) if lz else raw
        if data is None:
            raise Skip("compressed file didn't unpack")
        self.data[k], self.lz[k] = bytearray(data), lz
        return self.data[k]

    def touch(self, chain):
        # every archive on the way down as well: a file inside a NARC only reaches the rom if each
        # archive holding it gets rebuilt too (marking parents during commit came too late, edits got lost)
        for i in range(1, len(chain) + 1):
            self.dirty.add(self.key(chain[:i]))

    def commit(self):
        import ndspy.narc
        for k in sorted(self.dirty, key=len, reverse=True):
            data = bytes(self.data[k])
            if self.lz[k]:
                data = lz_store(data, self.lz[k])
            if len(k) == 1:
                self.rom.setFileByName(k[0][1], data)
                continue
            parent = k[:-1]
            arc = ndspy.narc.NARC(bytes(self.data[parent]))
            arc.files[k[-1][1]] = data
            self.data[parent][:] = arc.save()
        return self.rom.save()


def ds_palette(fs, chain, bank, bpp):
    pl = rip.parse_nclr(bytes(fs.get(chain))) if chain else None
    return np.array(rip.palette_rgba(pl, bank, bpp), np.uint8)


class Tiles:
    """the tile bytes inside an NCGR, editable in place."""

    def __init__(self, fs, chain):
        self.fs, self.chain = fs, chain
        self.buf = fs.get(chain)
        start, end = section_spans(bytes(self.buf))[b"RAHC"]
        s = self.buf[start:end]
        _th, _tw, bpp, _m, _l, dsize, doff = struct.unpack_from("<HHIIIII", s, 0)
        self.bpp = 4 if bpp == 3 else 8
        self.size = 32 if self.bpp == 4 else 64
        self.at = start + max(doff, 24)
        self.count = min(dsize, len(self.buf) - self.at) // self.size
        self.cg = rip.parse_ncgr(bytes(self.buf))

    def read(self, t):
        raw = bytes(self.buf[self.at + t * self.size:self.at + (t + 1) * self.size])
        if self.bpp == 4:
            return rip.np_nibbles(raw, 64).reshape(8, 8)
        return np.frombuffer(raw, np.uint8).reshape(8, 8)

    def write(self, t, idx):
        if not 0 <= t < self.count:
            return
        idx = idx.astype(np.uint8).reshape(-1)
        raw = (idx[0::2] & 15 | (idx[1::2] & 15) << 4).astype(np.uint8).tobytes() if self.bpp == 4 else idx.tobytes()
        o = self.at + t * self.size
        self.buf[o:o + self.size] = raw
        self.fs.touch(self.chain)


def put_block(tiles, t, block, old_block, pal, keep=None):
    """write one 8x8 block back into tile t if any of its pixels changed."""
    if np.array_equal(block, old_block) and keep is None:
        return False
    cur = tiles.read(t)
    new = nearest(block, pal)
    same = (block == old_block).all(-1)
    if keep is not None:
        same |= ~keep
    new = np.where(same, cur, new)
    if np.array_equal(new, cur):
        return False
    tiles.write(t, new)
    return True


def paint_ds_sheet(fs, info, img):
    tiles = Tiles(fs, info["cg"])
    pal = ds_palette(fs, info["pl"], 0, tiles.bpp)
    old = np.array(rip.render_sheet(tiles.cg, rip.parse_nclr(bytes(fs.get(info["pl"]))) if info["pl"] else None), np.uint8)
    if img.shape != old.shape:
        raise Skip(f"size changed ({img.shape[1]}x{img.shape[0]}, was {old.shape[1]}x{old.shape[0]})")
    tw = old.shape[1] // 8
    for t in range(tiles.count):
        y, x = (t // tw) * 8, (t % tw) * 8
        put_block(tiles, t, img[y:y + 8, x:x + 8], old[y:y + 8, x:x + 8], pal)


def cell_objs(ncer, cg, cell):
    """the objs of one cell, frame-relative, in draw order (last drawn = on top)."""
    s = rip.sections(ncer)[b"KBEC"]
    ncells, attr_type, cells_off = struct.unpack_from("<HHI", s, 0)
    entry = 16 if attr_type == 1 else 8
    oam_base = cells_off + ncells * entry
    shift = {0x10: 1, 0x20: 2, 0x30: 3}.get(cg["mapping"] & 0x30, 0) if cg["mapping"] else 0
    unit, tile_bytes = 32 << shift, 32 if cg["bpp"] == 4 else 64
    noam, _a, ooff = struct.unpack_from("<HHI", s, cells_off + cell * entry)
    objs = []
    for k in range(noam):
        a0, a1, a2 = struct.unpack_from("<HHH", s, oam_base + ooff + k * 6)
        y = a0 & 0xFF
        y = y - 256 if y > 127 else y
        x = a1 & 0x1FF
        x = x - 512 if x > 255 else x
        w, h = rip.OAM_SIZES.get((a0 >> 14, a1 >> 14), (8, 8))
        affine = bool(a0 & 0x100)
        objs.append((x, y, w, h, (a2 & 0x3FF) * unit // tile_bytes, a2 >> 12,
                     (not affine) and bool(a1 & 0x1000), (not affine) and bool(a1 & 0x2000)))
    minx, miny = min(o[0] for o in objs), min(o[1] for o in objs)
    return [(x - minx, y - miny, w, h, first, bank, hf, vf) for x, y, w, h, first, bank, hf, vf in reversed(objs)]


def paint_ds_cell(fs, info, img):
    tiles = Tiles(fs, info["cg"])
    pl = rip.parse_nclr(bytes(fs.get(info["pl"]))) if info["pl"] else None
    ncer = bytes(fs.get(info["ce"]))
    frames = dict(rip.render_cells(ncer, tiles.cg, pl))
    old = np.array(frames[info["cell"]], np.uint8)
    if img.shape != old.shape:
        raise Skip("size changed")
    objs = cell_objs(ncer, tiles.cg, info["cell"])
    # each pixel belongs to the obj you see there: the top one that's opaque, else the top one covering it
    owner = np.full(old.shape[:2], -1)
    solid = np.full(old.shape[:2], -1)
    for n, (x, y, w, h, first, _bank, hf, vf) in enumerate(objs):
        tw = w // 8
        for ty in range(h // 8):
            for tx in range(tw):
                px = tiles.read(first + ty * tw + tx)
                px = px[:, ::-1] if hf else px
                px = px[::-1, :] if vf else px
                sx = (tw - 1 - tx) if hf else tx
                sy = (h // 8 - 1 - ty) if vf else ty
                X, Y = x + sx * 8, y + sy * 8
                if X < 0 or Y < 0 or X + 8 > old.shape[1] or Y + 8 > old.shape[0]:
                    continue
                owner[Y:Y + 8, X:X + 8] = n
                solid[Y:Y + 8, X:X + 8] = np.where(px > 0, n, solid[Y:Y + 8, X:X + 8])
    owner = np.where(solid >= 0, solid, owner)
    for n, (x, y, w, h, first, bank, hf, vf) in enumerate(objs):
        pal = ds_palette(fs, info["pl"], bank if tiles.bpp == 4 else 0, tiles.bpp)
        tw = w // 8
        for ty in range(h // 8):
            for tx in range(tw):
                sx = (tw - 1 - tx) if hf else tx
                sy = (h // 8 - 1 - ty) if vf else ty
                X, Y = x + sx * 8, y + sy * 8
                if X < 0 or Y < 0 or X + 8 > old.shape[1] or Y + 8 > old.shape[0]:
                    continue
                blk, oblk, own = img[Y:Y + 8, X:X + 8], old[Y:Y + 8, X:X + 8], owner[Y:Y + 8, X:X + 8] == n
                if hf:
                    blk, oblk, own = blk[:, ::-1], oblk[:, ::-1], own[:, ::-1]
                if vf:
                    blk, oblk, own = blk[::-1], oblk[::-1], own[::-1]
                if not np.array_equal(blk[own], oblk[own]):
                    put_block(tiles, first + ty * tw + tx, blk, oblk, pal, keep=own)


def paint_ds_screen(fs, info, img):
    tiles = Tiles(fs, info["cg"])
    pl = rip.parse_nclr(bytes(fs.get(info["pl"]))) if info["pl"] else None
    nscr = bytes(fs.get(info["sc"]))
    old = np.array(rip.render_screen(nscr, tiles.cg, pl), np.uint8)
    if img.shape != old.shape:
        raise Skip("size changed")
    s = rip.sections(nscr)[b"NRCS"]
    w, h, _fmt, dsize = struct.unpack_from("<HHII", s, 0)
    cols = w // 8
    n = min(cols * (h // 8), dsize // 2)
    ents = struct.unpack_from(f"<{n}H", s, 12)
    # screens reuse tiles (a whole backdrop is often one tile). every spot that uses a tile has to
    # agree on its new pixels, or the edit would repeat everywhere that tile shows
    wants, touched = {}, set()
    for c, e in enumerate(ents):
        t, hf, vf = e & 0x3FF, e & 0x400, e & 0x800
        if t >= tiles.count:
            continue
        y, x = (c // cols) * 8, (c % cols) * 8
        blk, oblk = img[y:y + 8, x:x + 8], old[y:y + 8, x:x + 8]
        if hf:
            blk, oblk = blk[:, ::-1], oblk[:, ::-1]
        if vf:
            blk, oblk = blk[::-1], oblk[::-1]
        cur = tiles.read(t)
        if np.array_equal(blk, oblk):
            wants.setdefault(t, []).append(cur)
            continue
        pal = ds_palette(fs, info["pl"], (e >> 12) if tiles.bpp == 4 else 0, tiles.bpp)
        wants.setdefault(t, []).append(np.where((blk == oblk).all(-1), cur, nearest(blk, pal)))
        touched.add(t)
    clash = 0
    for t in touched:
        first = wants[t][0]
        if all(np.array_equal(first, o) for o in wants[t][1:]):
            tiles.write(t, first)
        else:
            clash += 1
    if clash and clash == len(touched):
        raise Skip("every edited spot sits on a tile the screen repeats elsewhere")
    return f"{clash} repeated tile{'s' if clash != 1 else ''} left alone" if clash else None


def paint_ds_tex(fs, info, img):
    import ndspy.texture
    buf = fs.get(info["file"])
    data = bytes(buf)
    base = 0
    if data[:4] == b"BMD0":
        base = data.find(b"TEX0")
        size = struct.unpack_from("<I", data, base + 4)[0]
        block = data[base:base + size]
        data = b"BTX0" + struct.pack("<HHIHHI", 0xFEFF, 1, 0x14 + len(block), 0x10, 1, 0x14) + block
        base -= 0x14
    btx = ndspy.texture.NSBTX(data)
    tex = dict(btx.textures).get(info["tex"])
    if tex is None:
        raise Skip("texture not found")
    pals = list(btx.palettes)
    pal = next((p for n, p in pals if n.replace("_pl", "") == info["tex"] or n.startswith(info["tex"])),
               pals[0][1] if pals else None)
    fmt, w, h = int(tex.format), tex.width, tex.height
    if img.shape[:2] != (h, w):
        raise Skip("size changed")
    d1 = bytes(tex.data1 or b"")
    at = data.find(d1)
    if not d1 or at < 0:
        raise Skip("couldn't place the texture data")
    colors = np.array([(c.r * 255 // 31, c.g * 255 // 31, c.b * 255 // 31, 255) for c in pal.colors], np.uint8) \
        if pal is not None else np.zeros((1, 4), np.uint8)
    if fmt == 7:
        new = (rgb555(img) | np.where(img[..., 3] >= 128, 0x8000, 0).astype(np.uint16)).astype("<u2").tobytes()
    elif fmt in (2, 3, 4):
        bits = {2: 2, 3: 4, 4: 8}[fmt]
        idx = nearest(img, colors, skip0=bool(tex.isColor0Transparent)).reshape(-1).astype(np.uint8)
        per = 8 // bits
        idx = idx.reshape(-1, per)
        new = np.zeros(idx.shape[0], np.uint8)
        for k in range(per):
            new |= (idx[:, k] & ((1 << bits) - 1)) << (k * bits)
        new = new.tobytes()
    elif fmt in (1, 6):
        ib = 5 if fmt == 1 else 3
        ci = nearest(np.concatenate([img[..., :3], np.full(img.shape[:2] + (1,), 255, np.uint8)], -1),
                     colors[: 1 << ib], skip0=False)
        al = (img[..., 3].astype(np.int32) * ((1 << (8 - ib)) - 1) + 127) // 255
        new = (ci | al << ib).astype(np.uint8).tobytes()
    else:
        new = tex4x4(img, d1, bytes(tex.data2 or b""), colors, w, h)
    if len(new) != len(d1):
        raise Skip("texture data size changed")
    o = base + at
    buf[o:o + len(new)] = new
    fs.touch(info["file"])


def tex4x4(img, d1, d2, colors, w, h):
    """compressed 4x4 textures: each changed block re-picks its texels from that block's own 2-4 colours.

    the block palettes stay as they are, so the data keeps its size and other blocks don't move.
    """
    out = bytearray(d1)
    bw = w // 4
    pal = [tuple(int(v) for v in c) for c in colors]

    def pc(i):
        return pal[i] if 0 <= i < len(pal) else (0, 0, 0, 255)
    for blk in range(min(bw * (h // 4), len(d1) // 4, len(d2) // 2)):
        info = struct.unpack_from("<H", d2, blk * 2)[0]
        base, mode = (info & 0x3FFF) * 2, info >> 14
        c0, c1 = pc(base), pc(base + 1)
        if mode == 0:
            cs = [c0, c1, pc(base + 2), None]
        elif mode == 1:
            cs = [c0, c1, tuple((a + b) // 2 for a, b in zip(c0, c1, strict=True)), None]
        elif mode == 2:
            cs = [c0, c1, pc(base + 2), pc(base + 3)]
        else:
            cs = [c0, c1, tuple((5 * a + 3 * b) // 8 for a, b in zip(c0, c1, strict=True)),
                  tuple((3 * a + 5 * b) // 8 for a, b in zip(c0, c1, strict=True))]
        bx, by = (blk % bw) * 4, (blk // bw) * 4
        px = img[by:by + 4, bx:bx + 4].reshape(16, 4).astype(np.int32)
        old = struct.unpack_from("<I", d1, blk * 4)[0]
        word = 0
        for t in range(16):
            r, g, b, a = px[t]
            if a < 128 and cs[3] is None:
                k = 3
            else:
                k = min((i for i in range(4) if cs[i] is not None),
                        key=lambda i, r=r, g=g, b=b: (cs[i][0] - r) ** 2 + (cs[i][1] - g) ** 2 + (cs[i][2] - b) ** 2)
            word |= k << (t * 2)
        if word != old:
            struct.pack_into("<I", out, blk * 4, word)
    return bytes(out)


# ---------------- PS1 ----------------

def _luts():
    f, b, e = [0] * 256, [0] * 256, [0] * 256
    for i in range(256):
        j = (i << 1) ^ (0x11D if i & 0x80 else 0)
        f[i] = j & 0xFF
        b[i ^ (j & 0xFF)] = i
        v = i
        for _ in range(8):
            v = (v >> 1) ^ (0xD8018001 if v & 1 else 0)
        e[i] = v
    return f, b, e


ECC_F, ECC_B, EDC = _luts()


def ecc_block(sec, major_count, minor_count, major_mult, minor_inc, dest):
    size = major_count * minor_count
    src = sec[0xC:]
    for major in range(major_count):
        index = (major >> 1) * major_mult + (major & 1)
        a = b = 0
        for _ in range(minor_count):
            t = src[index]
            index += minor_inc
            if index >= size:
                index -= size
            a ^= t
            b ^= t
            a = ECC_F[a]
        a = ECC_B[ECC_F[a] ^ b]
        sec[dest + major] = a
        sec[dest + major + major_count] = a ^ b


def fix_sector(sec):
    """recompute EDC and ECC for a mode 2 form 1 sector after its data changed."""
    edc = 0
    for x in sec[0x10:0x818]:
        edc = (edc >> 8) ^ EDC[(edc ^ x) & 0xFF]
    sec[0x818:0x81C] = struct.pack("<I", edc)
    head = bytes(sec[12:16])
    sec[12:16] = b"\0\0\0\0"  # mode 2 ecc is computed with a zeroed header
    ecc_block(sec, 86, 24, 2, 86, 0x81C)
    ecc_block(sec, 52, 43, 86, 88, 0x8C8)
    sec[12:16] = head


class Ps1Disc:
    """a .bin opened for writing through the 2048-byte user view rip read it with."""

    def __init__(self, f):
        self.f = f
        f.seek(0, 2)
        size = f.tell()
        self.raw = size % 2352 == 0
        self.map = []
        if self.raw:
            for s in range(size // 2352):
                f.seek(s * 2352 + 18)
                if not f.read(1)[0] & 0x20:
                    self.map.append(s)
        self.touched = set()

    def read(self, at, n):
        out = bytearray()
        while n > 0:
            if not self.raw:
                self.f.seek(at)
                return bytes(self.f.read(n))
            s, o = divmod(at, 2048)
            take = min(n, 2048 - o)
            self.f.seek(self.map[s] * 2352 + 24 + o)
            out += self.f.read(take)
            at, n = at + take, n - take
        return bytes(out)

    def write(self, at, data):
        if not self.raw:
            self.f.seek(at)
            self.f.write(data)
            return
        pos = 0
        while pos < len(data):
            s, o = divmod(at + pos, 2048)
            take = min(len(data) - pos, 2048 - o)
            self.f.seek(self.map[s] * 2352 + 24 + o)
            self.f.write(data[pos:pos + take])
            self.touched.add(self.map[s])
            pos += take

    def finish(self):
        for s in sorted(self.touched):
            self.f.seek(s * 2352)
            sec = bytearray(self.f.read(2352))
            if sec[15] == 2:
                fix_sector(sec)
                self.f.seek(s * 2352)
                self.f.write(sec)


def paint_tim(disc, info, img):
    at = info["at"]
    head = disc.read(at, 8)
    flags = struct.unpack_from("<I", head, 4)[0]
    mode, has_clut = flags & 7, bool(flags & 8)
    p = at + 8
    clut = None
    if has_clut:
        blen, _x, _y, cw, ch = struct.unpack("<IHHHH", disc.read(p, 12))
        clut = np.frombuffer(disc.read(p + 12, cw * ch * 2), "<u2")
        p += blen
    _blen, _x, _y, w16, h = struct.unpack("<IHHHH", disc.read(p, 12))
    width = {0: w16 * 4, 1: w16 * 2, 2: w16, 3: w16 * 2 // 3}[mode]
    if img.shape[:2] != (h, width):
        raise Skip("size changed")
    p += 12
    old = disc.read(p, w16 * h * 2)
    old_rgba = np.array(rip.tim_image(mode, clut, width, h, old), np.uint8)
    if mode in (0, 1):
        n = 16 if mode == 0 else 256
        words = clut[:n]
        clear = np.nonzero(words == 0)[0]
        # opaque pixels never pick the see-through colour (0x0000); clear pixels use it
        solid = np.nonzero(words != 0)[0]
        if solid.size == 0:
            raise Skip("palette is all see-through")
        pal = rip.np_bgr555(words[solid])
        idx = solid[nearest(np.concatenate([img[..., :3], np.full(img.shape[:2] + (1,), 255, np.uint8)], -1),
                            pal, skip0=False)]
        if clear.size:
            idx = np.where(img[..., 3] < 128, clear[0], idx)
        if mode == 0:
            was = unpack4(old, width * h).reshape(h, width)
            new = pack4(only_changed(img, old_rgba, idx, was)).tobytes()
        else:
            was = np.frombuffer(old, np.uint8)[:width * h].reshape(h, width)
            new = only_changed(img, old_rgba, idx, was).astype(np.uint8).tobytes()
    elif mode == 2:
        was = np.frombuffer(old, "<u2").reshape(h, width)
        new = only_changed(img, old_rgba, rgb555(img, keep_top=was), was).astype("<u2").tobytes()
    else:
        was = np.frombuffer(old, np.uint8)[:width * h * 3].reshape(h, width, 3)
        new = np.where((img != old_rgba).any(-1)[..., None], img[..., :3], was).astype(np.uint8).tobytes()
        new = new.ljust(len(old), b"\0")
    if len(new) != len(old):
        raise Skip("pixel data size changed")
    disc.write(p, new)


# ---------------- PSP ----------------

def swizzle(raw, width_bytes, height):
    out = bytearray(len(raw))
    rows = -(-height // 8)
    dst = 0
    for by in range(rows):
        for bx in range(width_bytes // 16):
            for r in range(8):
                y = by * 8 + r
                if y < height:
                    s = y * width_bytes + bx * 16
                    out[dst:dst + 16] = raw[s:s + 16]
                dst += 16
    return bytes(out)


def gim_blocks(data):
    """(image block body offset, palette block body offset) pairs, in rip.gim_images order."""
    pairs, pos, image, palette = [], 16, None, None
    while pos + 16 <= len(data):
        bid, _u, size, _nxt, doff = struct.unpack_from("<HHIII", data, pos)
        if size < 16:
            break
        if bid == 0x04:
            image = pos + doff
        elif bid == 0x05:
            palette = pos + doff
        step = doff if bid in (0x02, 0x03) else size
        if step < 16:
            break
        pos += step
        if image is not None:
            fmt = struct.unpack_from("<H", data, image + 4)[0]
            if fmt < 4 or palette is not None:
                pairs.append((image, palette))
                image = palette = None
    return pairs


def gim_palette(data, off):
    pfmt, _o, pw = struct.unpack_from("<HHH", data, off + 4)
    start, end = struct.unpack_from("<II", data, off + 0x1C)
    raw = data[off + start:off + end]
    n = min(pw, 256)
    if pfmt == 3:
        return rip.np_bytes(raw, n * 4).reshape(n, 4)
    return rip.gim_colors(pfmt, np.frombuffer(raw[:n * 2].ljust(n * 2, b"\0"), "<u2"))


def encode_gim_colors(fmt, img):
    r, g, b, a = (img[..., i].astype(np.uint32) for i in range(4))
    if fmt == 0:
        v = (r * 31 + 127) // 255 | ((g * 63 + 127) // 255) << 5 | ((b * 31 + 127) // 255) << 11
    elif fmt == 1:
        v = (r * 31 + 127) // 255 | ((g * 31 + 127) // 255) << 5 | ((b * 31 + 127) // 255) << 10 | (a >= 128) << 15
    elif fmt == 2:
        v = (r + 8) // 17 | ((g + 8) // 17) << 4 | ((b + 8) // 17) << 8 | ((a + 8) // 17) << 12
    else:
        return img.astype(np.uint8).tobytes()
    return v.astype("<u2").tobytes()


def paint_gim(f, info, img):
    f.seek(info["at"])
    data = f.read(16 * 1024 * 1024)
    pairs = gim_blocks(data)
    if info["n"] >= len(pairs):
        raise Skip("image not found")
    io_, po = pairs[info["n"]]
    _hl, _u, fmt, order, w, h, _bpp, align, _ha = struct.unpack_from("<HHHHHHHHH", data, io_)
    pstart, pend = struct.unpack_from("<II", data, io_ + 0x1C)
    if img.shape[:2] != (h, w):
        raise Skip("size changed")
    bits = {0: 16, 1: 16, 2: 16, 3: 32, 4: 4, 5: 8}[fmt]
    align = max(align, 1)
    wb = -(-(w * bits // 8) // align) * align if bits >= 8 else -(-((w + 1) // 2) // align) * align
    old = data[io_ + pstart:io_ + pend]
    rows = bytearray(rip.unswizzle(old, wb, h) if order == 1 and wb % 16 == 0 else old)
    old_rgba = np.array(rip.gim_images(data)[info["n"]], np.uint8)
    grid = np.frombuffer(bytes(rows[:wb * h]).ljust(wb * h, b"\0"), np.uint8).reshape(h, wb)
    if fmt == 3:
        was = grid[:, :w * 4].reshape(h, w, 4)
        line = np.where((img != old_rgba).any(-1)[..., None], img, was).astype(np.uint8)
    elif fmt < 3:
        was = grid[:, :w * 2].copy().view("<u2")
        new = np.frombuffer(encode_gim_colors(fmt, img), "<u2").reshape(h, w)
        line = only_changed(img, old_rgba, new, was).astype("<u2")
    else:
        idx = nearest(img, gim_palette(data, po), skip0=False)
        if fmt == 4:
            was = np.stack([grid[:, :(w + 1) // 2] & 15, grid[:, :(w + 1) // 2] >> 4], -1).reshape(h, -1)[:, :w]
            merged = only_changed(img, old_rgba, idx, was).astype(np.uint8)
            if w % 2:
                merged = np.concatenate([merged, np.zeros((h, 1), np.uint8)], 1)
            line = (merged[:, 0::2] & 15 | (merged[:, 1::2] & 15) << 4).astype(np.uint8)
        else:
            line = only_changed(img, old_rgba, idx, grid[:, :w]).astype(np.uint8)
    line = line.reshape(h, -1).view(np.uint8)
    lb = line.shape[1]
    for y in range(h):
        rows[y * wb:y * wb + lb] = line[y].tobytes()
    new = swizzle(bytes(rows), wb, h) if order == 1 and wb % 16 == 0 else bytes(rows)
    f.seek(info["at"] + io_ + pstart)
    f.write(new[:len(old)])


def paint_tim2(f, info, img):
    f.seek(info["at"])
    data = f.read(16 * 1024 * 1024)
    pos = 16 if data[5] == 0 else 128
    for _ in range(info["n"]):
        pos += struct.unpack_from("<I", data, pos)[0]
    _total, clut_size, img_size, hsize, clut_n = struct.unpack_from("<IIIHH", data, pos)
    clut_type, img_type = data[pos + 18], data[pos + 19]
    w, h = struct.unpack_from("<HH", data, pos + 20)
    if img.shape[:2] != (h, w):
        raise Skip("size changed")
    pix = data[pos + hsize:pos + hsize + img_size]
    n = w * h
    old_rgba = np.array(rip.tim2_images(data)[info["n"]], np.uint8)
    if img_type == 3:
        a = img.copy()
        a[..., 3] = (a[..., 3].astype(np.uint16) + 1) // 2
        was = rip.np_bytes(pix, n * 4).reshape(h, w, 4)
        new = np.where((img != old_rgba).any(-1)[..., None], a, was).astype(np.uint8).tobytes()
    elif img_type == 2:
        was = rip.np_bytes(pix, n * 3).reshape(h, w, 3)
        new = np.where((img != old_rgba).any(-1)[..., None], img[..., :3], was).astype(np.uint8).tobytes()
    elif img_type == 1:
        was = np.frombuffer(pix[:n * 2].ljust(n * 2, b"\0"), "<u2").reshape(h, w)
        enc = np.frombuffer(encode_gim_colors(1, img), "<u2").reshape(h, w)
        new = only_changed(img, old_rgba, enc, was).astype("<u2").tobytes()
    elif img_type in (4, 5):
        ckind, ncol = clut_type & 0x1F, min(clut_n, 256)
        craw = data[pos + hsize + img_size:pos + hsize + img_size + clut_size]
        if ckind == 3:
            pal = rip.np_bytes(craw, ncol * 4).reshape(ncol, 4).copy()
            pal[:, 3] = np.minimum(pal[:, 3].astype(np.uint16) * 2, 255).astype(np.uint8)
        elif ckind == 2:
            pal = np.concatenate([rip.np_bytes(craw, ncol * 3).reshape(ncol, 3), np.full((ncol, 1), 255, np.uint8)], 1)
        else:
            pal = rip.np_bgr555(np.frombuffer(craw[:ncol * 2].ljust(ncol * 2, b"\0"), "<u2"), alpha_bit=True)
        order = list(range(len(pal)))
        if img_type == 5 and ncol == 256 and not clut_type & 0x80:
            order = [(i & ~0x18) | ((i & 0x08) << 1) | ((i & 0x10) >> 1) for i in range(256)]
        idx = nearest(img, pal[order], skip0=False)  # pal[order][i] is the colour index i draws as
        if img_type == 4:
            was = unpack4(pix, n).reshape(h, w)
            new = pack4(only_changed(img, old_rgba, idx, was)).tobytes()
        else:
            was = rip.np_bytes(pix, n).reshape(h, w)
            new = only_changed(img, old_rgba, idx, was).astype(np.uint8).tobytes()
    else:
        raise Skip("unknown TIM2 type")
    if len(new) > img_size:
        raise Skip("pixel data size changed")
    f.seek(info["at"] + pos + hsize)
    f.write(new)


def paint_png(f, info, img):
    buf = io.BytesIO()
    im = Image.fromarray(img, "RGBA")
    if img[..., 3].min() == 255:  # an opaque png (MHFU's ICON0 is plain rgb) grows a third if it gains alpha
        im = im.convert("RGB")
    im.save(buf, "PNG", optimize=True)
    new = buf.getvalue()
    if len(new) > info["len"]:
        raise Skip(f"the new png is {len(new) - info['len']} bytes too big for its slot")
    f.seek(info["at"])
    f.write(new + b"\0" * (info["len"] - len(new)))


# ---------------- main ----------------

def main():
    game, art_dir, dest = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    meta = json.loads((art_dir / "art.json").read_text(encoding="utf-8"))
    edits = []
    for rel, info in meta["art"].items():
        img = changed(art_dir, rel, info)
        if img is not None:
            edits.append((rel, info, img))
    if not edits:
        print(f"FAIL none of the pngs in {art_dir.name} were edited")
        sys.exit(1)
    done, skipped, notes = 0, [], []
    ext = game.suffix.lower()
    if ext == ".nds":
        fs = DsFiles(game)
        painters = {"ds_sheet": paint_ds_sheet, "ds_cell": paint_ds_cell, "ds_screen": paint_ds_screen,
                    "ds_tex": paint_ds_tex}
        for rel, info, img in edits:
            try:
                note = painters[info["t"]](fs, info, img)
                done += 1
                if note:
                    notes.append(f"{rel} ({note})")
            except (Skip, KeyError, IndexError, ValueError, struct.error) as e:
                skipped.append(f"{rel} ({e})")
        if done:
            dest.write_bytes(fs.commit())
    else:
        with open(dest, "r+b") as f:
            disc = Ps1Disc(f) if ext == ".bin" else None
            painters = {"tim": lambda i, m: paint_tim(disc, i, m), "gim": lambda i, m: paint_gim(f, i, m),
                        "tim2": lambda i, m: paint_tim2(f, i, m), "png": lambda i, m: paint_png(f, i, m)}
            for rel, info, img in edits:
                try:
                    painters[info["t"]](info, img)
                    done += 1
                except (Skip, KeyError, IndexError, ValueError, struct.error) as e:
                    skipped.append(f"{rel} ({e})")
            if disc:
                disc.finish()
    if not done:
        print("FAIL no edit could go back in: " + "; ".join(skipped[:3]))
        sys.exit(1)
    msg = f"{done} image{'s' if done != 1 else ''} painted in"
    if skipped:
        msg += f", {len(skipped)} skipped: " + "; ".join(skipped[:3])
    if notes:
        msg += ", partly: " + "; ".join(notes[:3])
    print(msg)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
