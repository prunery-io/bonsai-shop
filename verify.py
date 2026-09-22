#!/usr/bin/env python3
"""verify: exercise install.py and hot-pocket.py against a throwaway claude home.

  python3 verify.py

windows: python verify.py, or py verify.py.

runs the same checks on every platform. nothing here touches your real ~/.claude; each
check points CLAUDE_HOME at a temp directory it deletes afterwards.
"""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

if sys.version_info < (3, 8):
    sys.exit("verify: needs python 3.8 or newer")

HERE = Path(__file__).resolve().parent
IS_WIN = os.name == "nt"
SCRIPTS = ["install.py", "verify.py", "skills/hot-pockets/hot-pocket.py",
           "skills/voice-loop/stitch/stitch.py", "skills/voice-loop/stitch/burst.py",
           "skills/flow-deck/assets/icon-tools.py"]

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

failures = []


def check(label, condition, detail=""):
    print(f"  {'PASS' if condition else 'FAIL'}  {label}{'  ' + detail if detail else ''}")
    if not condition:
        failures.append(label)


def install(home, *args):
    env = dict(os.environ, CLAUDE_HOME=str(home))
    return subprocess.run([sys.executable, str(HERE / "install.py"), *args],
                          capture_output=True, text=True, encoding="utf-8", env=env)


def fresh_home():
    home = Path(tempfile.mkdtemp(prefix="verify-claude-"))
    (home / "skills").mkdir()
    return home


def compiles():
    print("compile")
    r = subprocess.run([sys.executable, "-m", "py_compile", *[str(HERE / s) for s in SCRIPTS]],
                       capture_output=True, text=True)
    check("every script compiles", r.returncode == 0, r.stderr.strip())


def fresh_install(home):
    print("fresh install")
    r = install(home)
    check("exit 0", r.returncode == 0, r.stderr.strip())
    check("11 linked", "11 linked" in r.stdout, r.stdout.strip().splitlines()[-2:][0] if r.stdout else "")
    check(f"chose {'junction' if IS_WIN else 'symlink'} mode",
          ("junction mode" if IS_WIN else "symlink mode") in r.stdout)
    stance = home / "skills" / "stance" / "SKILL.md"
    check("reads through the link", stance.is_file() and "name: stance" in stance.read_text(encoding="utf-8"))
    check("commands linked whole", (home / "commands" / "p.md").is_file())
    check("output styles linked whole", (home / "output-styles" / "phone.md").is_file())


def idempotent(home):
    print("second run")
    r = install(home)
    check("exit 0", r.returncode == 0)
    check("nothing relinked", "0 linked, 11 already there, 0 skipped" in r.stdout,
          r.stdout.strip().splitlines()[-2] if r.stdout else "")


def refuses_to_clobber(home):
    print("a real folder in the way")
    stance = home / "skills" / "stance"
    if stance.is_symlink() or not stance.is_dir():
        stance.unlink()
    else:
        stance.rmdir()
    stance.mkdir()
    (stance / "mine.md").write_text("mine", encoding="utf-8")
    r = install(home)
    check("exit 1", r.returncode == 1)
    check("reported, not clobbered", "a real file or folder is already there" in r.stdout)
    check("the file survived", (stance / "mine.md").is_file())
    shutil.rmtree(stance)


def force_relink(home):
    print("a link pointing elsewhere")
    stance = home / "skills" / "stance"
    wrong = home / "commands"
    if IS_WIN:
        subprocess.run(["cmd", "/c", "mklink", "/J", str(stance), str(wrong)], capture_output=True)
    else:
        stance.symlink_to(wrong, target_is_directory=True)
    r = install(home)
    check("spotted without --force", "links elsewhere" in r.stdout)
    check("left alone without --force", r.returncode == 1)
    r = install(home, "--force")
    check("--force exit 0", r.returncode == 0)
    check("relinked", "relink" in r.stdout)
    check("points at the right place",
          "name: stance" in (stance / "SKILL.md").read_text(encoding="utf-8"))


def dry_run(home):
    print("dry run")
    stance = home / "skills" / "stance"
    if stance.is_symlink() or not stance.is_dir():
        stance.unlink()
    else:
        stance.rmdir()
    r = install(home, "--dry-run")
    check("says nothing was written", "nothing written" in r.stdout)
    check("and wrote nothing", not stance.exists() and not stance.is_symlink())


def hot_pocket_guards():
    print("hot-pocket guards")
    hp = HERE / "skills" / "hot-pockets" / "hot-pocket.py"
    r = subprocess.run([sys.executable, str(hp), "no-such-file.txt"],
                       capture_output=True, text=True, encoding="utf-8")
    check("exits non-zero with no input", r.returncode != 0)
    msg = (r.stderr or "").strip()
    check("names codex or the missing file", "codex" in msg or "no such file" in msg, msg)


def main():
    print(f"verify on {sys.platform}, python {sys.version.split()[0]}\n")
    compiles()
    home = fresh_home()
    try:
        fresh_install(home)
        idempotent(home)
        refuses_to_clobber(home)
        force_relink(home)
        dry_run(home)
    finally:
        shutil.rmtree(home, ignore_errors=True)
    hot_pocket_guards()

    print()
    if failures:
        print(f"{len(failures)} failed: {', '.join(failures)}")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
