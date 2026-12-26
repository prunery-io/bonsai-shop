"""Reading and writing files, and the one error every tool here reports."""
import contextlib
import fcntl
import json
import os
import re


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
    with open(partial, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(partial, path)


def write_json(path, value):
    write_text(path, json.dumps(value, indent=2, ensure_ascii=False))


@contextlib.contextmanager
def locked(folder):
    """One process at a time in a folder. The others wait."""
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, ".lock"), "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")


def script_json(value):
    """JSON that is safe inside a script tag."""
    return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c")
