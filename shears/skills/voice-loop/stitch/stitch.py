#!/usr/bin/env python3
"""stitch: run the voice-loop organic matter pass on a model that is not this session.

  python3 stitch.py --models
  python3 stitch.py --voice VOICE.md FILE [FILE ...]
  python3 stitch.py --model fable --voice VOICE.md --apply FILE [FILE ...]

windows: python stitch.py, or py stitch.py.

nothing is written over your files unless --apply is passed and the stitch runner's
mechanical guards pass. source review and the full stop-slop pass still run afterward.
"""
import argparse
from collections import Counter
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import burst

if sys.version_info < (3, 8):
    sys.exit("stitch: needs python 3.8 or newer")

HERE = Path(__file__).resolve().parent
IS_WIN = os.name == "nt"

if hasattr(sys.stdout, "reconfigure"):          # windows consoles are cp1252 by default
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

DASH = re.compile(r"[—–]")
TAIL = re.compile(r",\s+(?:so|which means|since)\s", re.I)
WRITER_NOTE = re.compile(
    r"\b(?:the )?docs? (?:this lesson|behind (?:this|the) lesson|don['’]t|do not|never) "
    r"|\bthis (?:lesson|page|doc) draws on\b|\bmy (?:call|judgment|judgement|guess)\b"
    r"|\btreat (?:that|this|it) as (?:my|a) |\bsources? (?:don['’]t|do not)\b", re.I)
FRONTMATTER = re.compile(r"\A---\r?\n.*?\r?\n---\r?\n", re.S)
CASCADE = re.compile(r", not |instead of |rather than ", re.I)
CONNECTIVES = ["so", "and", "which", "because", "since", "while", "but",
               "unless", "once", "until", "then"]
HARD_BANNED = (
    "load-bearing", "categorically", "mechanically required", "architectural arc",
    "architectural soul", "instantiation", "first-class", "domain-neutral",
    "framework primitive", "trolley-shaped", "honest framing", "smoking gun",
    "provenance", "extensible", "composable", "deferral", "delve",
    "rich tapestry", "a testament to", "in the realm of",
    "navigating the complexities", "it's worth noting that", "fast-paced world",
    "a symphony of", "underscores the importance", "pivotal role",
)
SOURCE_LOCKED_DETAIL = re.compile(
    r"\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|"
    r"\b\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?\b|"
    r"\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|first|"
    r"second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+"
    r"(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?|birthdays?)\b",
    re.I,
)


def die(msg):
    print(f"stitch: {msg}", file=sys.stderr)
    sys.exit(1)


def read(path):
    return Path(path).read_text(encoding="utf-8", errors="replace")


def hard_banned_hits(text):
    low = text.casefold()
    return [term for term in HARD_BANNED if term in low]


def introduced_detail_hits(before, after):
    old = Counter(m.group(0).casefold() for m in SOURCE_LOCKED_DETAIL.finditer(before))
    new = Counter(m.group(0).casefold() for m in SOURCE_LOCKED_DETAIL.finditer(after))
    return sorted(term for term, count in new.items() if count > old[term])


def load_models(conf):
    models, order = {}, []
    for line in read(conf).splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split("|")]
        while len(parts) < 4:
            parts.append("")
        alias, backend, slug, extra = parts[:4]
        models[alias] = (backend, slug, extra.split())
        order.append(alias)
    return models, order


def print_models(models, order):
    print(f"{'alias':<12} {'backend':<8} {'slug':<14} extra")
    for a in order:
        b, s, x = models[a]
        print(f"{a:<12} {b:<8} {s:<14} {' '.join(x)}")


def cli(name):
    """resolve a cli to an argv prefix. handles npm's .cmd shims on windows,
    which CreateProcess cannot launch directly."""
    exe = shutil.which(name)
    if not exe:
        return None
    if IS_WIN and Path(exe).suffix.lower() in (".cmd", ".bat"):
        return [os.environ.get("COMSPEC", "cmd.exe"), "/c", exe]
    return [exe]


def marker_for(path):
    """the path the model sees and echoes back. forward slashes everywhere so a
    windows backslash never has to survive a round trip through a model."""
    return Path(path).as_posix()


def split_fm(text):
    """(frontmatter, body). frontmatter is '' when the file has none."""
    m = FRONTMATTER.match(text)
    return (m.group(0), text[m.end():]) if m else ("", text)


def newline_of(path):
    """keep the file's existing line endings so a windows checkout does not churn.
    read the bytes, because read_text() has already translated them away."""
    try:
        return "\r\n" if b"\r\n" in Path(path).read_bytes() else "\n"
    except OSError:
        return "\n"


def make_batches(files, cap):
    """group files so no call has to reproduce more than `cap` body words."""
    if not cap:
        return [list(files)]
    out, cur, n = [], [], 0
    for f in files:
        w = len(split_fm(read(f))[1].split())
        if cur and n + w > cap:
            out.append(cur)
            cur, n = [], 0
        cur.append(f)
        n += w
    if cur:
        out.append(cur)
    return out


def build_payload(rules, voices, files):
    out = [read(rules)]
    if voices:
        out.append(
            "\n\n# the governing voice\n\n"
            "this is the rubric the copy ships against. it decides how the repairs sound and\n"
            "which stitches this voice favours. it does not change the pass itself.\n"
        )
        for v in voices:
            out.append(f"\n<<<VOICE {marker_for(v)}>>>\n{read(v)}\n<<<END VOICE {marker_for(v)}>>>\n")
    out.append("\n\n# the files\n\n")
    for f in files:
        out.append(f"<<<FILE {marker_for(f)}>>>\n{read(f)}\n<<<END {marker_for(f)}>>>\n\n")
    return "".join(out)


def run_backend(backend, slug, extra, payload_path, resp_path, run_dir):
    err_path = run_dir / "backend.err"
    if backend == "codex":
        pre = cli("codex")
        if not pre:
            die("codex cli not found. npm install -g @openai/codex")
        if subprocess.run(pre + ["login", "status"], capture_output=True).returncode != 0:
            die("codex not logged in. run: codex login")
        argv = pre + ["exec", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only",
                      "--color", "never", "-m", slug] + extra + ["-o", str(resp_path), "-"]
        cwd = None
    elif backend == "claude":
        pre = cli("claude")
        if not pre:
            die("claude cli not found")
        argv = pre + ["-p", "--model", slug] + extra + [
            "--system-prompt",
            "you are a copy editor. you return edited text and nothing else. you never use tools.",
            "--disallowed-tools", "Bash", "Read", "Write", "Edit", "Glob", "Grep",
            "WebFetch", "WebSearch", "Task",
        ]
        cwd = run_dir      # neutral cwd so the target repo's CLAUDE.md stays out of the pass
    else:
        die(f"unknown backend '{backend}'")

    with open(payload_path, "rb") as fin, open(err_path, "wb") as ferr:
        if backend == "claude":
            with open(resp_path, "wb") as fout:
                subprocess.run(argv, stdin=fin, stdout=fout, stderr=ferr, cwd=cwd)
        else:
            subprocess.run(argv, stdin=fin, stdout=subprocess.DEVNULL, stderr=ferr, cwd=cwd)
    return err_path


def split_and_gate(resp, files, outdir):
    blocks, dupes = {}, set()
    for m in re.finditer(r"^<<<FILE (.+?)>>>\n(.*?)\n?^<<<END \1>>>\s*$", resp, re.S | re.M):
        key, body = m.group(1).strip(), m.group(2)
        if key in blocks:
            dupes.add(key)
        blocks[key] = body

    failed, written = False, {}
    print(f"{'gate':<6} {'words':>13}  {'dash':>7}  file")
    for f in files:
        key = marker_for(f)
        body = blocks.get(key)
        if body is None:
            print(f"{'MISS':<6} {'-':>13}  {'-':>7}  {f}  (no block returned)")
            failed = True
            continue
        if key in dupes:
            print(f"{'DUPE':<6} {'-':>13}  {'-':>7}  {f}  (returned more than once)")
            failed = True
            continue

        orig = read(f)
        ofm, obody = split_fm(orig)
        # the model returns the body only; a model that returned frontmatter anyway loses it here
        _, body = split_fm(body)
        ow, nw = len(obody.split()), len(body.split())
        od, nd = len(DASH.findall(obody)), len(DASH.findall(body))
        bad = []
        if ow and nw < ow * 0.6:
            bad.append("truncated")
        if nd:
            bad.append(f"dashes {od}->{nd}")
        hard_hits = hard_banned_hits(body)
        if hard_hits:
            bad.append("hard bans: " + ", ".join(hard_hits))
        detail_hits = introduced_detail_hits(obody, body)
        if detail_hits:
            bad.append("new specifics: " + ", ".join(detail_hits))
        if obody.count("```") != body.count("```"):
            bad.append(f"fences {obody.count('```')}->{body.count('```')}")

        dest = burst.mirror_under(outdir, f)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if not body.endswith("\n"):
            body += "\n"
        with open(dest, "w", encoding="utf-8", newline=newline_of(f)) as fh:
            fh.write(ofm + body)
        written[str(f)] = dest

        # no join may create a sentence over the ceiling, even where the file already had some
        ob, nb = burst.over_ceiling(f), burst.over_ceiling(dest)
        old_long = {s for _, s in ob}
        made = [w for w, s in nb if s not in old_long]
        if made:
            bad.append(f"made {len(made)} sentence(s) over {burst.CEILING}w, longest {max(made)}w")

        # a join must not buy flow with a consequence tail; ", so" on every fact reads as talking down
        ot, nt = len(TAIL.findall(obody)), len(TAIL.findall(body))
        if nt > ot:
            bad.append(f'", so / which means / since" tails {ot}->{nt}')

        on, nn = len(WRITER_NOTE.findall(obody)), len(WRITER_NOTE.findall(body))
        if nn > on:
            bad.append(f"writer notes about sources {on}->{nn}")

        tag = "FAIL" if bad else "ok"
        if bad:
            failed = True
        note = ("  " + ", ".join(bad)) if bad else ""
        print(f"{tag:<6} {ow:>6}>{nw:<6}  {od:>3}>{nd:<3}  {f}{note}")

    for k in blocks:
        if k not in {marker_for(f) for f in files}:
            print(f"{'EXTRA':<6} {'-':>13}  {'-':>7}  {k}  (not in scope, ignored)")

    notes = re.search(r"^<<<NOTES>>>\n(.*?)\n?^<<<END NOTES>>>", resp, re.S | re.M)
    print("\nnotes from the model:")
    print(notes.group(1).rstrip() if notes else "  none returned.")
    return failed, written


def audit(written):
    if not written:
        return
    bodies = {dest: read(dest) for dest in written.values()}
    joined = "\n".join(bodies.values())

    print("\nconnective spread. no single word should carry more than about a fifth.")
    counts = [(w, len(re.findall(rf", {w} ", joined, re.I))) for w in CONNECTIVES]
    total = sum(n for _, n in counts)
    for w, n in counts:
        if n:
            share = f"{100 * n / total:.0f}%" if total else ""
            print(f"  {w:<9} {n:<4} {share}")
    if not total:
        print("  none")

    print(f"\nsentences over the {burst.CEILING} word ceiling. this should be empty.")
    long_hits = 0
    for dest in bodies:
        for words, sent in burst.over_ceiling(dest):
            head = sent if len(sent) <= 110 else sent[:107] + "..."
            print(f"  {words:>3}w  {dest.name}: {head}")
            long_hits += 1
    if not long_hits:
        print("  none")

    print("\ndashes and cascades in the output. both should be empty.")
    hits = 0
    for dest, body in bodies.items():
        for i, line in enumerate(body.splitlines(), 1):
            if DASH.search(line):
                print(f"  {dest}:{i}: {line.strip()[:100]}")
                hits += 1
    if not hits:
        print("  no dashes")
    hits = 0
    for dest, body in bodies.items():
        for i, line in enumerate(body.splitlines(), 1):
            if CASCADE.search(line):
                print(f"  {dest}:{i}: {line.strip()[:100]}")
                hits += 1
    if not hits:
        print("  no cascades")


def main():
    ap = argparse.ArgumentParser(
        prog="stitch", description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="*", help="the files in scope")
    ap.add_argument("-m", "--model", default="sol")
    ap.add_argument("-v", "--voice", action="append", default=[],
                    help="the governing VOICE.md or BRAND.md. repeatable")
    ap.add_argument("-r", "--rules", default=str(HERE / "rules.md"))
    ap.add_argument("-o", "--out-dir", default=None)
    ap.add_argument("--apply", action="store_true",
                    help="write the candidate over the originals if the runner's mechanical guards pass; final source and stop-slop review still required")
    ap.add_argument("--models", action="store_true", help="list the registry and exit")
    ap.add_argument("--batch", type=int, default=7000, metavar="WORDS",
                    help="max body words per model call. 0 sends everything in one call")
    ap.add_argument("--jobs", type=int, default=4, metavar="N",
                    help="how many batches to run at once")
    args = ap.parse_args()

    conf = HERE / "models.conf"
    models, order = load_models(conf)

    if args.models:
        print_models(models, order)
        return 0
    if not args.files:
        ap.print_help()
        return 2
    if args.model not in models:
        print(f"stitch: unknown model '{args.model}'. known:", file=sys.stderr)
        print_models(models, order)
        return 1

    rules = Path(args.rules)
    if not rules.is_file():
        die(f"rules file not found: {rules}")
    for f in args.files:
        if not Path(f).is_file():
            die(f"not a file: {f}")
    for v in args.voice:
        if not Path(v).is_file():
            die(f"voice file not found: {v}")

    backend, slug, extra = models[args.model]
    run_dir = Path(tempfile.mkdtemp(prefix="voicestitch-"))
    outdir = Path(args.out_dir) if args.out_dir else run_dir / "stitched"
    outdir.mkdir(parents=True, exist_ok=True)

    batches = make_batches(args.files, args.batch)
    print(f"stitch: {args.model} ({backend} {slug}) on {len(args.files)} file(s) "
          f"in {len(batches)} batch(es)", file=sys.stderr)

    def run_one(i, group):
        bdir = run_dir / f"batch{i:02d}"
        bdir.mkdir(parents=True, exist_ok=True)
        pp, rp = bdir / "payload.txt", bdir / "response.txt"
        payload = build_payload(rules, args.voice, group)
        with open(pp, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(payload)
        body_words = sum(len(split_fm(read(f))[1].split()) for f in group)
        print(f"  batch {i:>2}: {len(group)} file(s), {body_words} body words, "
              f"{len(payload.split())} sent", file=sys.stderr)
        err = run_backend(backend, slug, extra, pp, rp, bdir)
        return i, group, rp, err

    results = []
    if len(batches) == 1 or args.jobs <= 1:
        results = [run_one(i, g) for i, g in enumerate(batches, 1)]
    else:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=args.jobs) as pool:
            results = sorted(pool.map(lambda a: run_one(*a),
                                      list(enumerate(batches, 1))), key=lambda r: r[0])

    print()
    failed, written = False, {}
    for i, group, rp, err in results:
        if not rp.is_file() or rp.stat().st_size == 0:
            print(f"batch {i}: {args.model} returned nothing. backend stderr:", file=sys.stderr)
            if err.is_file():
                print("\n".join(read(err).splitlines()[-12:]), file=sys.stderr)
            failed = True
            continue
        f2, w2 = split_and_gate(read(rp), group, outdir)
        failed = failed or f2
        written.update(w2)
    resp_path = run_dir

    print("\nrhythm, before > after. burst has to go up.")
    burst.report(args.files, {str(k): v for k, v in written.items()})

    audit(written)

    print(f"\nrun dir:  {run_dir}")
    print(f"stitched: {outdir}")
    if failed:
        print(f"stitch guards FAILED. nothing applied. read the rows above and the raw response at {resp_path}")
        return 1

    if args.apply:
        for f in args.files:
            shutil.copyfile(written[str(f)], f)
        print(f"applied candidate to {len(args.files)} file(s) in place.")
        print("final source review, stop-slop, and deterministic gates are still required.")
    else:
        print("\ndiff before you take it:")
        for f in args.files:
            print(f'  git diff --no-index -- "{f}" "{written[str(f)]}"')
        print("re-run with --apply to write these over the originals.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
