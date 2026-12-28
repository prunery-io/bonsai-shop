"""lay pictures out on one sheet. runs in the tools image.

usage: sheet.py <folder> <out.png> [labels] [distinct] [across=<n>]
the folder holds the pictures as 0000.png, 0001.png... and labels.json with a name for each.
distinct leaves out pictures of one flat colour and any that look the same as one already on the sheet.
prints one summary line.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

GAP, BIGGEST, WIDEST = 6, 480, 2000  # pixels between pictures, the longest side of one, and of a whole row
BACK, INK = (24, 26, 34), (236, 236, 240)
SAME = 0.003  # share of a picture that has to change before it counts as a different one
MARK = "cart sheet"  # in the file, so cart knows a sheet from somebody's picture before it writes over one


def small(img):
    """the picture in blocks of about 4 pixels, which hides noise and keeps a sprite that moved."""
    return np.array(img.resize((max(img.width // 4, 1), max(img.height // 4, 1)), Image.Resampling.BOX)).astype(int)


def same(a, b):
    return a.shape == b.shape and (np.abs(a - b).max(-1) > 24).mean() < SAME


def main():
    folder, out, options = Path(sys.argv[1]), sys.argv[2], sys.argv[3:]
    names = json.loads((folder / "labels.json").read_text(encoding="utf-8"))
    pictures, seen = [], []
    for i, name in enumerate(names):
        try:
            img = Image.open(folder / f"{i:04}.png").convert("RGBA")
        except (OSError, ValueError, Image.DecompressionBombError):
            print(f"FAIL {name} isn't a picture cart can read")
            sys.exit(1)
        flat = Image.new("RGBA", img.size, (*BACK, 255))
        flat.alpha_composite(img)
        img = flat.convert("RGB")
        if "distinct" in options:
            view = small(img)
            if all(low == high for low, high in img.getextrema()) or any(same(view, v) for v in seen):
                continue
            seen.append(view)
        img.thumbnail((BIGGEST, BIGGEST))
        pictures.append((name, img))
    if not pictures:
        print("FAIL every picture is blank")
        sys.exit(1)
    w, h = max(p.width for _n, p in pictures), max(p.height for _n, p in pictures)
    font = ImageFont.load_default(14)
    line = 20 if "labels" in options else 0
    across = next((int(o[7:]) for o in options if o.startswith("across=")), 0)
    # about as wide as it is tall, unless they asked for a number
    across = across or max(1, min(round((len(pictures) * (h + line) / w) ** 0.5), WIDEST // (w + GAP)))
    across = min(across, len(pictures))
    rows = -(-len(pictures) // across)
    sheet = Image.new("RGB", (across * (w + GAP) + GAP, rows * (h + line + GAP) + GAP), BACK)
    pen = ImageDraw.Draw(sheet)
    for i, (name, img) in enumerate(pictures):
        x, y = GAP + i % across * (w + GAP), GAP + i // across * (h + line + GAP)
        sheet.paste(img, (x + (w - img.width) // 2, y))
        if line:
            while len(name) > 4 and pen.textlength(name, font) > w:
                name = name[:-4] + "..."
            pen.text((x + (w - pen.textlength(name, font)) // 2, y + img.height + 1), name, INK, font)
    note = PngImagePlugin.PngInfo()
    note.add_text("Software", MARK)
    sheet.save(out, pnginfo=note)
    left_out = len(names) - len(pictures)
    print(f"{len(pictures)} picture{'s' if len(pictures) != 1 else ''}, {across} across"
          + (f" ({left_out} blank or repeated left out)" if left_out else ""))


if __name__ == "__main__":
    main()
