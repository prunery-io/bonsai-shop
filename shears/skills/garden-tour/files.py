"""Reading and writing files, and the one error every tool here reports."""
import contextlib
import json
import os
import re
import sys
import time

try:
    import fcntl
except ImportError:  # Windows has its own
    fcntl = None
    import msvcrt


LOCK_RETRY_SECONDS = 0.1
REPLACE_TRIES = 20
ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")


class SpecError(Exception):
    """Something the person who wrote the spec, brand or command can fix."""


def read_text(path):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError as error:
        raise SpecError(f"can't read {path}: {error.strerror}")


def read_json(path):
    try:
        return json.loads(read_text(path))
    except json.JSONDecodeError as error:
        raise SpecError(f"{path} is not valid JSON: {error}")


def asset(name):
    return read_text(os.path.join(ASSETS, name))


def asset_json(name):
    return read_json(os.path.join(ASSETS, name))


def write_text(path, text):
    """Replace the file in one step, so nobody reads half of it."""
    partial = f"{path}.{os.getpid()}.part"
    with open(partial, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    move_over(partial, path)


def move_over(partial, path):
    """Windows refuses while something else has the old file open, which passes in a moment."""
    for tries_left in reversed(range(REPLACE_TRIES)):
        try:
            os.replace(partial, path)
            return
        except PermissionError:
            if not tries_left:
                raise
            time.sleep(LOCK_RETRY_SECONDS)


def write_json(path, value):
    write_text(path, json.dumps(value, indent=2, ensure_ascii=False))


@contextlib.contextmanager
def locked(folder):
    """One process at a time in a folder. The others wait."""
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, ".lock"), "a+b") as lock:
        take_lock(lock)
        try:
            yield
        finally:
            free_lock(lock)


def take_lock(lock):
    if fcntl:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return
    while True:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            return
        except OSError:
            time.sleep(LOCK_RETRY_SECONDS)


def free_lock(lock):
    if fcntl:
        fcntl.flock(lock, fcntl.LOCK_UN)
        return
    lock.seek(0)
    msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


def speak_utf8():
    """Windows prints in its own old alphabet unless it's told not to."""
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")


def script_json(value):
    """JSON that is safe inside a script tag."""
    return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c")
