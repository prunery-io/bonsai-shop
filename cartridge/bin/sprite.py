"""force any png to a console's sprite limits and write it as a C header. runs inside the tools image.

usage: sprite.py <console> <in.png> <out dir> <name> <WxH or -> <colors or ->
grid snap: ds sprites snap to the hardware sizes (8 to 64), ps1 widths to 4, psp textures pad to
powers of two. palette cut: median cut, no dithering, alpha under half is see-through.
writes <name>.h (drop it next to main.c and #include it) and <name>.preview.png, exactly what
the console will show. prints one summary line.
"""
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

DS_SIZES = sorted({(w, h) for w, h in ((8, 8), (16, 16), (32, 32), (64, 64), (16, 8), (32, 8), (32, 16), (64, 32),
                                       (8, 16), (8, 32), (16, 32), (32, 64))}, key=lambda s: s[0] * s[1])


def fail(msg):
    print(f"FAIL {msg}")
    sys.exit(1)


def own_header(path):
    """the header cart is about to write, unless a file the user wrote already has that name."""
    if path.exists() and "made by cart" not in path.read_text(errors="replace", encoding="utf-8").split("\n", 1)[0]:
        fail(f"{path.name} is already in the game and cart didn't make it | fix: give the new one a different name")
    return path


def cut(img, colors):
    """median-cut the opaque pixels to `colors` entries; index 0 is see-through."""
    a = np.array(img)
    clear = a[..., 3] < 128
    rgb = Image.fromarray(a[..., :3])
    q = rgb.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    idx = np.array(q, np.int64) + 1
    pal = np.array(q.getpalette()[:colors * 3], np.uint8).reshape(-1, 3)
    idx[clear] = 0
    return idx, pal


def bgr555(pal):
    p = pal.astype(np.uint16)
    return (p[:, 0] * 31 + 127) // 255 | ((p[:, 1] * 31 + 127) // 255) << 5 | ((p[:, 2] * 31 + 127) // 255) << 10


def c_array(ctype, name, values, per_line=16):
    vals = [f"0x{int(v):0{ {'u8': 2, 'u16': 4, 'u32': 8}[ctype]}x}" for v in values]
    t = {"u8": "unsigned char", "u16": "unsigned short", "u32": "unsigned int"}[ctype]
    lines = [", ".join(vals[i:i + per_line]) for i in range(0, len(vals), per_line)]
    return f"static const {t} {name}[{len(vals)}] __attribute__((aligned(16))) = {{\n    " + ",\n    ".join(lines) + "\n};\n"


def preview(idx, pal, w, h):
    full = np.concatenate([np.zeros((1, 4), np.uint8), np.concatenate([pal, np.full((len(pal), 1), 255, np.uint8)], 1)])
    q = (full[:, :3].astype(np.uint16) * 31 + 127) // 255 * 255 // 31  # what 5-bit colour looks like
    full[:, :3] = q.astype(np.uint8)
    return Image.fromarray(full[idx].reshape(h, w, 4), "RGBA")


def main():
    console, src, out, name, size, colors = sys.argv[1:7]
    img = Image.open(src).convert("RGBA")
    if size != "-":
        try:
            w, h = (int(v) for v in size.lower().split("x"))
        except ValueError:
            fail(f"size {size!r} should look like 32x32")
        img = img.resize((w, h), Image.Resampling.NEAREST)
    w, h = img.size
    ident = "".join(c if c.isalnum() else "_" for c in name)
    out = Path(out)
    head = [f"// {name}: made by cart sprite for {console}. {w}x{h}\n#pragma once\n"]
    if console == "ds":
        fit = next((s for s in DS_SIZES if s[0] >= w and s[1] >= h), None)
        if not fit:
            fail(f"{w}x{h} is bigger than a ds sprite (64x64 max) | fix: add a size, e.g. 64x64")
        canvas = Image.new("RGBA", fit, (0, 0, 0, 0))
        canvas.paste(img, (0, 0))
        w, h = fit
        n = int(colors) if colors != "-" else 15
        if not 1 <= n <= 255:
            fail("ds sprites take 1 to 255 colours")
        idx, pal = cut(canvas, n)
        words = np.zeros(16 if n <= 15 else 256, np.uint16)
        words[1:1 + len(pal)] = bgr555(pal)
        tiles = idx.reshape(h // 8, 8, w // 8, 8).transpose(0, 2, 1, 3).reshape(-1)  # 1d tile order for OBJs
        if n <= 15:
            raw = (tiles[0::2] & 15 | (tiles[1::2] & 15) << 4).astype(np.uint8)
            kind = "4bpp, 16-colour palette (index 0 is see-through)"
        else:
            raw = tiles.astype(np.uint8)
            kind = "8bpp, 256-colour palette (index 0 is see-through)"
        px = np.where(idx == 0, 0, np.concatenate([[0], words[1:]])[idx] | 0x8000).reshape(-1)
        head += [f"// tiles: {kind}, 1D order for an OBJ of SpriteSize_{w}x{h}.\n",
                 "// pixels: one u16 per pixel for bitmap backgrounds; 0 means see-through.\n",
                 f"#define {ident}_w {w}\n#define {ident}_h {h}\n",
                 c_array("u16", f"{ident}_pal", words),
                 c_array("u32", f"{ident}_tiles", np.frombuffer(raw.tobytes(), "<u4")),
                 c_array("u16", f"{ident}_pixels", px)]
        note = f"{w}x{h} ds sprite, {len(pal)} colours"
    elif console == "ps1":
        n = int(colors) if colors != "-" else 15
        if not 1 <= n <= 255:
            fail("ps1 sprites take 1 to 255 colours")
        bits = 4 if n <= 15 else 8
        step = 4 if bits == 4 else 2
        pw = -(-w // step) * step
        canvas = Image.new("RGBA", (pw, h), (0, 0, 0, 0))
        canvas.paste(img, (0, 0))
        w = pw
        idx, pal = cut(canvas, n)
        clut = np.zeros(16 if bits == 4 else 256, np.uint16)
        clut[1:1 + len(pal)] = bgr555(pal)
        clut[1:1 + len(pal)] = np.where(clut[1:1 + len(pal)] == 0, 0x8000, clut[1:1 + len(pal)])  # opaque black
        flat = idx.reshape(-1)
        pix = (flat[0::2] & 15 | (flat[1::2] & 15) << 4).astype(np.uint8) if bits == 4 else flat.astype(np.uint8)
        w16 = w // step
        tim = struct.pack("<II", 0x10, 8 | (0 if bits == 4 else 1))
        tim += struct.pack("<IHHHH", 12 + len(clut) * 2, 0, 480, len(clut), 1) + clut.astype("<u2").tobytes()
        tim += struct.pack("<IHHHH", 12 + len(pix), 640, 0, w16, h) + pix.tobytes()
        head += ["// a TIM file: clut at vram (0,480), pixels at (640,0). load it with GetTimInfo + LoadImage,\n",
                 f"// then draw a SPRT with that tpage/clut. {bits}-bit, index 0 is see-through.\n",
                 f"#define {ident}_w {w}\n#define {ident}_h {h}\n",
                 c_array("u32", f"{ident}_tim", np.frombuffer(tim.ljust(-(-len(tim) // 4) * 4, b"\0"), "<u4"))]
        note = f"{w}x{h} ps1 sprite, {len(pal)} colours"
    elif console == "psp":
        tw, th = 1 << max(w - 1, 0).bit_length(), 1 << max(h - 1, 0).bit_length()
        if tw > 512 or th > 512:
            fail(f"{w}x{h} is bigger than a psp texture (512x512 max) | fix: add a size, e.g. 256x256")
        canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
        canvas.paste(img, (0, 0))
        if colors != "-":
            idx, pal = cut(canvas, min(int(colors), 255))
            canvas = preview(idx, pal, tw, th)
        a = np.array(canvas, np.uint32)
        a[a[..., 3] < 128] = 0
        abgr = a[..., 0] | a[..., 1] << 8 | a[..., 2] << 16 | a[..., 3] << 24
        head += [f"// pixels: 0xAABBGGRR, {tw} wide per row (padded to a power of two for the gpu).\n",
                 f"// the picture is the top-left {w}x{h}; alpha 0 is see-through.\n",
                 f"#define {ident}_w {w}\n#define {ident}_h {h}\n#define {ident}_tw {tw}\n#define {ident}_th {th}\n",
                 c_array("u32", f"{ident}_pixels", abgr.reshape(-1), per_line=8)]
        note = f"{w}x{h} psp sprite"
        canvas.crop((0, 0, w, h)).save(out / f"{name}.preview.png")
        own_header(out / f"{name}.h").write_text("".join(head), encoding="utf-8")
        print(f"{note} -> {name}.h")
        return
    else:
        fail(f"don't know console {console}")
    preview(idx, pal, w, h).save(out / f"{name}.preview.png")
    own_header(out / f"{name}.h").write_text("".join(head), encoding="utf-8")
    print(f"{note} -> {name}.h")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
