#!/usr/bin/env python3
"""hot-pocket: pipe unreadable text in, get gpt's readable version out.

  python3 hot-pocket.py text.txt
  python3 hot-pocket.py < text.txt

windows: python hot-pocket.py, or py hot-pocket.py.

takes a file path or stdin, prints the rewrite on stdout, nothing else. prefer the path
form: powershell has no < redirection, so the stdin form is not portable. auth is codex's
chatgpt login, no api key involved.
"""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

if sys.version_info < (3, 8):
    sys.exit("hot-pocket: needs python 3.8 or newer")

HERE = Path(__file__).resolve().parent
RULES = HERE / "rules.md"
IS_WIN = os.name == "nt"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")


def cli(name):
    """resolve a cli to an argv prefix. handles npm's .cmd shims on windows, which
    CreateProcess cannot launch directly."""
    exe = shutil.which(name)
    if not exe:
        return None
    if IS_WIN and Path(exe).suffix.lower() in (".cmd", ".bat"):
        return [os.environ.get("COMSPEC", "cmd.exe"), "/c", exe]
    return [exe]


def main():
    codex = cli("codex")
    if not codex:
        sys.exit("codex cli not found. npm install -g @openai/codex")

    if subprocess.run(codex + ["login", "status"], capture_output=True).returncode != 0:
        sys.exit("codex not logged in. run: codex login")

    args = sys.argv[1:]
    if len(args) > 1:
        sys.exit("hot-pocket: one file at a time, or pipe on stdin")
    if args:
        src = Path(args[0])
        if not src.is_file():
            sys.exit(f"no such file: {src}")
        text = src.read_text(encoding="utf-8", errors="replace")
    else:
        text = sys.stdin.read()
    if not text.strip():
        sys.exit("nothing to rewrite")

    prompt = f"{RULES.read_text(encoding='utf-8')}\n\n{text}\n"

    out = Path(tempfile.mkdtemp(prefix="hotpocket-")) / "out.md"
    try:
        subprocess.run(
            codex + ["exec", "--ephemeral", "--skip-git-repo-check",
                     "--sandbox", "read-only", "--color", "never",
                     "-o", str(out), "-"],
            input=prompt, text=True, encoding="utf-8",
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        if not out.exists() or not out.stat().st_size:
            sys.exit("codex returned nothing")
        sys.stdout.write(out.read_text(encoding="utf-8"))
    finally:
        shutil.rmtree(out.parent, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
