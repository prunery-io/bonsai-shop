"""send game textures out for an ai upscale and check what comes back. runs inside the cartridge tools image.

usage: upscale.py bundle <texture folder> <factor>
       upscale.py take <returned zip or folder> <texture folder>

image models redraw, recolour, drop transparency and wander off the edges, so neither side trusts them:

- bundle sends each texture already scaled to its target size (the model edits instead of inventing),
  flattened onto a flat key colour that clashes with it (no transparency for the model to drop),
  padded with its own wrapped edges when it tiles (so a seam sits inside the picture) and with key
  colour out to 2:1 when it's longer than the model can draw. small zipped batches, manifest, prompt.
- take matches images by name, undoes the padding, takes the key colour back out of soft edges, then
  checks the result against the original: shape, nothing moved, colours kept, soft edges kept, tile
  edges still wrapping. what passes keeps the original's colours and layout and only gains the
  model's fine detail (its broad colour is swapped for the original's), and its transparency always
  comes from the original.

psp texture dumps and plain folders keep the big image (an emulator texture pack draws it). rip folders
get it shrunk back to the original size, because ds and ps1 games can only draw their original pixel
count; `cart paint` then snaps it to the palette.
"""
import io
import json
import shutil
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

BATCH = 8  # more than this per request and the model starts drifting
MIN_SIDE = 16  # smaller than this there's nothing to upscale
COLOUR_LIMIT = 28.0  # mean colour error (0-255) allowed after shrinking back
SHIFT_GAIN = 0.8  # a shifted copy has to beat the unshifted error by this much to count as moved
SEAM_LIMIT = 2.5  # a wrapping edge may get this much worse relative to the inside of the image
MAX_ASPECT = 2  # image models squash anything longer than 2:1, so long textures get a key colour band
KEYS = ((255, 0, 255), (0, 255, 0), (0, 255, 255), (255, 255, 0), (0, 0, 255), (255, 0, 0))
DETAIL_SIGMA = 0.6  # times the factor: below this blur size the detail is the model's, above it the original's

PROMPT = """these are textures from a video game, already scaled up {factor}x. sharpen each one into
a clean high-resolution version of itself and send it back at exactly the same size, same file name, png.

this is a restoration of each exact image, not a new drawing. same pose, same faces, same
patterns, same lettering, same everything; it only gets sharper.

rules, no exceptions:
- same picture, same framing. don't crop, pad, move, rotate, mirror or recentre anything. the
  corners of your output are the corners of the input.
- the flat key colour listed for each file is empty space. leave every key colour pixel exactly that
  colour: nothing grows into it, no glow, no shadow, no new background, no smoothing into it.
- keep the colours. no recolouring, no extra contrast, no new details, text, logos or objects.
- some textures repeat with their own edges copied around them; keep those copies matching.
- pixel art and low-res textures: sharpen and smooth, but keep the same shapes.

files:
{files}
"""


def load(src):
    im = Image.open(src)
    im.load()
    return np.asarray(im.convert("RGBA"))


def ps2_alpha(folder):
    """PCSX2 dumps keep the ps2's own alpha, where 128 is solid. when no texture in the folder goes over
    128, alpha gets doubled for the work and halved again on the way out."""
    tops = [int(load(p)[..., 3].max()) for _rel, p in textures(folder)]
    return bool(tops) and max(tops) <= 128 and tops.count(128) * 2 >= len(tops)


def to_full(a):
    a = a.copy()
    a[..., 3] = np.minimum(a[..., 3].astype(np.int32) * 2, 255).astype(np.uint8)
    return a


def to_ps2(a):
    a = a.copy()
    a[..., 3] = ((a[..., 3].astype(np.int32) + 1) // 2).astype(np.uint8)
    return a


def kind_of(folder):
    if (folder / "dump.json").exists():
        return "pack"
    if (folder / "art.json").exists():
        return "paint"
    return "plain"


def flat_name(rel):
    return rel.replace("/", "__")


def textures(folder):
    for p in sorted(folder.rglob("*.png")):
        rel = p.relative_to(folder).as_posix()
        if not rel.startswith("upscale/"):
            yield rel, p


def wraps(a, axis):
    """(edge seam, inside roughness) along this axis: a tile's seam is no rougher than its inside."""
    rgb = a[..., :3].astype(np.float32)
    inside = np.abs(np.diff(rgb, axis=axis)).mean()
    first, last = np.take(rgb, 0, axis=axis), np.take(rgb, -1, axis=axis)
    return float(np.abs(first - last).mean()), float(inside)


def tiles(a, axis):
    seam, inside = wraps(a, axis)
    edges = np.concatenate([np.take(a[..., 3], 0, axis=axis), np.take(a[..., 3], -1, axis=axis)])
    return seam <= inside * 1.5 and (edges >= 128).mean() > 0.9


def pick_key(a):
    """the flat colour furthest from every colour the texture shows."""
    solid = a[..., 3] > 0
    if not solid.any():
        return KEYS[0]
    px = a[..., :3][solid].astype(np.int32)[:: max(1, int(solid.sum()) // 20000)]
    best = max(KEYS, key=lambda k: int(np.abs(px - np.array(k)).sum(1).min()))
    return best


def plan(a, factor):
    """how a texture gets sent: wrap margins, key colour, padded size."""
    h, w = a.shape[:2]
    mx = max(2, w // 8) if tiles(a, 1) else 0
    my = max(2, h // 8) if tiles(a, 0) else 0
    iw, ih = w + 2 * mx, h + 2 * my
    pw, ph = max(iw, -(-ih // MAX_ASPECT)), max(ih, -(-iw // MAX_ASPECT))
    return {"mx": mx, "my": my, "pw": pw, "ph": ph, "key": list(pick_key(a))}


def prepared(a, it, factor):
    """png bytes of what the model sees: wrapped margins, flattened onto the key, padded, scaled up."""
    key = np.array(it["key"], np.float32)
    if it["mx"] or it["my"]:
        a = np.pad(a, ((it["my"], it["my"]), (it["mx"], it["mx"]), (0, 0)), mode="wrap")
    alpha = a[..., 3:4].astype(np.float32) / 255
    rgb = a[..., :3].astype(np.float32) * alpha + key * (1 - alpha)
    canvas = np.empty((it["ph"], it["pw"], 3), np.float32)
    canvas[:] = key
    canvas[:rgb.shape[0], :rgb.shape[1]] = rgb
    img = Image.fromarray(np.clip(canvas + 0.5, 0, 255).astype(np.uint8), "RGB")
    img = img.resize((it["pw"] * factor, it["ph"] * factor), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def bundle(folder, factor, kind=None):
    """a second bundle in the same folder only sends what hasn't gone in yet (flagged or never returned)."""
    out = folder / "upscale"
    (out / "originals").mkdir(parents=True, exist_ok=True)
    for old in out.glob("batch-*.zip"):
        old.unlink()
    items, skipped, done = [], 0, 0
    meta_path = out / "upscale.json"
    old = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    ps2 = old.get("ps2_alpha", ps2_alpha(folder))
    for rel, p in textures(folder):
        name = flat_name(rel)
        kept = out / "originals" / name
        a = load(p)
        if kept.exists() and not np.array_equal(load(kept), a):
            done += 1  # already upscaled and taken
            continue
        if ps2:
            a = to_full(a)
        h, w = a.shape[:2]
        if min(w, h) < MIN_SIDE or len(np.unique(a.reshape(-1, 4), axis=0)) < 3:
            skipped += 1
            continue
        if not kept.exists():
            shutil.copy(p, kept)
        items.append({"file": name, "rel": rel, "w": w, "h": h, "tw": w * factor, "th": h * factor,
                      "alpha": bool((a[..., 3] < 255).any()), **plan(a, factor)})
    if not items:
        if done:
            print(f"FAIL all {done} upscales in {folder.name} already went in")
        else:
            print(f"FAIL nothing in {folder.name} is big enough to upscale (everything is under {MIN_SIDE}px or one colour)")
        sys.exit(1)
    batches = [items[i:i + BATCH] for i in range(0, len(items), BATCH)]
    for n, batch in enumerate(batches, 1):
        listing = "\n".join(f"- {it['file']}: {it['pw'] * factor}x{it['ph'] * factor}, key colour "
                            f"#{it['key'][0]:02x}{it['key'][1]:02x}{it['key'][2]:02x}" for it in batch)
        with zipfile.ZipFile(out / f"batch-{n:02d}.zip", "w", zipfile.ZIP_DEFLATED) as z:
            for it in batch:
                a = load(out / "originals" / it["file"])
                z.writestr(it["file"], prepared(to_full(a) if ps2 else a, it, factor))
            z.writestr("manifest.json", json.dumps({"factor": factor, "items": batch}, indent=1))
            z.writestr("PROMPT.md", PROMPT.format(factor=factor, files=listing))
    known = {it["file"]: it for it in old.get("items", [])}
    known.update({it["file"]: it for it in items})
    meta_path.write_text(json.dumps({"factor": factor, "kind": kind or kind_of(folder), "ps2_alpha": ps2,
                                     "items": list(known.values())}, indent=1) + "\n", encoding="utf-8")
    tail = f", {skipped} too small or flat left as is" if skipped else ""
    tail += f", {done} already in" if done else ""
    print(f"{len(items)} textures in {len(batches)} batch{'es' if len(batches) != 1 else ''} of up to {BATCH}{tail}")


def returned(src):
    """{lowercase stem: loader for its image array} from a zip or a folder, any common image type. each
    image is decoded only when it's checked: a batch of 4x upscales decoded up front runs to gigabytes."""
    found = {}
    exts = (".png", ".webp", ".jpg", ".jpeg")
    if src.is_dir():
        for p in src.rglob("*"):
            if p.suffix.lower() in exts and "originals" not in p.parts:
                found[p.stem.lower()] = lambda p=p: load(p)
    else:
        with zipfile.ZipFile(src) as z:
            for n in z.namelist():
                if Path(n).suffix.lower() in exts and not n.startswith("__MACOSX"):
                    found[Path(n).stem.lower()] = lambda n=n: zipped(src, n)
    return found


def zipped(src, name):
    with zipfile.ZipFile(src) as z:
        return load(io.BytesIO(z.read(name)))


def shrink(a, w, h):
    return np.asarray(Image.fromarray(a, "RGBA").resize((w, h), Image.BOX))


def colour_error(a, b, weight):
    """mean colour error, each pixel counted by how solid it is in the original. soft edges (glows,
    shadows, outlines) count for what they show, so a dark outline repainted pale gets caught."""
    total = float(weight.sum())
    if total == 0:
        return 0.0
    diff = np.abs(a[..., :3].astype(np.float32) - b[..., :3].astype(np.float32)).mean(-1)
    return float((diff * weight).sum() / total)


def best_shift(orig, small, weight):
    """mean colour error at each offset within 2px; returns (error unshifted, best error, best offset)."""
    h, w = weight.shape
    base = colour_error(orig, small, weight)
    best = (base, (0, 0))
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if (dx, dy) == (0, 0) or h <= 4 or w <= 4:
                continue
            o = orig[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)]
            s = small[max(-dy, 0):h + min(-dy, 0), max(-dx, 0):w + min(-dx, 0)]
            m = weight[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)]
            e = colour_error(o, s, m)
            if e < best[0]:
                best = (e, (dx, dy))
    return base, best[0], best[1]


def up_alpha(orig, f):
    """the original's transparency at the new size: smooth where it was smooth, hard where it was hard."""
    a = orig[..., 3]
    if (a == 255).all():
        return np.full((a.shape[0] * f, a.shape[1] * f), 255, np.uint8)
    up = np.asarray(Image.fromarray(a, "L").resize((a.shape[1] * f, a.shape[0] * f), Image.LANCZOS))
    if np.isin(a, (0, 255)).all():
        up = np.where(up >= 128, 255, 0).astype(np.uint8)
    return up


def reference(orig, f):
    """the original scaled up the plain way, colour spread by alpha so clear pixels don't darken edges."""
    a = orig[..., 3:4].astype(np.float32) / 255
    size = (orig.shape[1] * f, orig.shape[0] * f)
    pm = np.concatenate([orig[..., :3].astype(np.float32) * a, a * 255], 2)
    planes = [np.asarray(Image.fromarray(np.ascontiguousarray(pm[..., k]), "F").resize(size, Image.LANCZOS)) for k in range(4)]
    pmu, au = np.clip(np.stack(planes[:3], -1), 0, None), np.clip(planes[3], 0, 255)[..., None] / 255
    # nearly clear pixels have no colour of their own (dividing by ~0 gives junk that a blur drags into
    # the edge); give them the colour of the solid pixels around them instead
    sigma = 2.0 * f
    near = blur(pmu, sigma) / np.maximum(blur(au, sigma), 1e-4)
    own = pmu / np.maximum(au, 1e-4)
    w = np.clip((au - 0.05) / 0.25, 0, 1)
    return np.clip(own * w + near * (1 - w), 0, 255)


def blur(x, sigma):
    """gaussian blur of an (h, w, c) float array, separable, edges clamped."""
    r = max(1, int(3 * sigma + 0.5))
    k = np.exp(-(np.arange(-r, r + 1) ** 2) / (2 * sigma * sigma))
    k /= k.sum()
    for axis in (0, 1):
        pad = [(0, 0)] * x.ndim
        pad[axis] = (r, r)
        xp = np.pad(x, pad, mode="edge")
        acc = np.zeros_like(x)
        for i, kv in enumerate(k):
            acc += kv * np.take(xp, np.arange(i, i + x.shape[axis]), axis=axis)
        x = acc
    return x


def unkey(rgb, alpha, key):
    """take the key colour back out of soft edges: the model saw colour * a + key * (1 - a)."""
    if key is None:
        return rgb
    a = alpha.astype(np.float32)[..., None] / 255
    k = np.array(key, np.float32)
    fg = (rgb - k * (1 - a)) / np.maximum(a, 1e-3)
    return np.where(a > 0.05, np.clip(fg, 0, 255), rgb)


def check(it, orig, big):
    """(reason it can't go in or None, finished image, note)."""
    h, w = big.shape[:2]
    f = it["tw"] // it["w"]
    want = (it.get("pw", it["w"]) * f, it.get("ph", it["h"]) * f)
    note = None
    if (w, h) != want:
        if abs(w / h - want[0] / want[1]) > 0.02 * want[0] / want[1]:
            return f"wrong shape: came back {w}x{h}, needs {want[0]}x{want[1]}", None, None
        big = np.asarray(Image.fromarray(big, "RGBA").resize(want, Image.LANCZOS))
        note = f"resized from {w}x{h}"
    mx, my = it.get("mx", 0) * f, it.get("my", 0) * f
    raw = big[my:my + it["th"], mx:mx + it["tw"], :3].astype(np.float32)
    alpha = up_alpha(orig, f)
    fg = unkey(raw, alpha, it.get("key"))
    weight = orig[..., 3].astype(np.float32) / 255
    soft = np.where((orig[..., 3] > 0) & (orig[..., 3] < 255), weight, 0)

    def small_of(rgb):
        return shrink(np.dstack([np.clip(rgb + 0.5, 0, 255).astype(np.uint8), alpha]), it["w"], it["h"])
    small = small_of(fg)
    base, shifted, offset = best_shift(orig, small, weight)
    if offset != (0, 0) and shifted < SHIFT_GAIN * base:
        if max(abs(offset[0]), abs(offset[1])) > 1:
            return f"picture moved by {offset[0]},{offset[1]} px", None, None
        # a one pixel drift is common; slide it back and judge the aligned copy
        fg = np.roll(fg, (offset[1] * f, offset[0] * f), axis=(0, 1))
        small = small_of(fg)
        base = colour_error(orig, small, weight)
        note = ", ".join(x for x in (note, f"moved back {offset[0]},{offset[1]} px") if x)
    if base > COLOUR_LIMIT:
        return f"picture or colours changed too much (error {base:.0f}, limit {COLOUR_LIMIT:.0f})", None, None
    for axis, side in ((1, "left/right"), (0, "top/bottom")):
        if tiles(orig, axis):
            seam, _inside = wraps(orig, axis)
            seam2, inside2 = wraps(small, axis)
            if seam2 > max(inside2 * SEAM_LIMIT, seam + 8):
                return f"{side} edges no longer match, so the tile will show a seam", None, None
    # keep the model's fine detail on top of the original's own colour and layout
    sigma = DETAIL_SIGMA * f
    # the model's anti-aliasing never lines up with the original's edge exactly, so taking the key back
    # out over- or under-shoots there (a fringe of the key's opposite colour); soft edges fade to the
    # original's own colour and only solid pixels carry the model's detail
    # the model's edge sits a little off the original's, so within one original pixel of an edge, and
    # anywhere the model left key colour, the original's colour wins
    hard = alpha >= 250
    for _ in range(f):
        hard = hard & np.roll(hard, 1, 0) & np.roll(hard, -1, 0) & np.roll(hard, 1, 1) & np.roll(hard, -1, 1)
    solid = blur(hard.astype(np.float32)[..., None], max(1.0, f / 2))
    if it.get("key") is not None:
        solid = solid * np.clip(np.abs(raw - np.array(it["key"], np.float32)).sum(-1, keepdims=True) / 180, 0, 1)
    ref = reference(orig, f)
    out = ref * (1 - solid) + (blur(ref, sigma) + fg - blur(fg, sigma)) * solid
    done = np.dstack([np.clip(out + 0.5, 0, 255).astype(np.uint8), alpha])
    # soft edges are judged on what ships: they take the original's colour above, so the model's own edge
    # colour only counts where it leaks through. judged on the raw model output, MHFU's menu font, menu
    # letters and foliage failed at 31-38 while the finished images measured 0-6 and showed no glow
    edge = colour_error(orig, shrink(done, it["w"], it["h"]), soft)
    if edge > COLOUR_LIMIT:
        return (f"soft edges changed colour, so outlines or shadows will glow wrong in game "
                f"(error {edge:.0f}, limit {COLOUR_LIMIT:.0f})"), None, None
    return None, done, note


def take(src, folder):
    meta_path = folder / "upscale" / "upscale.json"
    if not meta_path.exists():
        print(f"FAIL {folder.name} has no upscale bundle")
        sys.exit(1)
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    got = returned(src)
    if not got:
        print(f"FAIL no images in {src.name}")
        sys.exit(1)
    passed, report = 0, []
    for it in meta["items"]:
        load_big = got.get(Path(it["file"]).stem.lower())
        if load_big is None:
            continue
        try:
            big = load_big()
        except (OSError, ValueError) as e:  # one unreadable image is flagged like any other bad one
            report.append(f"{it['file']}: can't read it ({e})")
            continue
        orig = load(folder / "upscale" / "originals" / it["file"])
        ps2 = meta.get("ps2_alpha", False)
        reason, big, note = check(it, to_full(orig) if ps2 else orig, big)
        if reason:
            report.append(f"{it['file']}: {reason}")
            continue
        # an emulator's own dump folder stays as dumped; finished images wait in upscale/ready for cart
        # to copy into that emulator's replacement folder
        dest = folder / ("upscale/ready" if meta["kind"] == "dump" else "") / it["rel"]
        dest.parent.mkdir(parents=True, exist_ok=True)
        img = big if meta["kind"] != "paint" else shrink(big, it["w"], it["h"])
        Image.fromarray(to_ps2(img) if ps2 else img, "RGBA").save(dest)
        passed += 1
        if note:
            report.append(f"{it['file']}: ok, {note}")
    matched = sum(1 for it in meta["items"] if Path(it["file"]).stem.lower() in got)
    if not matched:
        print(f"FAIL none of the returned names match the bundle (expected names like {meta['items'][0]['file']})")
        sys.exit(1)
    (folder / "upscale" / "report.txt").write_text("\n".join(report) + ("\n" if report else ""), encoding="utf-8")
    flagged = sum(1 for r in report if ": ok" not in r)
    tail = f", {flagged} flagged (reasons in upscale/report.txt)" if flagged else ""
    print(f"{passed} of {matched} upscales went in{tail}")


def main():
    if len(sys.argv) < 4:
        print("FAIL usage: upscale.py bundle <folder> <factor> | take <zip or folder> <folder>")
        sys.exit(1)
    if sys.argv[1] == "bundle":
        bundle(Path(sys.argv[2]), int(sys.argv[3]), sys.argv[4] if len(sys.argv) > 4 else None)
    else:
        take(Path(sys.argv[2]), Path(sys.argv[3]))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
