"""capture the art a game has loaded right now, from an emulator save state.

usage: grab.py <console> <state file> <out dir>
works for any game regardless of how it stores art on disc, because it reads the
console's video memory as the game left it. prints one summary line.
"""
import struct
import sys
from pathlib import Path

import numpy as np
import rip

# ---------------- DS (melonDS savestate) ----------------

BANK_SIZES = [0x20000, 0x20000, 0x20000, 0x20000, 0x10000, 0x4000, 0x4000, 0x8000, 0x4000]
PAL_OFF = 0x23C  # palette offset inside the GPUG payload for melonDS 1.x (see GPU::DoSavestate)


def melon_sections(data):
    base = data.find(b"MELN")
    if base < 0:
        raise ValueError("not a melonDS save state")
    off, secs = base + 16, {}
    while off + 16 <= len(data):
        magic = data[off:off + 4]
        length = struct.unpack_from("<I", data, off + 4)[0]
        if length < 16 or off + length > len(data):
            break
        secs[magic] = data[off + 16:off + length]
        off += length
    return secs


def ds_banks(gpug):
    pal = gpug[PAL_OFF:PAL_OFF + 0x800]
    oam = gpug[PAL_OFF + 0x800:PAL_OFF + 0x1000]
    banks, p = [], PAL_OFF + 0x1000
    for size in BANK_SIZES:
        banks.append(gpug[p:p + size])
        p += size
    cnt = gpug[p:p + 9]
    if len(cnt) < 9 or any(c & 0x60 for c in cnt):
        raise ValueError("unexpected melonDS GPU layout")
    return pal, oam, banks, cnt


def fg_offset(ofs):
    return (ofs & 1) * 0x4000 + (ofs >> 1) * 0x10000


def ds_spaces(banks, cnt):
    """build the address spaces each engine sees, from the VRAMCNT bank mapping."""
    sp = {k: bytearray(n) for k, n in (("abg", 0x80000), ("aobj", 0x40000), ("bbg", 0x20000),
                                       ("bobj", 0x20000), ("abgext", 0x8000), ("aobjext", 0x2000),
                                       ("bbgext", 0x8000), ("bobjext", 0x2000))}

    def put(space, at, data):
        buf = sp[space]
        if at < len(buf):
            n = min(len(data), len(buf) - at)
            buf[at:at + n] = data[:n]
    for i, c in enumerate(cnt):
        if not c & 0x80:
            continue
        mst, ofs, data = c & 7, (c >> 3) & 3, banks[i]
        if i <= 3:  # A B C D
            mst &= 3 if i <= 1 else 7
            if mst == 1:
                put("abg", ofs * 0x20000, data)
            elif mst == 2 and i <= 1:
                put("aobj", (ofs & 1) * 0x20000, data)
            elif mst == 4 and i == 2:
                put("bbg", 0, data)
            elif mst == 4 and i == 3:
                put("bobj", 0, data)
        elif i == 4:  # E
            if mst == 1:
                put("abg", 0, data)
            elif mst == 2:
                put("aobj", 0, data)
            elif mst == 4:
                put("abgext", 0, data)
        elif i in (5, 6):  # F G
            if mst == 1:
                put("abg", fg_offset(ofs), data)
            elif mst == 2:
                put("aobj", fg_offset(ofs), data)
            elif mst == 4:
                put("abgext", (ofs & 1) * 0x4000, data)
            elif mst == 5:
                put("aobjext", 0, data)
        elif i == 7:  # H
            if mst == 1:
                put("bbg", 0, data)
            elif mst == 2:
                put("bbgext", 0, data)
        elif i == 8:  # I
            if mst == 1:
                put("bbg", 0x8000, data)
            elif mst == 2:
                put("bobj", 0, data)
            elif mst == 3:
                put("bobjext", 0, data)
    return {k: bytes(v) for k, v in sp.items()}


def pal_rgba(raw, count, clear0=True):
    v = np.frombuffer(raw[:count * 2].ljust(count * 2, b"\0"), "<u2")
    out = rip.np_bgr555(v)
    if clear0:
        out = out.copy()
        out[0, 3] = 0
    return out


def tiles4(data, first_byte, count):
    raw = data[first_byte:first_byte + count * 32].ljust(count * 32, b"\0")
    return rip.np_nibbles(raw, count * 64).reshape(count, 8, 8)


def tiles8(data, first_byte, count):
    raw = data[first_byte:first_byte + count * 64].ljust(count * 64, b"\0")
    return np.frombuffer(raw, np.uint8).reshape(count, 8, 8)


OBJ_DIMS = rip.OAM_SIZES


def ds_sprites(oam, obj, objpal, extpal, dispcnt, out, label):
    mapping_1d = bool(dispcnt & 0x10)
    boundary = 32 << ((dispcnt >> 20) & 3)
    bmp_1d = bool(dispcnt & 0x40)
    bmp_boundary = 128 << ((dispcnt >> 22) & 1)
    ext_on = bool(dispcnt & 0x80000000)
    n = 0
    for k in range(128):
        a0, a1, a2 = struct.unpack_from("<HHH", oam, k * 8)
        affine = bool(a0 & 0x100)
        if not affine and a0 & 0x200:
            continue  # hidden
        mode = (a0 >> 10) & 3
        shape, size = a0 >> 14, a1 >> 14
        if shape == 3:
            continue
        w, h = OBJ_DIMS[(shape, size)]
        tile = a2 & 0x3FF
        hflip = not affine and bool(a1 & 0x1000)
        vflip = not affine and bool(a1 & 0x2000)
        tw, th = w // 8, h // 8
        if mode == 3:  # bitmap sprite, 16bpp direct colour
            if bmp_1d:
                start = tile * bmp_boundary
                raw = obj[start:start + w * h * 2]
                img_px = rip.np_bgr555(np.frombuffer(raw.ljust(w * h * 2, b"\0"), "<u2"), alpha_bit=True)
            else:
                # 2d bitmap obj vram is a 128- or 256-pixel-wide sheet of 16-bit pixels
                sheet_w = 256 if dispcnt & 0x20 else 128
                x0 = (tile & (sheet_w // 8 - 1)) * 8
                y0 = (tile // (sheet_w // 8)) * 8
                rows = []
                for y in range(h):
                    start = ((y0 + y) * sheet_w + x0) * 2
                    rows.append(obj[start:start + w * 2].ljust(w * 2, b"\0"))
                img_px = rip.np_bgr555(np.frombuffer(b"".join(rows), "<u2"), alpha_bit=True)
            img = rip.np_image(img_px, w, h)
        else:
            color256 = bool(a0 & 0x2000)
            idx = np.zeros((h, w), np.uint8)
            for ty in range(th):
                for tx in range(tw):
                    if mapping_1d:
                        unit = tile * boundary
                        nth = ty * tw + tx
                        byte = unit + nth * (64 if color256 else 32)
                    else:
                        base = tile + ty * 32 + (tx * 2 if color256 else tx)
                        byte = base * 32
                    t = tiles8(obj, byte, 1)[0] if color256 else tiles4(obj, byte, 1)[0]
                    idx[ty * 8:ty * 8 + 8, tx * 8:tx * 8 + 8] = t
            if color256:
                pal = pal_rgba(extpal[(a2 >> 12) * 512:(a2 >> 12) * 512 + 512], 256) if ext_on else pal_rgba(objpal, 256)
            else:
                pal = pal_rgba(objpal[(a2 >> 12) * 32:(a2 >> 12) * 32 + 32], 16)
            rgba = rip.np_lookup(pal, idx.reshape(-1))
            img = rip.np_image(rgba, w, h)
        if hflip:
            img = img.transpose(rip.Image.Transpose.FLIP_LEFT_RIGHT)
        if vflip:
            img = img.transpose(rip.Image.Transpose.FLIP_TOP_BOTTOM)
        before = out.counts.get(f"{label} sprites", 0)
        x, y = a1 & 0x1FF, a0 & 0xFF
        if affine:
            # the art itself goes out as stored; this is the rotated/scaled copy the screen shows
            g = (a1 >> 9) & 31
            pa, pb, pc, pd = (struct.unpack_from("<h", oam, g * 32 + 6 + i * 8)[0] for i in range(4))
            dbl = 2 if a0 & 0x200 else 1
            bw, bh = w * dbl, h * dbl
            src = np.array(img, np.uint8)
            yy, xx = np.mgrid[0:bh, 0:bw]
            dx, dy = xx - bw // 2, yy - bh // 2
            u = (pa * dx + pb * dy >> 8) + w // 2
            v = (pc * dx + pd * dy >> 8) + h // 2
            inside = (u >= 0) & (u < w) & (v >= 0) & (v < h)
            shown = np.zeros((bh, bw, 4), np.uint8)
            shown[inside] = src[v[inside], u[inside]]
            out.save(f"{label} sprites", f"sprite_{k:03d}_as_shown", rip.Image.fromarray(shown, "RGBA"))
        out.manifest.append({"screen": label, "sprite": f"sprite_{k:03d}", "x": x - 512 if x > 255 else x,
                             "y": y - 256 if y > 191 else y, "w": img.width, "h": img.height,
                             "affine": affine, "priority": (a2 >> 10) & 3})
        out.save(f"{label} sprites", f"sprite_{k:03d}", img)
        n += out.counts.get(f"{label} sprites", 0) - before
    return n


TEXT_DIMS = {0: (256, 256), 1: (512, 256), 2: (256, 512), 3: (512, 512)}


def bg_kind(mode, bg, bgcnt, dispcnt, engine_a):
    if bg == 0 and engine_a and dispcnt & 8:
        return "3d"
    table = {0: "tttt", 1: "ttta", 2: "ttaa", 3: "ttte", 4: "ttae", 5: "ttee", 6: "3-b-"}
    k = table.get(mode, "tttt")[bg]
    if k == "e":
        if not bgcnt & 0x80:
            return "extaffine"
        return "bmp16" if bgcnt & 4 else "bmp8"
    return {"t": "text", "a": "affine", "b": "large", "-": "off", "3": "text"}[k]


def ds_layer(kind, bg, bgcnt, dispcnt, vram, bgpal, extpal, engine_a):
    char_base = ((bgcnt >> 2) & 0xF) * 0x4000
    screen_base = ((bgcnt >> 8) & 0x1F) * 0x800
    if engine_a:
        char_base += ((dispcnt >> 24) & 7) * 0x10000
        screen_base += ((dispcnt >> 27) & 7) * 0x10000
    size = bgcnt >> 14
    ext_on = bool(dispcnt & 0x40000000)
    slot = bg if not (bg < 2 and bgcnt & 0x2000) else bg + 2
    if kind == "text":
        w, h = TEXT_DIMS[size]
        color256 = bool(bgcnt & 0x80)
        idx_img = np.zeros((h, w), np.uint8)
        pal_img = np.zeros((h, w), np.uint8)
        for ty in range(h // 8):
            for tx in range(w // 8):
                block = (ty // 32) * (w // 256) + (tx // 32)
                at = screen_base + block * 0x800 + ((ty % 32) * 32 + (tx % 32)) * 2
                e = struct.unpack_from("<H", vram, at)[0] if at + 2 <= len(vram) else 0
                t = tiles8(vram, char_base + (e & 0x3FF) * 64, 1)[0] if color256 else tiles4(vram, char_base + (e & 0x3FF) * 32, 1)[0]
                if e & 0x400:
                    t = t[:, ::-1]
                if e & 0x800:
                    t = t[::-1, :]
                idx_img[ty * 8:ty * 8 + 8, tx * 8:tx * 8 + 8] = t
                pal_img[ty * 8:ty * 8 + 8, tx * 8:tx * 8 + 8] = e >> 12
        flat_i, flat_p = idx_img.reshape(-1), pal_img.reshape(-1)
        if color256:
            if ext_on:
                rgba = np.zeros((flat_i.size, 4), np.uint8)
                for pnum in np.unique(flat_p):
                    sel = flat_p == pnum
                    pal = pal_rgba(extpal[slot * 0x2000 + pnum * 512:slot * 0x2000 + pnum * 512 + 512], 256)
                    rgba[sel] = rip.np_lookup(pal, flat_i[sel])
            else:
                rgba = rip.np_lookup(pal_rgba(bgpal, 256), flat_i)
        else:
            full = pal_rgba(bgpal, 256, clear0=False).copy()
            rgba = full[(flat_p.astype(np.uint16) * 16 + flat_i) % 256].copy()
            rgba[flat_i == 0, 3] = 0
        return rip.np_image(rgba, w, h)
    if kind in ("affine", "extaffine"):
        side = 128 << size
        n = side // 8
        idx_img = np.zeros((side, side), np.uint8)
        pals = np.zeros((side, side), np.uint8)
        for ty in range(n):
            for tx in range(n):
                if kind == "affine":
                    e = vram[screen_base + ty * n + tx] if screen_base + ty * n + tx < len(vram) else 0
                    t = tiles8(vram, char_base + e * 64, 1)[0]
                else:
                    at = screen_base + (ty * n + tx) * 2
                    e = struct.unpack_from("<H", vram, at)[0] if at + 2 <= len(vram) else 0
                    t = tiles8(vram, char_base + (e & 0x3FF) * 64, 1)[0]
                    if e & 0x400:
                        t = t[:, ::-1]
                    if e & 0x800:
                        t = t[::-1, :]
                    pals[ty * 8:ty * 8 + 8, tx * 8:tx * 8 + 8] = e >> 12
                idx_img[ty * 8:ty * 8 + 8, tx * 8:tx * 8 + 8] = t
        flat_i, flat_p = idx_img.reshape(-1), pals.reshape(-1)
        if kind == "extaffine" and ext_on:
            rgba = np.zeros((flat_i.size, 4), np.uint8)
            for pnum in np.unique(flat_p):
                sel = flat_p == pnum
                pal = pal_rgba(extpal[slot * 0x2000 + pnum * 512:slot * 0x2000 + pnum * 512 + 512], 256)
                rgba[sel] = rip.np_lookup(pal, flat_i[sel])
        else:
            rgba = rip.np_lookup(pal_rgba(bgpal, 256), flat_i)
        return rip.np_image(rgba, side, side)
    if kind in ("bmp8", "bmp16", "large"):
        dims = {0: (128, 128), 1: (256, 256), 2: (512, 256), 3: (512, 512)}
        w, h = dims[size] if kind != "large" else ((512, 1024) if size == 0 else (1024, 512))
        base = ((bgcnt >> 8) & 0x1F) * 0x4000
        if kind == "bmp16":
            raw = vram[base:base + w * h * 2].ljust(w * h * 2, b"\0")
            return rip.np_image(rip.np_bgr555(np.frombuffer(raw, "<u2"), alpha_bit=True), w, h)
        raw = vram[base if kind == "bmp8" else 0:][:w * h].ljust(w * h, b"\0")
        return rip.np_image(rip.np_lookup(pal_rgba(bgpal, 256), np.frombuffer(raw, np.uint8)), w, h)
    return None


POLY_STRIDE = 188  # melonDS Polygon record size in GP3D (see GPU3D::DoSavestate)


class _Color:
    __slots__ = ("b", "g", "r")

    def __init__(self, v):
        self.r, self.g, self.b = v & 31, (v >> 5) & 31, (v >> 10) & 31


class _Tex:
    def __init__(self, fmt, w, h, d1, d2, t0):
        self.format, self.width, self.height = fmt, w, h
        self.data1, self.data2, self.isColor0Transparent = d1, d2, t0


def tex_spaces(banks, cnt):
    tex, texpal = bytearray(0x80000), bytearray(0x18000)
    for i, c in enumerate(cnt):
        if not c & 0x80 or (c & 7) != 3:
            continue
        ofs = (c >> 3) & 3
        if i <= 3:
            tex[ofs * 0x20000:ofs * 0x20000 + 0x20000] = banks[i]
        elif i == 4:
            texpal[0:0x10000] = banks[i]
        elif i in (5, 6):
            at = (ofs & 1) * 0x4000 + (ofs >> 1) * 0x10000
            texpal[at:at + 0x4000] = banks[i]
    return bytes(tex), bytes(texpal)


def used_textures(gp3d):
    """unique (TexParam, TexPalette) pairs on the polygons drawn last frame."""
    anchor = gp3d.find(b"\xff" * 40)
    if anchor < 0:
        return []
    seen = {}
    for off in range(anchor % POLY_STRIDE, len(gp3d) - POLY_STRIDE, POLY_STRIDE):
        idx = struct.unpack_from("<10I", gp3d, off)
        n = struct.unpack_from("<I", gp3d, off + 40)[0]
        if not 3 <= n <= 10 or 0xFFFFFFFF in idx[:n] or any(i != 0xFFFFFFFF for i in idx[n:]):
            continue
        tp, tpal = struct.unpack_from("<II", gp3d, off + 132)
        if (tp >> 26) & 7:
            seen[(tp, tpal)] = seen.get((tp, tpal), 0) + 1
    return sorted(seen, key=lambda k: -seen[k])


BITS = {1: 8, 2: 2, 3: 4, 4: 8, 5: 2, 6: 8, 7: 16}
PAL_COUNT = {1: 32, 2: 4, 3: 16, 4: 256, 5: 0x4000, 6: 8, 7: 0}


def grab_3d_textures(gp3d, banks, cnt, out):
    tex, texpal = tex_spaces(banks, cnt)
    for tp, tpal in used_textures(gp3d):
        fmt = (tp >> 26) & 7
        w, h = 8 << ((tp >> 20) & 7), 8 << ((tp >> 23) & 7)
        start = (tp & 0xFFFF) * 8
        d1 = tex[start:start + w * h * BITS[fmt] // 8]
        d2 = b""
        if fmt == 5:
            slot2 = 0x20000 + (0x10000 if start >= 0x40000 else 0) + (start & 0x1FFFF) // 2
            d2 = tex[slot2:slot2 + (w * h // 16) * 2]
        pbase = (tpal & 0x1FFF) * (8 if fmt == 2 else 16)
        raw = texpal[pbase:pbase + PAL_COUNT[fmt] * 2] if fmt != 7 else b""
        colors = [_Color(v) for v in struct.unpack_from(f"<{len(raw) // 2}H", raw, 0)] if raw else None
        img = rip.nds_texture(_Tex(fmt, w, h, d1, d2, bool(tp & 0x20000000)), colors)
        if img is not None:
            out.save("3d textures", f"tex_{tp:08x}_{tpal:04x}", img)


def grab_ds(state, out):
    secs = melon_sections(state)
    pal, oam, banks, cnt = ds_banks(secs[b"GPUG"])
    sp = ds_spaces(banks, cnt)
    if b"GP3D" in secs:
        grab_3d_textures(secs[b"GP3D"], banks, cnt, out)
    for engine, sec, label in (("a", b"GP2A", "top"), ("b", b"GP2B", "bottom")):
        g = secs.get(sec)
        if not g:
            continue
        dispcnt = struct.unpack_from("<I", g, 0)[0]
        bgcnts = struct.unpack_from("<4H", g, 19)
        engine_a = engine == "a"
        objpal = pal[0x200:0x400] if engine_a else pal[0x600:0x800]
        bgpal = pal[0x000:0x200] if engine_a else pal[0x400:0x600]
        ds_sprites(oam[0:0x400] if engine_a else oam[0x400:0x800], sp[engine + "obj"], objpal,
                   sp[engine + "objext"], dispcnt, out, label)
        mode = dispcnt & 7
        for bg in range(4):
            if not dispcnt & (0x100 << bg):
                continue
            kind = bg_kind(mode, bg, bgcnts[bg], dispcnt, engine_a)
            if kind in ("3d", "off"):
                continue
            try:
                img = ds_layer(kind, bg, bgcnts[bg], dispcnt, sp[engine + "bg"], bgpal, sp[engine + "bgext"], engine_a)
            except (struct.error, ValueError, IndexError):
                img = None
            if img is not None:
                out.save(f"{label} layers", f"bg{bg}", img)
    # games often decompress standard nitro files into main ram: decode those too
    ram = secs.get(b"NDSG", b"")
    scan_ram_nitro(ram, out)


def scan_ram_nitro(ram, out):
    found = {}
    for magic in (b"RGCN", b"RLCN", b"RECN", b"RCSN", b"BTX0", b"BMD0"):
        i = 0
        while True:
            i = ram.find(magic + b"\xff\xfe", i)
            if i < 0:
                break
            size = struct.unpack_from("<I", ram, i + 8)[0] if i + 12 <= len(ram) else 0
            if 16 < size < 4 * 1024 * 1024:
                found.setdefault(magic, []).append((i, ram[i:i + size]))
            i += 4
    if b"BTX0" in found or b"BMD0" in found:
        for _off, blob in found.get(b"BTX0", []) + found.get(b"BMD0", []):
            rip.rip_nds_textures("ram", blob, out)
    pals = [rip.parse_nclr(b) for _o, b in found.get(b"RLCN", [])]
    pals = [p for p in pals if p]
    for n, (_off, blob) in enumerate(found.get(b"RGCN", [])):
        cg = rip.parse_ncgr(blob)
        if not cg or not cg["data"]:
            continue
        sheet = rip.render_sheet(cg, pals[0] if pals else None)
        if sheet:
            out.save("ram tile sheets", f"ram_{n:03d}", sheet)


# ---------------- PS1 (pcsx_rearmed "STv4" savestate) ----------------

RAM_SIZE = 0x200000
VRAM_BYTES = 1024 * 512 * 2
GPU_STATUS_BACK = 1028  # gpu freeze header: version, status, 256 control words, then vram


def ps1_regions(state):
    st = state.find(b"STv4")
    if st < 0:
        raise ValueError("not a PCSX save state")
    ram_at = st + 32 + 4 + 128 * 96 * 3 + 1  # header, version, thumbnail, hle flag
    ram = state[ram_at:ram_at + RAM_SIZE]
    # video memory is followed by a u32 size and the sound block's "PBOSS" signature; anchor on that,
    # because the cpu register block before the gpu header changes size between builds
    spu = state.find(b"PBOSS", ram_at + RAM_SIZE)
    if spu >= 0:
        vram_at = spu - 4 - VRAM_BYTES
        status = struct.unpack_from("<I", state, vram_at - GPU_STATUS_BACK)[0]
        control = struct.unpack_from("<256I", state, vram_at - GPU_STATUS_BACK + 4)
        return ram, state[vram_at:vram_at + VRAM_BYTES], status, control
    raise ValueError("couldn't find PS1 video memory in the save state")


TEX_PRIMS = {  # command -> (packet words, kind)
    0x24: (7, "poly"), 0x25: (7, "poly"), 0x26: (7, "poly"), 0x27: (7, "poly"),
    0x2C: (9, "poly"), 0x2D: (9, "poly"), 0x2E: (9, "poly"), 0x2F: (9, "poly"),
    0x34: (9, "poly"), 0x35: (9, "poly"), 0x36: (9, "poly"), 0x37: (9, "poly"),
    0x3C: (12, "poly"), 0x3D: (12, "poly"), 0x3E: (12, "poly"), 0x3F: (12, "poly"),
    0x64: (4, "sprite"), 0x65: (4, "sprite"), 0x66: (4, "sprite"), 0x67: (4, "sprite"),
    0x74: (3, "sprite8"), 0x75: (3, "sprite8"), 0x76: (3, "sprite8"), 0x77: (3, "sprite8"),
    0x7C: (3, "sprite16"), 0x7D: (3, "sprite16"), 0x7E: (3, "sprite16"), 0x7F: (3, "sprite16"),
}


def ps1_packets(ram):
    """textured gpu packets sitting in ordering-table chains in main ram.

    a chain entry is a tag word (packet length << 24 | next address) followed by the packet.
    drawing-mode packets (0xE1) set the texture page for sprites that follow them.
    """
    u = np.frombuffer(ram, "<u4")
    nodes = {}
    for i in range(len(u) - 13):
        tag = int(u[i])
        n, nxt = tag >> 24, tag & 0xFFFFFF
        if n > 12 or not (nxt == 0xFFFFFF or (nxt < RAM_SIZE and nxt % 4 == 0)):
            continue
        nodes[i * 4] = (n, nxt)
    # keep only links that land on another plausible tag, then walk each chain head in draw order
    linked = {a: v for a, v in nodes.items() if v[1] == 0xFFFFFF or v[1] in nodes}
    targets = {v[1] for v in linked.values()}
    out = []
    for head in (a for a in linked if a not in targets):
        tpage, a, steps, chain = None, head, 0, []
        while a in linked and steps < 20000:
            n, nxt = linked[a]
            words = [int(w) for w in u[a // 4 + 1:a // 4 + 1 + n]]
            j = 0
            while j < n:
                w = words[j]
                if w >> 24 == 0xE1:
                    tpage = w & 0x1FF
                    j += 1
                    continue
                spec = TEX_PRIMS.get(w >> 24)
                if spec and j + spec[0] <= n:
                    chain.append((spec[1], words[j:j + spec[0]], tpage))
                    j += spec[0]
                    continue
                break
            if nxt == 0xFFFFFF:
                break
            a, steps = nxt, steps + 1
        if steps >= 2 and chain:  # a real ordering table is a chain, not a lone word that looks like a tag
            out.extend(chain)
    return out


def ps1_decode_page(vram16, tpage, clut, u0, v0, w, h):
    px, py = (tpage & 0xF) * 64, ((tpage >> 4) & 1) * 256
    depth = (tpage >> 7) & 3
    cx, cy = (clut & 0x3F) * 16, (clut >> 6) & 0x1FF

    def c16(vals, clear0=True):
        rgba = rip.np_bgr555(vals)
        if clear0:
            rgba = rgba.copy()
            rgba[vals == 0, 3] = 0
        return rgba
    if depth == 0:
        row = vram16[py + v0:py + v0 + h, px + u0 // 4:px + (u0 + w + 3) // 4]
        nib = np.stack([row & 15, (row >> 4) & 15, (row >> 8) & 15, (row >> 12) & 15], -1).reshape(h, -1)
        idx = nib[:, u0 % 4:u0 % 4 + w]
        pal = vram16[cy, cx:cx + 16]
        return c16(pal[idx])
    if depth == 1:
        row = vram16[py + v0:py + v0 + h, px + u0 // 2:px + (u0 + w + 1) // 2]
        b = np.stack([row & 0xFF, row >> 8], -1).reshape(h, -1)
        idx = b[:, u0 % 2:u0 % 2 + w]
        pal = vram16[cy, cx:cx + 256]
        if pal.size < 256:
            pal = np.concatenate([pal, np.zeros(256 - pal.size, np.uint16)])
        return c16(pal[idx])
    return c16(vram16[py + v0:py + v0 + h, px + u0:px + u0 + w])


PS1_WIDTHS = (256, 320, 512, 640)


def ps1_screen(vram, status, control):
    """the picture on the tv: the display area, read as 15-bit or 24-bit colour as the gpu shows it.

    GPUSTAT bits 16-19 give the width and height, bit 21 the colour depth; GP1(05), kept in the
    control words, is where the display area starts in video memory.
    """
    w = 368 if status >> 16 & 1 else PS1_WIDTHS[status >> 17 & 3]
    h = 480 if status >> 19 & 1 and status >> 22 & 1 else 240
    start = control[5]
    x, y = start & 0x3FE, (start >> 10) & 0x1FF
    rows = np.frombuffer(vram, np.uint8).reshape(512, 2048)
    ys = (np.arange(h) + y) % 512
    if status >> 21 & 1:
        px = rows[ys][:, x * 2:x * 2 + w * 3]
        w = px.shape[1] // 3
        rgb = px[:, :w * 3].reshape(h, w, 3)
    else:
        v = rows[ys].view("<u2")[:, x:x + w]
        rgb = rip.np_bgr555(v.reshape(-1))[:, :3].reshape(h, -1, 3)
        w = rgb.shape[1]
    rgba = np.concatenate([rgb, np.full((h, w, 1), 255, np.uint8)], 2)
    return rip.np_image(rgba.reshape(-1, 4), w, h)


def grab_ps1(state, out):
    ram, vram, status, control = ps1_regions(state)
    vram16 = np.frombuffer(vram, "<u2").reshape(512, 1024)
    out.save("screen", "screen", ps1_screen(vram, status, control))
    out.save("video memory", "vram", rip.np_image(
        np.concatenate([rip.np_bgr555(vram16.reshape(-1))[:, :3], np.full((512 * 1024, 1), 255, np.uint8)], 1), 1024, 512))
    # 1. textures the game drew last frame, decoded with the exact page and palette it used
    regions = {}
    status_tpage = status & 0x1FF
    for kind, w_, tpage in ps1_packets(ram):
        if kind == "poly":
            n = len(w_)
            step = 3 if n in (9, 12) and w_[0] >> 24 >= 0x34 else 2
            uvs = [w_[2 + k * step] for k in range((n - 2) // step + 1)]
            clut = uvs[0] >> 16
            page = uvs[1] >> 16 & 0x1FF if len(uvs) > 1 else status_tpage
            us = [uv & 0xFF for uv in uvs]
            vs = [(uv >> 8) & 0xFF for uv in uvs]
            box = (min(us), min(vs), max(us) + 1, max(vs) + 1)
            pos = None
        else:
            clut, uv = w_[2] >> 16, w_[2] & 0xFFFF
            if kind == "sprite":
                ww, hh = w_[3] & 0x3FF, (w_[3] >> 16) & 0x1FF
            else:
                ww = hh = 8 if kind == "sprite8" else 16
            page = tpage if tpage is not None else status_tpage
            box = (uv & 0xFF, uv >> 8, (uv & 0xFF) + ww, (uv >> 8) + hh)
            xy = w_[1]
            pos = (xy & 0x7FF, (xy >> 16) & 0x7FF)
        if box[2] - box[0] < 4 or box[3] - box[1] < 4 or box[2] > 256 or box[3] > 256:
            continue
        key = (page, clut)
        b = regions.get(key)
        regions[key] = box if b is None else (min(b[0], box[0]), min(b[1], box[1]), max(b[2], box[2]), max(b[3], box[3]))
        if pos is not None:
            out.manifest.append({"page": page, "clut": clut, "u": box[0], "v": box[1],
                                 "w": box[2] - box[0], "h": box[3] - box[1], "x": pos[0], "y": pos[1]})
    for (page, clut), (u0, v0, u1, v1) in regions.items():
        try:
            rgba = ps1_decode_page(vram16, page, clut, u0, v0, u1 - u0, v1 - v0)
            out.save("textures in use", f"page{page:03x}_clut{clut:04x}", rip.np_image(rgba.reshape(-1, 4), u1 - u0, v1 - v0))
        except (ValueError, IndexError):
            continue
    # 2. standard TIM images the game has unpacked into ram
    i, n = 0, 0
    while True:
        i = ram.find(b"\x10\x00\x00\x00", i)
        if i < 0:
            break
        t = None
        try:
            t = rip.tim_at(ram, i)
        except struct.error:
            pass
        if t:
            bpp_mode, clut_data, w, h, pix, length = t
            out.save("ram textures", f"tim_{n:04d}", rip.tim_image(bpp_mode, clut_data, w, h, pix))
            n += 1
            i += length
        else:
            i += 4


# ---------------- PSP (PPSSPP savestate) ----------------

def psp_regions(state):
    m = state.find(b"Memory")
    if m < 0:
        raise ValueError("not a PPSSPP save state")
    size = struct.unpack_from("<I", state, m + 28)[0]
    if size not in (0x2000000, 0x4000000):
        raise ValueError("unexpected PPSSPP memory layout")
    ram_at = m + 32
    # Memory::DoState: ram, a 4-byte "RAM" marker (0x42), then vram. at +0x174 MHFU's font clut read as zeros
    vram_at = ram_at + size + 4
    return state[ram_at:ram_at + size], state[vram_at:vram_at + 0x200000]


def psp_mem(ram, vram, addr, n):
    a = addr & 0x1FFFFFFF
    if 0x08000000 <= a < 0x08000000 + len(ram):
        o = a - 0x08000000
        return ram[o:o + n]
    if 0x04000000 <= a < 0x04200000:
        o = a & 0x1FFFFF
        return vram[o:o + n]
    return b""


GE_BITS = {0: 16, 1: 16, 2: 16, 3: 32, 4: 4, 5: 8, 6: 16, 7: 32, 8: 4, 9: 8, 10: 8}


def dxt_texture(raw, fmt, w, h, bufw):
    """psp DXT1/3/5 (formats 8-10). blocks are the pc layout reversed: the 4 index lines come first,
    then the two 565 colours, then alpha (PPSSPP TextureDecoder.cpp DXTDecoder)."""
    size = 8 if fmt == 8 else 16
    per_row = max(bufw // 4, 1)
    out = np.zeros((-(-h // 4) * 4, -(-w // 4) * 4, 4), np.uint8)
    for by in range(-(-h // 4)):
        for bx in range(-(-w // 4)):
            o = (by * per_row + bx) * size
            blk = raw[o:o + size]
            if len(blk) < size:
                continue
            lines, c1, c2 = blk[0:4], blk[4] | blk[5] << 8, blk[6] | blk[7] << 8
            rgb = [((c >> 8) & 0xF8, (c >> 3) & 0xFC, (c << 3) & 0xF8) for c in (c1, c2)]
            (r1, g1, b1), (r2, g2, b2) = rgb
            cols = [(r1, g1, b1, 255), (r2, g2, b2, 255)]
            if c1 > c2:
                cols += [((2 * r1 + r2) // 3, (2 * g1 + g2) // 3, (2 * b1 + b2) // 3, 255),
                         ((2 * r2 + r1) // 3, (2 * g2 + g1) // 3, (2 * b2 + b1) // 3, 255)]
            else:
                cols += [((r1 + r2) // 2, (g1 + g2) // 2, (b1 + b2) // 2, 255), (0, 0, 0, 0 if fmt == 8 else 255)]
            if fmt == 10:
                a1, a2 = blk[14], blk[15]
                if a1 > a2:
                    alpha = [a1, a2] + [((a1 * ((7 - n) << 8)) // 7 + (a2 * (n << 8)) // 7 + 31) >> 8 for n in range(1, 7)]
                else:
                    alpha = [a1, a2] + [((a1 * ((5 - n) << 8)) // 5 + (a2 * (n << 8)) // 5 + 31) >> 8
                                        for n in range(1, 5)] + [0, 255]
                bits = struct.unpack_from("<I", blk, 8)[0] | struct.unpack_from("<H", blk, 12)[0] << 32
            for y in range(4):
                for x in range(4):
                    c = list(cols[(lines[y] >> (x * 2)) & 3])
                    if fmt == 9:
                        c[3] = ((struct.unpack_from("<H", blk, 8 + y * 2)[0] >> (x * 4)) & 15) * 17
                    elif fmt == 10:
                        c[3] = alpha[(bits >> (y * 12 + x * 3)) & 7]
                    out[by * 4 + y, bx * 4 + x] = c
    return rip.np_image(out[:h, :w].reshape(-1, 4), w, h)


def ge_colors(fmt, raw):
    if fmt == 3:
        return np.frombuffer(raw[:len(raw) // 4 * 4], np.uint8).reshape(-1, 4)
    return rip.gim_colors(fmt, np.frombuffer(raw[:len(raw) // 2 * 2], "<u2"))


def ge_texture(ram, vram, t):
    fmt, w, h, stride = t["fmt"], t["w"], t["h"], t["stride"]
    if fmt not in GE_BITS or not (0 < w <= 512 and 0 < h <= 512) or stride <= 0:
        return None
    bits = GE_BITS[fmt]
    if fmt >= 8:
        need = (max(stride // 4, 1) * (-(-h // 4)) + max(0, -(-w // 4) - max(stride // 4, 1))) * (8 if fmt == 8 else 16)
        raw = psp_mem(ram, vram, t["addr"], need)
        return dxt_texture(raw, fmt, w, h, stride) if len(raw) == need else None
    # a buffer narrower than the texture (MHFU's 480-wide title in a 512 texture) reads each row on
    # into the next one, the way PPSSPP decodes it (swizzled data is unswizzled at the buffer width first)
    row_bytes = stride * bits // 8
    span = max(stride, w) * bits // 8
    need = row_bytes * (h - 1) + span
    swizzled = t["swizzle"] and row_bytes % 16 == 0
    raw = psp_mem(ram, vram, t["addr"], row_bytes * h if swizzled else need)
    if len(raw) < (row_bytes * h if swizzled else need):
        return None
    if swizzled:
        raw = bytes(rip.unswizzle(raw, row_bytes, h)) + bytes(need - row_bytes * h)
    rows = np.lib.stride_tricks.as_strided(np.frombuffer(raw, np.uint8), (h, span), (row_bytes, 1))
    if fmt <= 3:
        px = rows[:, :w * bits // 8].reshape(-1).tobytes()
        return rip.np_image(ge_colors(fmt, px), w, h)
    if fmt == 4:
        b = rows[:, :(w + 1) // 2]
        idx = np.stack([b & 15, b >> 4], -1).reshape(h, -1)[:, :w].astype(np.uint32)
    elif fmt == 5:
        idx = rows[:, :w].astype(np.uint32)
    elif fmt == 6:
        idx = rows[:, :w * 2].copy().view("<u2").astype(np.uint32)
    else:
        idx = rows[:, :w * 4].copy().view("<u4").astype(np.uint32)
    cf = t["clutfmt"]
    shift, mask, start = (cf >> 2) & 0x1F, (cf >> 8) & 0xFF, ((cf >> 16) & 0x1F) * 16
    idx = ((idx >> shift) & mask) | start
    count = int(idx.max()) + 1
    entry = 4 if (cf & 3) == 3 else 2
    craw = psp_mem(ram, vram, t["clut"], count * entry)
    if len(craw) < count * entry:
        return None
    pal = ge_colors(cf & 3, craw)
    return rip.np_image(pal[idx.reshape(-1)], w, h)


TEX_REGS = (0xA0, 0xA8, 0xB8, 0xC3, 0xC2, 0xB0, 0xB1, 0xC4, 0xC5)


DL_STRIDE_MAX = 0x100000  # a display list longer than 1MB is a misread pointer pair


def psp_lists(state):
    """(start, stop) of every display list PPSSPP still tracks.

    GPUCommon::DoState saves the dls array right after the section name; each entry holds
    startpc then pc, so pairs of ram pointers a short way apart are the lists. games rotate a
    handful of list buffers, so these cover the last few frames of the same scene.
    """
    at = state.find(b"GPUCommon")
    if at < 0:
        return []
    words = np.frombuffer(state[at + 16:at + 16 + 0x10000], "<u4")
    # ram starts at 0x08000000; God of War keeps its lists below the 0x08800000 user area
    lo, hi = 0x08000000, 0x0A000000
    a, b = words[1:-3], words[2:-2]
    inram = (a >= lo) & (a < hi) & (b >= lo) & (b < hi)
    near = inram & (b > a) & (b - a < DL_STRIDE_MAX)
    # a list that jumps away (MHFU's bucket table ends in a jump to a shared END) saves a pc below its
    # start; those count when they sit in a real entry: list id under 64 before, state 0-4 two after
    entry = inram & (words[:-4] < 64) & (words[4:] <= 4)
    seen, out = set(), []
    for k in np.nonzero(near | entry)[0]:
        pair = (int(a[k]), int(b[k]))
        if pair not in seen:
            seen.add(pair)
            out.append(pair)
    return out


def psp_registers(state):
    """the gpu register file at save time (gstate.cmdmem: 256 words, word k holds command k).

    lists often set the clut format or texture enable once and never again, so the walk starts
    from these. found by the one 1KB window near the gpu sections whose words name their own index.
    """
    at = state.find(b"GPUState")
    if at < 0:
        return {}
    lo = max(0, at - 0x8000)
    best = (0, None)
    for align in range(4):
        w = np.frombuffer(state[lo + align:lo + align + (0x10000 // 4) * 4], "<u4")
        top = (w >> 24).astype(np.int64)
        s = np.arange(len(w)) - top
        ok = (s >= 0) & (top > 0)
        if not ok.any():
            continue
        h = np.bincount(s[ok])
        b = int(h.argmax())
        if h[b] > best[0]:
            best = (int(h[b]), w[b:b + 256])
    if best[0] < 200:
        return {}
    reg = {k: int(v) & 0xFFFFFF for k, v in enumerate(best[1])}
    reg["clut_at"] = (reg[0xB0] & 0xFFFFFF) | ((reg[0xB1] >> 16) & 0xF) << 24
    reg["clut_n"] = (reg[0xC4] & 0x3F) * 32
    return reg


GE_PRIMS = (0x04, 0x05, 0x06)  # prim, bezier, spline
GE_JUNK = (0xF0, 0xF9)  # undefined GE commands (PPSSPP names them GE_CMD_UNKNOWN_F0..F9)


VT_TC = (0, 1, 2, 4)  # bytes per texture coordinate: none, u8, u16, float
VT_COL = (0, 0, 0, 0, 2, 2, 2, 4)
VT_NRM = (0, 1, 2, 4)
VT_POS = (0, 1, 2, 4)
VT_WGT = (0, 1, 2, 4)
VT_IDX = (0, 1, 2, 4)


def vertex_layout(vtype):
    """(stride, offset of the uv pair, bytes per uv value) for a GE vertex type (PPSSPP VertexDecoder order:
    weights, uv, colour, normal, position, each aligned to its own size, stride to the biggest)."""
    tc, col, nrm, pos = VT_TC[vtype & 3], VT_COL[(vtype >> 2) & 7], VT_NRM[(vtype >> 5) & 3], VT_POS[(vtype >> 7) & 3]
    wgt, wcount = VT_WGT[(vtype >> 9) & 3], ((vtype >> 14) & 7) + 1
    at, biggest, tc_at = 0, 1, None

    def put(size, count):
        nonlocal at, biggest
        if not size:
            return None
        at = -(-at // size) * size
        here = at
        at += size * count
        biggest = max(biggest, size)
        return here
    put(wgt, wcount if wgt else 0)
    tc_at = put(tc, 2)
    put(col, 1)
    put(nrm, 3)
    put(pos, 3)
    return -(-at // biggest) * biggest, tc_at, tc


def max_v(ram, vram, reg, vaddr, iaddr, count):
    """the biggest texel row a through-mode (2d) draw samples, or None when it can't be read."""
    vtype = reg.get(0x12, 0)
    if (vtype >> 18) & 7:  # morphing vertices aren't decoded
        return None
    stride, tc_at, tc = vertex_layout(vtype)
    if tc_at is None or not stride or count <= 0:
        return None
    isize = VT_IDX[(vtype >> 11) & 3]
    if isize:
        raw = psp_mem(ram, vram, iaddr, count * isize)
        if len(raw) < count * isize:
            return None
        idx = np.frombuffer(raw, {1: np.uint8, 2: "<u2", 4: "<u4"}[isize]).astype(np.int64)
    else:
        idx = np.arange(count)
    span = int(idx.max()) + 1
    raw = psp_mem(ram, vram, vaddr, span * stride)
    if len(raw) < span * stride:
        return None
    rows = np.frombuffer(raw, np.uint8).reshape(span, stride)[idx]
    vb = rows[:, tc_at + tc:tc_at + 2 * tc].copy()
    v = {1: lambda b: b[:, 0].astype(np.float32), 2: lambda b: b.view("<u2")[:, 0].astype(np.float32),
         4: lambda b: b.view("<f4")[:, 0]}[tc](vb)
    return float(v.max())


def ge_walk(ram, vram, start, stop, reg, out, budget=2_000_000):
    """run one display list the way the gpu does: follow jump/call/ret, snapshot textures per draw.

    512-tall textures also get `seen`, the row count PPSSPP hashes them by (TextureCacheCommon
    UpdateMaxSeenV): the first 2d draw sets it to its biggest row, never under 272; a later 2d draw
    reaching further, or any 3d draw, makes it the full 512. 0 means it couldn't be worked out.

    a sub-list the game is rewriting for its next frame can hold vertex data by the time the state
    saves. running it as commands hits opcodes no real list uses (0xF0-0xF9) or leaves memory; then
    that call is undone (registers and the draws it found) and the walk carries on after it."""
    pc, base, offset, stack = start, 0, 0, []

    def undo():
        nonlocal base, offset
        frame = stack.pop()
        nxt, offset, base, saved, keys = frame
        reg.clear()
        reg.update(saved)
        for k in [k for k in out if k not in keys]:
            del out[k]
        return nxt
    while budget > 0:
        budget -= 1
        raw = psp_mem(ram, vram, pc, 4)
        if pc == stop:
            return
        op = struct.unpack("<I", raw)[0] if len(raw) == 4 else 0xF0000000
        c, data = op >> 24, op & 0xFFFFFF
        nxt = pc + 4
        if GE_JUNK[0] <= c <= GE_JUNK[1]:
            if not stack:
                return
            pc = undo()
            continue
        if c == 0x10:
            base = data
        elif c == 0x13:
            offset = data << 8
        elif c == 0x14:
            offset = pc & 0x0FFFFFFF
        elif c in (0x08, 0x0A):
            target = ((((base & 0x0F0000) << 8) | (data & 0xFFFFFC)) + offset) & 0x0FFFFFFF
            if c == 0x0A:
                if len(stack) >= 32:
                    return
                stack.append((nxt, offset, base, dict(reg), set(out)))
            nxt = target
        elif c == 0x0B:
            if not stack:
                return
            nxt, offset = stack.pop()[:2]
        elif c == 0x0C:
            return
        elif c == 0xC4:  # LOADCLUT reads the palette at this moment
            reg["clut_at"] = (reg.get(0xB0, 0) & 0xFFFFFF) | ((reg.get(0xB1, 0) >> 16) & 0xF) << 24
            reg["clut_n"] = (data & 0x3F) * 32
        elif c in (0x01, 0x02):  # vertex / index address, relative like jumps
            reg["vaddr" if c == 0x01 else "iaddr"] = ((((base & 0x0F0000) << 8) | data) + offset) & 0x0FFFFFFF
        elif c in GE_PRIMS:
            count = data & 0xFFFF if c == 0x04 else ((data & 0xFF) * ((data >> 8) & 0xFF))
            if reg.get(0x1E, 0) & 1 and all(k in reg for k in (0xA0, 0xA8, 0xB8, 0xC3)):
                t = ge_texture_regs(reg)
                key = tuple(sorted(t.items()))
                if t["h"] == 512:
                    prev = out.get(key, {}).get("seen", 0)
                    if c != 0x04 or not reg.get(0x12, 0) >> 23 & 1:
                        t["seen"] = 512
                    else:
                        mv = max_v(ram, vram, reg, reg.get("vaddr", 0), reg.get("iaddr", 0), count)
                        if mv is None or prev == 512:
                            t["seen"] = prev
                        elif prev == 0:
                            t["seen"] = max(272, int(mv)) if mv > 0 else 0
                        else:
                            t["seen"] = 512 if mv > prev else prev
                out[key] = t
            if c == 0x04 and count:  # PRIM leaves the address just past what it read
                stride, _tc_at, _tc = vertex_layout(reg.get(0x12, 0))
                isize = VT_IDX[(reg.get(0x12, 0) >> 11) & 3]
                if isize:
                    reg["iaddr"] = reg.get("iaddr", 0) + count * isize
                else:
                    reg["vaddr"] = reg.get("vaddr", 0) + count * stride
        else:
            reg[c] = data
        pc = nxt


def ge_texture_regs(reg):
    tex0, tbw, tsize = reg[0xA0], reg[0xA8], reg[0xB8]
    return {"addr": (tex0 & 0xFFFFFF) | ((tbw >> 16) & 0xF) << 24, "stride": tbw & 0x7FF,
            "w": 1 << (tsize & 0xF), "h": 1 << ((tsize >> 8) & 0xF), "fmt": reg[0xC3] & 0xF,
            "swizzle": bool(reg.get(0xC2, 0) & 1),
            "clut": reg.get("clut_at", (reg.get(0xB0, 0) & 0xFFFFFF) | ((reg.get(0xB1, 0) >> 16) & 0xF) << 24),
            "clutfmt": reg.get(0xC5, 0) & 0xFFFFFF, "clutbytes": reg.get("clut_n", (reg.get(0xC4, 0) & 0x3F) * 32)}


def ge_bindings(ram, vram=b"", state=None):
    """texture state at every draw (PRIM, 0x04) in the gpu display lists.

    with a save state the real lists are run from the pointers PPSSPP saved, then ram is scanned
    for texture setups the walk didn't reach: material blocks the lists call (Ratchet & Clank's
    3d lists aren't among the saved ones at all), or the ones behind sub-lists the engine was
    rebuilding in video memory at save time (God of War, Daxter). a scanned texture only counts
    when it decodes to more than one colour. without a state, or with no lists, the scan alone
    runs, which also binds stray data that happens to look like commands.
    """
    lists = psp_lists(state) if state is not None else []
    walked = {}
    if lists:
        reg = psp_registers(state)
        # lists in the user area first: register state carries from list to list, and stale entries
        # in low ram would otherwise leak their settings into the real ones
        for start, stop in sorted(lists, key=lambda p: p[0] < 0x08800000):
            ge_walk(ram, vram, start, stop, reg, walked)
    if not walked:
        return list(ram_bindings(ram).values())
    for key, t in ram_bindings(ram, strict=True).items():
        if key in walked:
            continue
        try:
            img = ge_texture(ram, vram, t)
        except (ValueError, IndexError):
            img = None
        if img is not None and img.getextrema() != tuple((lo, lo) for lo, _hi in img.getextrema()):
            walked[key] = t
    return list(walked.values())


def ram_bindings(ram, strict=False):
    """texture registers in force at every PRIM found anywhere in ram. strict: indexed formats need
    their clut address and format set close by, and a RET right after a full texture setup counts
    too (a material block a model list calls before its draws)."""
    u = np.frombuffer(ram[:len(ram) // 4 * 4], "<u4")
    cmd = (u >> 24).astype(np.uint8)
    hits = np.nonzero(np.isin(cmd, TEX_REGS + (0x04, 0x0B)))[0]
    reg, seen_at, out = {}, {}, {}
    for i in hits:
        c, v = int(cmd[i]), int(u[i])
        if c not in (0x04, 0x0B):
            reg[c], seen_at[c] = v, i
            continue
        if c == 0x0B and (not strict or v & 0xFFFFFF):
            continue
        near = 256 if c == 0x04 else 16
        need = (0xA0, 0xA8, 0xB8, 0xC3)
        if any(k not in seen_at or i - seen_at[k] > near for k in need):
            continue
        if strict and reg[0xC3] & 4 and any(k not in seen_at or i - seen_at[k] > near for k in (0xB0, 0xC5)):
            continue
        tex0, tbw, tsize = reg[0xA0], reg[0xA8], reg[0xB8]
        if tex0 & 0xF:  # the gpu only reads textures from 16-byte boundaries; anything else is stray data
            continue
        t = {"addr": (tex0 & 0xFFFFFF) | ((tbw >> 16) & 0xF) << 24, "stride": tbw & 0x7FF,
             "w": 1 << (tsize & 0xF), "h": 1 << ((tsize >> 8) & 0xF), "fmt": reg[0xC3] & 0xF,
             "swizzle": bool(reg.get(0xC2, 0) & 1),
             "clut": (reg.get(0xB0, 0) & 0xFFFFFF) | ((reg.get(0xB1, 0) >> 16) & 0xF) << 24,
             "clutfmt": reg.get(0xC5, 0) & 0xFFFFFF, "clutbytes": (reg.get(0xC4, 0) & 0x3F) * 32}
        out[tuple(sorted(t.items()))] = t
    return out


def grab_psp(state, out):
    ram, vram = psp_regions(state)
    for t in ge_bindings(ram, vram, state):
        try:
            img = ge_texture(ram, vram, t)
        except (ValueError, IndexError):
            img = None
        if img is not None:
            out.save("textures in use", f"tex_{t['addr']:08x}_{t['w']}x{t['h']}", img)
    # standard images the game has unpacked into memory
    n = 0
    for magic, fn in ((b"MIG.00.1PSP\x00", rip.gim_images), (b"TIM2\x04", rip.tim2_images)):
        i = 0
        while True:
            i = ram.find(magic, i)
            if i < 0:
                break
            try:
                for img in fn(ram[i:i + 4 * 1024 * 1024]):
                    out.save("ram textures", f"img_{n:04d}", img)
                    n += 1
            except (struct.error, IndexError, ValueError, TypeError):
                pass
            i += len(magic)


def main():
    console, state_path, dest = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    out = rip.Out(dest)
    out.manifest = []
    data = state_path.read_bytes()
    if console == "ds":
        grab_ds(data, out)
    elif console == "ps1":
        grab_ps1(data, out)
    elif console == "psp":
        grab_psp(data, out)
    elif console == "ps2":
        import ps2grab
        ps2grab.grab(data, out)
    else:
        print(f"FAIL grab doesn't support {console} yet")
        sys.exit(1)
    if out.manifest:
        import json
        (dest / "positions.json").write_text(json.dumps(out.manifest, indent=1), encoding="utf-8")
    if not out.counts:
        print("FAIL nothing is drawn right now (a video or loading screen?); grab again during play")
        sys.exit(1)
    print(" ".join(f"{v} {k}" for k, v in sorted(out.counts.items())))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
