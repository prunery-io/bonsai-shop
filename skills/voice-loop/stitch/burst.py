#!/usr/bin/env python3
"""sentence-rhythm numbers for the organic matter pass.

  python3 burst.py FILE [FILE ...]              one row per file
  python3 burst.py --vs DIR FILE [FILE ...]     the same, plus the delta against DIR

windows: python burst.py, or py burst.py.

burst is stdev over mean sentence length. it has to go UP. if it went down the pass
only joined, and the prose is now smoother and more machine-like than the draft.
chop is the share of short sentences following a short-ish one.

the instrument has a blind spot: it splits on punctuation, so a bulleted list whose
items have no full stops reads as one enormous sentence, and that phantom outlier
holds up the file's variance. the number is evidence, never the target. never edit to
move it.
"""
import os
import re
import sys
from pathlib import Path

FRONTMATTER = re.compile(r"^---\r?\n.*?\r?\n---\r?\n", re.S)
FENCE = re.compile(r"```.*?```", re.S)
HEADING = re.compile(r"^#+ .*$", re.M)


CEILING = 30


def sentences(path):
    """the prose sentences in a file.

    frontmatter, fenced code, headings and table rows are dropped, and every block
    level element is its own segment. without that last part a bulleted list whose
    items carry no full stop reads as one enormous sentence, and that phantom
    outlier holds up the whole file's variance.
    """
    try:
        text = Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    text = FRONTMATTER.sub("", text)
    text = FENCE.sub("", text)

    blocks, cur = [], []
    for line in text.splitlines():
        st = line.strip()
        if not st or HEADING.match(line) or st.startswith("|") or set(st) <= set("-*_ "):
            if cur:
                blocks.append(" ".join(cur))
                cur = []
            continue
        if re.match(r"^\s*([-*+]|\d+[.)])\s+", line) or re.match(r"^\s*>", line):
            if cur:
                blocks.append(" ".join(cur))
                cur = []
            cur.append(re.sub(r"^\s*([-*+]|\d+[.)])\s+", "", line).strip())
            continue
        cur.append(st)
    if cur:
        blocks.append(" ".join(cur))

    out = []
    for b in blocks:
        out += [x for x in re.split(r"(?<=[.!?])\s+", " ".join(b.split())) if x]
    return out


def over_ceiling(path, ceiling=CEILING):
    """[(words, sentence)] for every sentence past the ceiling, longest first."""
    hits = [(len(s.split()), s) for s in sentences(path) if len(s.split()) > ceiling]
    return sorted(hits, key=lambda x: -x[0])


def stats(path):
    """(chop, burst, mean, n, longest) for one file, or None if there is no prose in it."""
    sents = sentences(path)
    if not sents:
        return None
    lens = [len(s.split()) for s in sents]
    chop = sum(1 for i in range(1, len(lens)) if lens[i] <= 9 and lens[i - 1] <= 14)
    mean = sum(lens) / len(lens)
    sd = (sum((x - mean) ** 2 for x in lens) / len(lens)) ** 0.5
    return chop / len(sents), sd / mean, mean, len(sents), max(lens)


def mirror_under(root, path):
    """where a stitched file lands: the original path with its drive, leading
    separators, and any .. stripped, rebuilt under root."""
    p = Path(path)
    parts = [x for x in p.parts if x not in (p.anchor, os.sep, "/", "..", ".")]
    if p.drive:
        parts = [x for x in parts if x != p.drive]
    return Path(root).joinpath(*parts) if parts else Path(root) / p.name


def report(paths, pairs):
    """delta table. pairs maps str(original path) to the stitched file."""
    print(f"{'chop':>12}  {'burst':>14}  {'mean':>12}  {'longest':>11}  {'n':>5}  file")
    for path in paths:
        a = stats(path)
        if a is None:
            print(f"{'--':>12}  {'--':>14}  {'--':>12}  {'--':>11}  {'--':>5}  {path}  (no prose)")
            continue
        other = pairs.get(str(path))
        b = stats(other) if other else None
        if b is None:
            print(f"{a[0]:5.2f} {'  ?':>6}  {a[1]:5.2f} {'  ?':>8}  "
                  f"{a[2]:5.1f} {'  ?':>6}  {a[4]:4} {'  ?':>5}  {a[3]:5}  {path}  (no stitched pair)")
            continue
        thin = "  (thin, under 8 sentences)" if min(a[3], b[3]) < 8 else ""
        flag = thin if b[1] > a[1] else "   <-- burst went DOWN" + thin
        if b[4] > CEILING:
            flag += f"   <-- longest {b[4]}w, over the {CEILING}w ceiling"
        print(f"{a[0]:5.2f}>{b[0]:5.2f}  {a[1]:5.2f}>{b[1]:5.2f}  "
              f"{a[2]:5.1f}>{b[2]:5.1f}  {a[4]:4}>{b[4]:<4}  {b[3]:5}  {path}{flag}")


def plain(paths):
    print(f"{'chop':>5}  {'burst':>5}  {'mean':>5}  {'long':>5}  {'n':>5}  file")
    for path in paths:
        a = stats(path)
        if a is None:
            print(f"{'--':>5}  {'--':>5}  {'--':>5}  {'--':>5}  {'--':>5}  {path}  (no prose)")
            continue
        thin = "  (thin, under 8 sentences)" if a[3] < 8 else ""
        over = f"  ({len(over_ceiling(path))} over {CEILING}w)" if a[4] > CEILING else ""
        print(f"{a[0]:5.2f}  {a[1]:5.2f}  {a[2]:5.1f}  {a[4]:5}  {a[3]:5}  {path}{thin}{over}")


def main(argv):
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__.strip(), file=sys.stderr)
        return 2
    if argv[0] == "--vs":
        if len(argv) < 3:
            print(__doc__.strip(), file=sys.stderr)
            return 2
        root, paths = argv[1], argv[2:]
        pairs = {}
        for p in paths:
            for cand in (mirror_under(root, p), Path(root) / Path(p).name):
                if cand.is_file():
                    pairs[str(p)] = cand
                    break
        report(paths, pairs)
        return 0
    plain(argv)
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main(sys.argv[1:]))
