#!/usr/bin/env python3
"""install: link this repo's skills, commands, and output styles into ~/.claude.

  python3 install.py           link everything, skip anything already there
  python3 install.py --force   also replace links that point somewhere else
  python3 install.py --dry-run say what would happen, touch nothing

windows: python install.py, or py install.py.

a link means a `git pull` here lands everywhere at once. on macos and linux those are
symlinks. on windows they are directory junctions, which need no developer mode and no
admin shell, unlike symlinks.
"""
import argparse
import os
import subprocess
import sys
from pathlib import Path

if sys.version_info < (3, 8):
    sys.exit("install: needs python 3.8 or newer")

HERE = Path(__file__).resolve().parent
IS_WIN = os.name == "nt"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

CLAUDE = Path(os.environ.get("CLAUDE_HOME", Path.home() / ".claude"))


def link_targets():
    """(source, destination) for everything this repo installs.

    skills land one folder at a time because ~/.claude/skills also holds folders claude
    manages itself. commands and output-styles are linked whole, since a per-file link
    needs a privilege windows does not grant an ordinary shell."""
    pairs = [(d, CLAUDE / "skills" / d.name)
             for d in sorted((HERE / "skills").iterdir()) if d.is_dir()]
    for name in ("commands", "output-styles"):
        pairs.append((HERE / name, CLAUDE / name))
    return pairs


def link_target(path):
    """where path points, for the report, or None when it is not a link. a windows
    junction is not a symlink and answers False to is_symlink, but it does answer
    readlink."""
    try:
        return os.readlink(path)
    except OSError:
        return None


def same_place(a, b):
    """realpath walks symlinks and junctions alike, and normalises the long-path prefix
    windows puts on a junction target."""
    return os.path.realpath(a) == os.path.realpath(b)


def make_link(src, dest):
    if not IS_WIN:
        dest.symlink_to(src, target_is_directory=True)
        return
    try:
        dest.symlink_to(src, target_is_directory=True)
    except OSError:
        subprocess.run(["cmd", "/c", "mklink", "/J", str(dest), str(src)],
                       check=True, capture_output=True)


def plan_one(src, dest, force):
    """(verb, detail) for one pair. verb drives both the report and the action."""
    if not dest.exists() and not dest.is_symlink():
        return "link", ""
    current = link_target(dest)
    if current is not None and same_place(dest, src):
        return "ok", "already linked"
    if current is not None:
        if force:
            return "relink", f"was -> {current}"
        return "skip", f"links elsewhere -> {current} (--force to replace)"
    return "skip", "a real file or folder is already there"


def apply(verb, src, dest):
    if verb == "relink":
        if dest.is_symlink() or not dest.is_dir():
            dest.unlink()
        else:
            dest.rmdir()
    dest.parent.mkdir(parents=True, exist_ok=True)
    make_link(src, dest)


def main():
    ap = argparse.ArgumentParser(prog="install")
    ap.add_argument("--force", action="store_true",
                    help="replace links that point somewhere else")
    ap.add_argument("--dry-run", action="store_true", help="report only")
    args = ap.parse_args()

    if not CLAUDE.is_dir():
        sys.exit(f"install: no claude home at {CLAUDE}. is claude code installed?")

    counts = {"link": 0, "relink": 0, "ok": 0, "skip": 0}
    for src, dest in link_targets():
        verb, detail = plan_one(src, dest, args.force)
        counts[verb] += 1
        if verb in ("link", "relink") and not args.dry_run:
            apply(verb, src, dest)
        shown = dest.relative_to(CLAUDE.parent) if CLAUDE.parent in dest.parents else dest
        print(f"{verb:<7} {str(shown):<34} {detail}")

    mode = "junction" if IS_WIN else "symlink"
    tail = " (dry run, nothing written)" if args.dry_run else ""
    print(f"\n{counts['link'] + counts['relink']} linked, {counts['ok']} already there, "
          f"{counts['skip']} skipped. {mode} mode.{tail}")
    print("skills load next session. commands and styles are immediate.")
    return 1 if counts["skip"] else 0


if __name__ == "__main__":
    sys.exit(main())
