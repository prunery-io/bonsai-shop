"""compare a `cart grab` of this test program with the textures main.c uploads.

usage (tools image): python3 check.py <grab folder>. prints one line per texture.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def a2(a):
    return np.minimum(np.asarray(a, np.uint32) * 2, 255)


def c16(v, ta1=0x80, ta0=0x00):
    v = np.asarray(v, np.uint32)
    return np.stack([(v & 31) << 3, ((v >> 5) & 31) << 3, ((v >> 10) & 31) << 3,
                     a2(np.where(v & 0x8000, ta1, ta0))], -1)


def swz(i):
    return (i & 0xE7) | ((i & 0x08) << 1) | ((i & 0x10) >> 1)


y64, x64 = np.mgrid[0:64, 0:64]
y32, x32 = np.mgrid[0:32, 0:32]
j = np.arange(256)
clut_c = np.stack([j, 255 - j, (j * 37) & 255, a2(np.full(256, 0x80))], -1)
clut_e = c16((j & 31) | (((j >> 3) & 31) << 5) | ((31 - (j & 31)) << 10) | 0x8000)
k = np.arange(16)
clut_d = np.stack([k * 16, np.full(16, 0x80), 255 - k * 16, a2(np.full(16, 0x80))], -1)
want = {
    "ct32_64x64": np.stack([x64 * 4, y64 * 4, (x64 ^ y64) * 4, a2(np.where((x64 + y64) & 8, 0x40, 0x80))], -1),
    "ct16_32x32": c16(x32 | (y32 << 5) | (((x32 ^ y32) & 31) << 10) | (((x32 + y32) & 1) << 15)),
    "t8_64x64_ct32": clut_c[swz((x64 + 7 * y64) & 255)],
    "t4_32x32": clut_d[(x32 ^ y32) & 15],
    "t8_32x32_ct16": clut_e[swz((x32 * 3 + y32) & 255)],
}
got = {}
for f in sorted((Path(sys.argv[1]) / "textures in use").glob("tex_*.png")):
    got.setdefault("_".join(f.stem.split("_")[2:]), []).append(np.array(Image.open(f).convert("RGBA")))
bad = 0
for name, w in want.items():
    w = w.astype(np.uint8)
    w[w[..., 3] == 0] = 0
    base = name.removesuffix("_ct32").removesuffix("_ct16")
    hits = [g for g in got.get(base, []) if g.shape == w.shape]
    best = min((int((g != w).any(-1).sum()) for g in hits), default=None)
    print(f"{name}: " + ("missing" if best is None else f"{best} pixels off"))
    bad += best is None or best > 0
    # control: the same comparison against a copy with one pixel changed has to see that pixel
    w2 = w.copy()
    w2[0, 0] ^= 0xFF
    if hits and min(int((g != w2).any(-1).sum()) for g in hits) == 0:
        print(f"{name}: control failed, a changed pixel went unseen")
        bad += 1
sys.exit(1 if bad else 0)
