"""end-to-end check of `cart play --headless` and the commands that drive it. runs on the host, opens no window.

usage: python3 tests/headless/check.py      (needs the ds toolchain and core from cart setup)

it builds a small ds game that writes what it sees to a fixed spot in memory: where the square is, where the
pen is, how many frames had the pen down and how many frames it has run. it plays in a cartridge home of its
own, made for the test, so the player's saves and session are never touched. it checks:
  tap      the pen lands on the exact pixel, for exactly the frames asked
  frames   right:<n>f moves the square by exactly n steps, and the same presses from a save look the same
  steps    one press line with pictures, a tap, a save and a load; a bad step stops it before the first press
  time     the game keeps real time between commands, stands still when paused and then costs no cpu
  saves    states and in-game saves stay apart from the game window's, which are only read
  homes    two cartridge homes play at once, and stopping one leaves the other
  beside   a game window in the same home (a stand-in, nothing opens) is never spoken to unless --window asks:
           not by a play, a press, a crash or a second stop. both can be busy at once
  ends     stop ends a stuck emulator, a killed one or a stale session gets a FAIL line, one that lost its
           record is still found, and a session nobody can reach any more ends itself
  trouble  a full disk, a save that's half there and a copy that was cut short, on made-up saves. a crashing
           core is set up to end quietly (only read back: a real crash would open a system dialog)
  window   the stick moves `cart tap` makes in a game window land on the right pixel in the same core
  colours  frames in each of libretro's three pixel formats come out right
the pixel and frame checks each run a control that has to fail.
"""
import array
import contextlib
import hashlib
import importlib.machinery
import importlib.util
import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REAL_HOME = Path(os.environ.get("CARTRIDGE_HOME", Path.home() / ".cartridge"))
PROBE = "02300000"  # high in main memory, where a game this small never reaches
FIELDS = ("mark", "x", "pen_x", "pen_y", "pen_frames", "frames")
failures = []


def cart(home, *args, stdin=None):
    r = subprocess.run([sys.executable, "-B", str(ROOT / "bin" / "cart"), *map(str, args)], capture_output=True, text=True,
                       check=False, env={**os.environ, "CARTRIDGE_HOME": str(home)}, input=stdin)
    return (r.stdout.strip().splitlines() or [r.stderr.strip()[-300:]])[-1]


def check(name, good, detail=""):
    print(f"{name}: {'ok' if good else 'FAILED'}{' (' + str(detail) + ')' if detail and not good else ''}")
    if not good:
        failures.append(name)


def load(name, path):
    loader = importlib.machinery.SourceFileLoader(name, str(path))
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader(name, loader))
    loader.exec_module(module)
    return module


def make_home(folder):
    """a cartridge home that borrows the installed cores and nothing else."""
    folder.mkdir()
    (folder / "cores").symlink_to(REAL_HOME / "cores")
    (folder / "cores.lock").write_bytes((REAL_HOME / "cores.lock").read_bytes())
    return folder


def make_game(home, work):
    print(cart(home, "new", "ds", "probe", work))
    src = work / "probe" / "source" / "main.c"
    text = src.read_text()
    text = text.replace("int main(void)\n{", f"#define probe ((volatile int *)0x{PROBE})\n\nint main(void)\n{{\n"
                        "    for (int i = 1; i < 6; i++) probe[i] = 0;\n    probe[0] = 0x50524F42;", 1)
    text = text.replace("int held = keysHeld();", "int held = keysHeld();\n        touchPosition pen;\n"
                        "        if (held & KEY_TOUCH) { touchRead(&pen); probe[2] = pen.px; probe[3] = pen.py; probe[4]++; }\n"
                        "        probe[5]++;", 1)
    src.write_text(text.replace("        dmaFillHalfWords", "        probe[1] = x;\n        dmaFillHalfWords", 1))
    line = cart(home, "build", work / "probe")
    if not line.startswith("built"):
        raise RuntimeError(line)
    return work / "probe" / "game.nds"


def look_at(home):
    raw = bytes.fromhex("".join(cart(home, "peek", PROBE, 24).split()[1:]))
    return types.SimpleNamespace(**dict(zip(FIELDS, array.array("i", raw))))


def session(home):
    return json.loads((home / "headless" / "session.json").read_text())


def running(pid):
    r = subprocess.run(["ps", "-p", str(pid), "-o", "stat="], capture_output=True, text=True, check=False)
    return bool(r.stdout.strip()) and not r.stdout.strip().startswith("Z")


def gone(pid, seconds):
    end = time.monotonic() + seconds
    while running(pid) and time.monotonic() < end:
        time.sleep(0.1)
    return not running(pid)


def cpu_seconds(pid):
    t = subprocess.run(["ps", "-p", str(pid), "-o", "time="], capture_output=True, text=True, check=False).stdout.strip()
    total = 0.0
    for part in t.replace("-", ":").split(":"):
        total = total * 60 + float(part)
    return total


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def play(home, game):
    line = cart(home, "play", "--headless", game)
    if not line.startswith("playing"):
        raise RuntimeError(line)
    cart(home, "press", "wait:30f")
    return session(home)["pid"]


def input_checks(home, work):
    check("start", look_at(home).mark == 0x50524F42, "the game isn't running")
    for x, y in ((128, 96), (1, 1), (255, 191), (37, 150)):
        before = look_at(home).pen_frames
        cart(home, "tap", x, f"{y}:3f")
        p = look_at(home)
        check(f"tap {x} {y}", (p.pen_x, p.pen_y, p.pen_frames - before) == (x, y, 3), (p.pen_x, p.pen_y, p.pen_frames - before))
    check("tap control", (p.pen_x, p.pen_y) != (38, 150), "a pixel off went unseen")
    cart(home, "tap", 60, "70:200")
    after = look_at(home)
    check("tap in ms", (after.pen_x, after.pen_y) == (60, 70) and 11 <= after.pen_frames - p.pen_frames <= 13, after)
    check("tap off the screen", cart(home, "tap", 256, 10).startswith("FAIL"))

    cart(home, "press", "start:1f")
    x = look_at(home).x
    cart(home, "press", "right:10f")
    check("frames", look_at(home).x == x + 20, look_at(home).x - x)
    check("frames control", look_at(home).x != x + 22, "an extra step went unseen")

    looks = []
    cart(home, "save")
    for i in (1, 2):
        cart(home, "load")
        cart(home, "press", "right:7f", "down:5f", "look", "--to", work / f"same{i}")
        looks.append(digest(work / f"same{i}" / "001.png"))
    check("frames repeat", looks[0] == looks[1], "the same presses from the same save drew something else")
    cart(home, "press", "left:1f", "look", "--to", work / "same2")
    check("frames repeat control", digest(work / "same2" / "002.png") != looks[0], "a moved square looks the same")


def odd_input_checks(home):
    check("peek a negative count", cart(home, "peek", PROBE, -1) == PROBE)
    line = cart(home, "poke", PROBE, "42\nQUIT")
    check("poke a line break", line.startswith("FAIL a command can't") and look_at(home).mark == 0x50524F42, line)


def step_checks(home):
    looks = home / "headless" / "looks"
    line = cart(home, "press", "start:1f", "look:start", "save", "right:9f", "tap:20,30:2f", "look", "load", "look:back")
    names = sorted(f.name for f in looks.iterdir())
    check("steps", names == ["001-start.png", "002.png", "003-back.png"] and "3 pictures" in line, (names, line))
    check("steps save and load", digest(looks / "001-start.png") != digest(looks / "002.png")
          and look_at(home).pen_x != 20, "load didn't go back")
    line = cart(home, "press", "-", stdin="start:1f  # back to the middle\n\nright:2f look\n")
    check("steps from a file", [f.name for f in looks.iterdir()] == ["001.png"], line)
    x = look_at(home).x
    line = cart(home, "press", "right:4f", "jump")
    check("steps bad word", line.startswith("FAIL unknown button jump") and look_at(home).x == x, line)


def time_checks(home, pid):
    cart(home, "press", "a")
    a, t = look_at(home).frames, time.monotonic()
    time.sleep(2)
    rate = (look_at(home).frames - a) / (time.monotonic() - t)
    check("time running", 50 < rate < 70, f"{rate:.0f} frames a second")
    check("time look", cart(home, "look", "--check").startswith("drawing"))
    cart(home, "pause")
    a, spent = look_at(home).frames, cpu_seconds(pid)
    time.sleep(3)
    check("time paused", look_at(home).frames == a, "it moved")
    check("time paused cpu", cpu_seconds(pid) - spent < 0.1, f"{cpu_seconds(pid) - spent:.2f}s of cpu in 3s")
    check("time look paused", "it's paused" in [cart(home, "look", "--check") for _ in range(2)][1])
    cart(home, "pause")
    cart(home, "reset")
    check("reset", look_at(home).frames < 60, look_at(home).frames)


def save_checks(home, game):
    name = game.stem
    mine = home / "headless" / "states" / "melonDS DS" / f"{name}.state"
    theirs = home / "states" / "melonDS DS" / f"{name}.state"
    check("saves apart", mine.exists() and not theirs.exists(), "a headless save landed with the player's")
    theirs.parent.mkdir(parents=True)
    mine.rename(theirs)
    before = digest(theirs)
    check("saves borrowed", "from the game window" in cart(home, "load"))
    cart(home, "save")
    check("saves own first", cart(home, "load") == "loaded")
    check("saves left alone", digest(theirs) == before, "the player's save changed")
    mine.unlink()
    theirs.unlink()
    check("saves none", cart(home, "load").startswith("FAIL there's no save"))


def in_game_save_checks(home, headless):
    """the in-game save path, with a made-up core that hands over 32 bytes of save memory."""
    import ctypes
    theirs, mine = home / "theirs.srm", home / "mine.srm"
    theirs.write_bytes(b"player".ljust(32, b"."))
    memory = ctypes.create_string_buffer(32)
    s = headless.Session.__new__(headless.Session)
    s.core = types.SimpleNamespace(save_ram=lambda: (ctypes.addressof(memory), 32))
    s.in_game = mine
    s.kept = s.seen = b""
    s.load_in_game(theirs)
    s.keep_in_game()
    check("in-game save read", memory.raw.startswith(b"player") and not mine.exists())
    memory.value = b"headless"
    s.keep_in_game()
    check("in-game save apart", mine.read_bytes().startswith(b"headless") and theirs.read_bytes().startswith(b"player"))


def ending_checks(home, other, game, pid):
    second = play(other, game)
    check("homes", running(pid) and running(second) and pid != second)
    cart(home, "press", "right:5f")
    check("homes apart", look_at(home).x != look_at(other).x, "a press reached both")
    cart(home, "stop")
    check("homes stop one", gone(pid, 1) and running(second))
    os.kill(second, signal.SIGSTOP)
    check("ends when stuck", cart(other, "stop") == "stopped" and gone(second, 2))

    pid = play(home, game)
    os.kill(pid, signal.SIGKILL)
    gone(pid, 5)
    line = cart(home, "look")
    check("ends after a crash", line.startswith("FAIL the emulator isn't running") and "cart play --headless" in line, line)
    cart(home, "stop")
    line = cart(home, "press", "a")
    check("ends with nothing running", line.startswith("FAIL nothing is running"), line)

    (home / "headless" / "session.json").write_text(json.dumps({"pid": os.getpid(), "headless": True, "console": "ds", "name": "x", "rom": "x"}))
    check("ends stale", cart(home, "stop") == "stopped" and running(os.getpid()))

    first, pid = play(home, game), play(home, game)
    check("ends when replaced", gone(first, 1) and running(pid))
    (home / "headless" / "session.json").unlink()
    first, pid = pid, play(home, game)
    check("ends without its record", gone(first, 1) and running(pid))
    (home / "headless" / "cmd.fifo").unlink()
    check("ends when unreachable", gone(pid, 12), "still running with no way to reach it")
    cart(home, "stop")


STAND_IN = """import sys, time
pipe, replies, heard = open(sys.argv[1], "r+b", buffering=0), *sys.argv[2:4]
while True:
    line = pipe.readline().decode()
    open(heard, "a").write(line)
    if line == "VERSION\\n":
        open(replies, "a").write("1.0\\n")
"""


def beside_checks(kit, home, work, game):
    """a stand-in for the game window: a process cart takes for retroarch, that notes every command it gets."""
    script, heard = work / "retroarch-stand-in.py", work / "heard.txt"
    script.write_text(STAND_IN)
    heard.touch()
    os.mkfifo(home / "cmd.fifo")
    (home / "replies.txt").touch()
    window = subprocess.Popen([sys.executable, str(script), str(home / "cmd.fifo"), str(home / "replies.txt"), str(heard)])
    record = json.dumps({"pid": window.pid, "cmd_port": 1, "pad_port": 1, "console": "ds", "name": "theirs", "rom": "theirs.nds"})
    (home / "session.json").write_text(record)
    quiet = lambda: window.poll() is None and heard.read_text() == "" and (home / "session.json").read_text() == record
    try:
        line = cart(home, "play", "--headless", game)
        pid = session(home)["pid"]
        check("beside play", quiet() and "stays as it is" in line, line)
        x = look_at(home).x
        for args in (("press", "right:3f", "look"), ("save",), ("load",), ("look",), ("find", "start"), ("freeze", f"0x{PROBE}", 5),
                     ("freeze", "off"), ("reset",)):
            line = cart(home, *args)
            check(f"beside {args[0]}", quiet() and not line.startswith("FAIL"), line)
            if args[0] == "press":
                check("beside press lands", look_at(home).x != x)
        pid = session(home)["pid"]

        busy = subprocess.Popen([sys.executable, "-B", str(ROOT / "bin" / "cart"), "listen", "3", str(work / "a.wav")],
                                stdout=subprocess.PIPE, text=True, env={**os.environ, "CARTRIDGE_HOME": str(home)})
        time.sleep(1)
        line = cart(home, "listen", 1, work / "b.wav")
        check("beside two recordings", line.startswith("FAIL a recording is already going") and not (work / "b.wav").exists(), line)
        check("beside recording", busy.communicate()[0].startswith("recorded 3s") and (work / "a.wav").stat().st_size > 300_000)

        (home / "headless" / "session.lock").touch()
        import fcntl
        with open(home / "headless" / "session.lock") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            check("beside one at a time", "is still using the emulator" in cart(home, "press", "a"))
            line = cart(home, "pause", "--window")
        check("beside both busy", line == "paused" and heard.read_text() == "PAUSE_TOGGLE\n", line)
        (home / "session.json").write_text(record)
        heard.write_text("")

        os.kill(pid, signal.SIGKILL)
        gone(pid, 5)
        lines = [cart(home, *a) for a in (("press", "a"), ("press", "a"), ("load",))]
        check("beside after a crash", quiet() and all(x.startswith("FAIL the emulator isn't") for x in lines), lines)
        line = cart(home, "play", "--headless", work / "nothing.nds")
        check("beside a failed play", quiet() and line.startswith("FAIL") and cart(home, "press", "a").startswith("FAIL"), line)
        said = []
        kit.launch, kit.say = lambda *_a, **_k: None, said.append
        kit.cmd_play([str(game)])
        check("beside a window opening", "commands still go to the game with no window" in said[0], said)
        lines = [cart(home, "stop"), cart(home, "stop", "--headless")]
        check("beside stop", quiet() and all(x.startswith("stopped the game with no window") for x in lines), lines)
        check("beside both flags", cart(home, "stop", "--headless", "--window").startswith("FAIL") and quiet())
        check("beside control", cart(home, "pause") == "paused" and not quiet(), "a command to the window went unseen")
    finally:
        window.kill()
        window.wait()


def trouble_checks(headless, work):
    import ctypes
    memory = ctypes.create_string_buffer(b"new", 32)
    folder = work / "trouble"
    folder.mkdir()
    s = headless.Session.__new__(headless.Session)
    s.core, s.in_game = types.SimpleNamespace(save_ram=lambda: (ctypes.addressof(memory), 32)), folder / "a.srm"
    s.kept = s.seen = b""
    s.keep_in_game(settled=True)
    check("trouble waits for a save to settle", not s.in_game.exists())
    s.keep_in_game(settled=True)
    check("trouble keeps a settled save", s.in_game.read_bytes() == memory.raw)
    real, memory.value = headless.os.fsync, b"newer"

    def full(_fd):
        raise OSError(28, "No space left on device")
    headless.os.fsync = full
    try:
        said = s.keep_in_game()
    finally:
        headless.os.fsync = real
    check("trouble full disk", said == "No space left on device" and s.in_game.read_bytes().startswith(b"new\0")
          and [f.name for f in folder.iterdir()] == ["a.srm"], said)
    check("trouble tries again", s.keep_in_game() is None and s.in_game.read_bytes().startswith(b"newer"))

    theirs, mine = folder / "theirs", folder / "mine"
    (theirs / "SAVE1").mkdir(parents=True)
    (theirs / "SAVE1" / "data").write_bytes(b"whole")
    (mine / "SAVE1.part").mkdir(parents=True)
    headless.borrow(theirs, mine)
    check("trouble cut short copy", (mine / "SAVE1" / "data").read_bytes() == b"whole" and not (mine / "SAVE1.part").exists())
    core = headless.Core.__new__(headless.Core)
    try:
        core.load_state(b"RASTATE\1MEM \xff\0\0\0" + b"x" * 20)
        said = "it went in"
    except headless.Refused as e:
        said = str(e)
    check("trouble half a state", said == "that save is only half written", said)

    code = ("import ctypes as C, faulthandler, signal, sys; sys.path.insert(0, sys.argv[1]); import headless; headless.end_quietly();"
            "faulthandler.disable(); libc = C.CDLL(None); libc.signal.argtypes = [C.c_int, C.c_void_p]; libc.signal.restype = C.c_void_p;"
            "print(libc.signal(signal.SIGSEGV, None) == C.cast(libc._exit, C.c_void_p).value)")
    r = subprocess.run([sys.executable, "-B", "-c", code, str(ROOT / "bin")], capture_output=True, text=True, check=False)
    check("trouble quiet crash", r.stdout.strip() == "True", r.stdout + r.stderr)


@contextlib.contextmanager
def hush():
    """keep the core's own log lines off the test's output."""
    sys.stdout.flush()
    out, quiet = os.dup(1), os.open(os.devnull, os.O_WRONLY)
    os.dup2(quiet, 1)
    try:
        yield
    finally:
        sys.stdout.flush()
        os.dup2(out, 1)


def window_checks(kit, headless, home, game):
    """`cart tap` in a game window, against the same core: packets arrive the way retroarch takes them, one a frame."""
    options = {**headless.read_options(home / "core-options.cfg"), b"melonds_render_mode": b"software"}
    (home / "window").mkdir()
    with hush():
        core = headless.Core(kit.core_file("melondsds"), home / "system", home / "window", options)
        core.load_game(game)
        core.boot()
        core.run(60)
    packets = []

    def frames(n):
        for _ in range(n):
            if packets:
                device, index, button, state = packets.pop(0)
                if device == 5:
                    core.stick[index, button] = state
                else:
                    core.mask = core.mask & ~(1 << button) | bool(state) << button
            core.run(1)
    kit.pad = lambda _s, button, state, device=1, index=0: packets.append((device, index, button, state))
    kit.advance = lambda _s, n: frames(n)
    kit.hold_still = lambda s: s.update(paused=True)
    kit.resume = lambda s: s.update(paused=False)
    kit.time = types.SimpleNamespace(sleep=lambda t: frames(round(t * 60)))
    for paused in (False, True):
        for x, y in ((128, 96), (1, 1), (254, 190), (37, 150), (200, 20)):
            with hush():
                kit.hold({"paused": paused}, (), True, 3, (x, y))
            at, _left = core.memory(int(PROBE, 16))
            p = array.array("i", headless.C.string_at(at, 24))
            check(f"window tap {x} {y}{' paused' if paused else ''}", tuple(p[2:4]) == (x, y), tuple(p[2:4]))


def colour_checks(headless):
    red, green, blue, white = b"\xff\0\0", b"\0\xff\0", b"\0\0\xff", b"\xff\xff\xff"
    want = red + green + blue + white
    wide = array.array("I", [0xFF0000, 0x00FF00, 0, 0x0000FF, 0xFFFFFF, 0]).tobytes()  # 2x2, a spare pixel a row
    check("colours 8888", headless.to_rgb(wide, 2, 2, 12, 1) == want)
    check("colours 565", headless.to_rgb(array.array("H", [0xF800, 0x07E0, 0x001F, 0xFFFF]).tobytes(), 4, 1, 8, 2) == want)
    check("colours 1555", headless.to_rgb(array.array("H", [0x7C00, 0x03E0, 0x001F, 0x7FFF]).tobytes(), 4, 1, 8, 0) == want)


def main():
    sys.dont_write_bytecode = True
    headless = load("headless", ROOT / "bin" / "headless.py")
    colour_checks(headless)
    with tempfile.TemporaryDirectory(prefix="cartheadless-") as tmp:
        work = Path(tmp).resolve()
        home, other = make_home(work / "home"), make_home(work / "other home")
        try:
            game = make_game(home, work)
            pid = play(home, game)
            input_checks(home, work)
            odd_input_checks(home)
            step_checks(home)
            time_checks(home, pid)
            save_checks(home, game)
            in_game_save_checks(home, headless)
            ending_checks(home, other, game, pid)
            trouble_checks(headless, work)
            os.environ["CARTRIDGE_HOME"] = str(home)
            beside_checks(load("cart_beside", ROOT / "bin" / "cart"), home, work, game)
            window_checks(load("cart", ROOT / "bin" / "cart"), headless, home, game)
        except RuntimeError as e:
            check("run", False, e)
        finally:
            for h in (home, other):
                cart(h, "stop", "--headless")
    print("passed" if not failures else "FAILED: " + ", ".join(failures))
    sys.stdout.flush()
    os._exit(1 if failures else 0)  # the core loaded here leaves threads that would hold up a normal exit


if __name__ == "__main__":
    main()
