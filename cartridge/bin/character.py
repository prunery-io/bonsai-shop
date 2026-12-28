"""turn drawn art into a character's battle sprites and icon in a pokeplatinum checkout. runs in the tools image.

usage: character.py <name> <art dir> <species dir> <icon palette file> <empty folder in the species dir>
the art dir holds front.png and back.png, plus icon.png if there is one. a sheet holds two poses side by
side, or one pose, on a transparent or flat background. front and back share one 15-colour palette, so
they always go in together. every new file is made in the empty folder first, and they replace the old ones
only once all of them are there. running it again after it was cut short finishes the job.
prints one summary line.
"""
import json
import os
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIDE = 80  # one battle pose
FLOOR = {"front": 2, "back": 0}  # clear rows under the feet; a back sprite runs off the bottom
CLEAR = (131, 189, 148)  # slot 0, never drawn
BACKGROUND = 120  # rgb distance from the corner colour that still counts as background
INK = 110  # r+g+b under this is outline
Image.MAX_IMAGE_PIXELS = 12_000_000  # pillow refuses twice this, before it unpacks a small file into gigabytes


class Bad(Exception):
    pass


def load(path):
    """(rgb, drawn mask) of a picture on a transparent or flat background."""
    try:
        a = np.array(Image.open(path).convert("RGBA")).astype(int)
    except (OSError, ValueError, Image.DecompressionBombError) as e:
        raise Bad(f"can't read {path.name} ({e})") from e
    rgb, alpha = a[..., :3], a[..., 3]
    if alpha.min() < 128:
        drawn = alpha >= 128
    else:
        corners = rgb[[0, 0, -1, -1], [0, -1, 0, -1]]
        if np.abs(corners - corners[0]).max() > 40:
            raise Bad(f"{path.name} needs a transparent or flat background | fix: flat magenta works best")
        drawn = np.sqrt(((rgb - corners[0]) ** 2).sum(-1)) > BACKGROUND
    if drawn.mean() < 0.01:
        raise Bad(f"{path.name} looks empty")
    return rgb, drawn


def bounds(masks):
    """the box that holds every pose, so the poses stay lined up with each other."""
    ys, xs = np.where(np.logical_or.reduce(masks))
    return ys.min(), ys.max() + 1, xs.min(), xs.max() + 1


def shrink(rgb, drawn, box, size):
    """scale a box down, each new pixel taking a colour its block really has. outlines win near-ties."""
    (y0, y1, x0, x1), (h, w) = box, size
    out, solid = np.zeros((h, w, 3), int), np.zeros((h, w), bool)
    ys, xs = np.linspace(y0, y1, h + 1).astype(int), np.linspace(x0, x1, w + 1).astype(int)
    for y in range(h):
        for x in range(w):
            block = np.s_[ys[y]:max(ys[y + 1], ys[y] + 1), xs[x]:max(xs[x + 1], xs[x] + 1)]
            mask = drawn[block]
            if mask.mean() < 0.5:
                continue
            px = rgb[block][mask]
            solid[y, x] = True
            ink = px.sum(1) < INK
            if ink.mean() > 0.42:
                continue
            px = px[~ink]
            out[y, x] = px[np.abs(px - np.median(px, 0)).sum(1).argmin()]
    return out, solid


def poses(path, floor):
    """the two 80x80 poses of a sheet; a single pose gets used for both."""
    rgb, drawn = load(path)
    half = rgb.shape[1] // 2
    cuts = [np.s_[:, :half], np.s_[:, -half:]] if rgb.shape[1] >= rgb.shape[0] * 1.5 else [np.s_[:, :]] * 2
    if not all(drawn[c].any() for c in cuts):
        raise Bad(f"{path.name} is wide but only one half is drawn | fix: two poses side by side, or one square picture")
    box = bounds([drawn[c] for c in cuts])
    h, w = box[1] - box[0], box[3] - box[2]
    scale = min((SIDE - 2) / h, (SIDE - 2) / w)
    size = max(round(h * scale), 1), max(round(w * scale), 1)
    top, left = SIDE - floor - size[0], (SIDE - size[1]) // 2
    out = []
    for c in cuts:
        small, solid = shrink(rgb[c], drawn[c], box, size)
        img, mask = np.zeros((SIDE, SIDE, 3), int), np.zeros((SIDE, SIDE), bool)
        img[top:top + size[0], left:left + size[1]] = small
        mask[top:top + size[0], left:left + size[1]] = solid
        out.append((img, mask))
    return out


def shared_palette(frames):
    """black plus 14 colours for every pose. seeds spread out first, so a small accent keeps its own."""
    px = np.concatenate([img[mask] for img, mask in frames])
    px = px[px.sum(1) > 0]
    if not len(px):
        return np.array([CLEAR] + [(0, 0, 0)] * 15)
    colours, uses = np.unique(px // 8 * 8, axis=0, return_counts=True)
    centres = [np.median(px, 0)]
    while len(centres) < 14:
        gap = np.min([((colours - c) ** 2).sum(1) for c in centres], 0)
        centres.append(colours[(gap * np.sqrt(uses)).argmax()])
    centres = np.array(centres, float)
    for _ in range(25):
        near = ((colours[:, None] - centres[None]) ** 2).sum(-1).argmin(1)
        for i in range(len(centres)):
            if (near == i).any():
                centres[i] = np.average(colours[near == i], axis=0, weights=uses[near == i])
    five_bit = np.round(centres / 255 * 31).astype(int) * 255 // 31  # what the ds can show
    return np.vstack([[CLEAR], [(0, 0, 0)], five_bit])


def indexed(img, mask, pal):
    """(palette slots, mean error) with slot 0 for whatever isn't drawn."""
    gap = ((img[:, :, None] - pal[None, None, 1:]) ** 2).sum(-1)
    return np.where(mask, gap.argmin(-1) + 1, 0).astype(np.uint8), gap.min(-1)[mask].mean()


def png(slots, pal):
    img = Image.fromarray(slots, "P")
    img.putpalette([int(v) for v in pal.reshape(-1)])
    return img


def make_icon(path, palette_file):
    """a 32x32 icon and its bob, in whichever of the game's three shared icon palettes fits best."""
    rgb, drawn = load(path)
    box = bounds([drawn])
    h, w = box[1] - box[0], box[3] - box[2]
    scale = min(25 / h, 30 / w)
    size = max(round(h * scale), 1), max(round(w * scale), 1)
    img, mask = np.zeros((32, 32, 3), int), np.zeros((32, 32), bool)
    spot = np.s_[29 - size[0]:29, (32 - size[1]) // 2:(32 - size[1]) // 2 + size[1]]
    img[spot], mask[spot] = shrink(rgb, drawn, box, size)
    rows = palette_file.read_text(encoding="utf-8").split("\n")[3:]
    shared = np.array([[int(v) for v in r.split()] for r in rows if r.strip()])
    fits = [(*indexed(img, mask, shared[b * 16:b * 16 + 16]), b) for b in range(3)]
    slots, _error, bank = min(fits, key=lambda f: f[1])
    sheet = np.zeros((64, 32), np.uint8)
    sheet[:32], sheet[33:] = slots, slots[:31]
    return png(sheet, shared[bank * 16:bank * 16 + 16]), bank


def swap(text, before, old, new):
    """replace one value in the file's own text, so its formatting stays as the project keeps it."""
    text, n = re.subn(f"({before}){old}", lambda m: m[1] + new, text)
    if n != 1:
        raise Bad("data.json isn't laid out the way cart knows | fix: check FIXES.md for the version cart was tested on")
    return text


def main():
    name, art, species, icon_palette = sys.argv[1], *map(Path, sys.argv[2:5])
    made = species / sys.argv[5]
    sides = {side: poses(art / f"{side}.png", floor) for side, floor in FLOOR.items()}
    pal = shared_palette([f for frames in sides.values() for f in frames])
    pictures = {}
    for side, frames in sides.items():
        sheet = png(np.hstack([indexed(img, mask, pal)[0] for img, mask in frames]), pal)
        # some characters only have one sex, so only the sheets it already has get replaced
        pictures.update({f: sheet for f in species.glob(f"*male_{side}.png")})
    if not pictures:
        raise Bad(f"{species.name} has no battle sprites to replace | fix: pick another character")

    text = (species / "data.json").read_text(encoding="utf-8")
    old = json.loads(text)["pokedex_data"]["en"]["name"]
    text = swap(text, r'"en": \{\s*"name": ', re.escape(json.dumps(old, ensure_ascii=False)), json.dumps(name))
    if (art / "icon.png").exists():
        pictures[species / "icon.png"], bank = make_icon(art / "icon.png", icon_palette)
        text = swap(text, '"icon_palette": ', r"\d+", str(bank))
    placing = json.loads((species / "sprite_data.json").read_text(encoding="utf-8"))
    for side in FLOOR:  # the new art already stands on its own floor
        placing[side]["y_offset"] = dict.fromkeys(placing[side]["y_offset"], 0)
    placing["front"]["addl_y_offset"] = 0
    colours = "JASC-PAL\r\n0100\r\n16\r\n" + "".join(f"{r} {g} {b}\r\n" for r, g, b in pal)

    for path, img in pictures.items():
        img.save(made / path.name, bits=4)
    for f in ("normal.pal", "shiny.pal"):
        (made / f).write_text(colours, newline="", encoding="utf-8")
    (made / "data.json").write_text(text, encoding="utf-8", newline="\n")
    (made / "sprite_data.json").write_text(json.dumps(placing, indent=4), encoding="utf-8", newline="\n")
    for f in sorted(made.iterdir()):
        os.replace(f, species / f.name)
    print(f"{old} is now {name}" + ("" if (art / "icon.png").exists() else ", still with its old menu icon"))


if __name__ == "__main__":
    try:
        main()
    except (Bad, KeyError, ValueError, OSError) as e:
        print("FAIL " + (str(e) if isinstance(e, Bad) else f"couldn't read this character's files ({e!r})"))
        sys.exit(1)
