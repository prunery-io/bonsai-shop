"""run one game with no window: the libretro core loaded straight into this process.

usage: headless.py <cartridge home> <core file> <game file> <core name> <save name>

`cart play --headless` starts it in the background. it takes the same one-line commands cart sends
RetroArch, over a pipe and a replies file of its own, so it runs beside a game window without either one
noticing. everything it writes is in <home>/headless. a command that wants an answer starts with @<id>, and
its answer starts the same way. three things only it knows:
  KEYS <button mask> <frames> [<x> <y>]   hold buttons (and touch the ds screen) for that many frames
  RECORD <seconds> <file.wav>             record the sound; an empty RECORD stops, and so does running well over
  RUN <frames>                            let the game run that long
those run as fast as the core can. between commands the game moves in real time, unless it's paused.
runs on the host with the standard library only.
"""
import array
import contextlib
import ctypes as C
import faulthandler
import os
import re
import select
import shutil
import signal
import struct
import sys
import time
import wave
import zlib
from pathlib import Path

REST = 300  # seconds without a command before the game stands still: nobody can see it running
TICK = 5  # seconds between checks that this session is still wanted
JOYPAD, ANALOG, POINTER, MASK = 1, 5, 6, 256
SAVE_RAM = 0
# what a core can ask the program around it, by libretro.h's names and numbers
GET_CAN_DUPE, SET_MESSAGE, SHUTDOWN, GET_SYSTEM_DIRECTORY, SET_PIXEL_FORMAT = 3, 6, 7, 9, 10
SET_HW_RENDER, GET_VARIABLE, SET_VARIABLES, GET_VARIABLE_UPDATE = 14, 15, 16, 17
GET_INPUT_DEVICE_CAPABILITIES, GET_CORE_ASSETS_DIRECTORY, GET_SAVE_DIRECTORY = 24, 30, 31
SET_SYSTEM_AV_INFO, SET_MEMORY_MAPS, GET_LANGUAGE, GET_CORE_OPTIONS_VERSION = 32, 36, 39, 52
SET_CORE_OPTIONS, SET_CORE_OPTIONS_INTL, SET_CORE_OPTIONS_V2, SET_CORE_OPTIONS_V2_INTL = 53, 54, 67, 68
OPTION_LISTS = {SET_VARIABLES, SET_CORE_OPTIONS, SET_CORE_OPTIONS_INTL, SET_CORE_OPTIONS_V2, SET_CORE_OPTIONS_V2_INTL}
GET_DISK_CONTROL_VERSION, GET_MESSAGE_VERSION, SET_MESSAGE_EXT = 57, 59, 60
# performance level, input names, keyboard, disc control, no-game support, subsystems, controllers, geometry,
# achievements, state quirks, input bitmasks, option visibility, disc control 2, audio latency, option updates
ACCEPTED = {8, 11, 12, 13, 18, 34, 35, 37, 42, 44, 51, 55, 58, 63, 69}
DS_SCREEN = (256, 192)
# drawing in software, since there's no window to give a core a graphics context
OPTIONS = {"melonds_render_mode": "software", "ppsspp_software_rendering": "enabled"}

ENVIRONMENT = C.CFUNCTYPE(C.c_bool, C.c_uint, C.c_void_p)
VIDEO = C.CFUNCTYPE(None, C.c_void_p, C.c_uint, C.c_uint, C.c_size_t)
AUDIO, AUDIO_BATCH = C.CFUNCTYPE(None, C.c_int16, C.c_int16), C.CFUNCTYPE(C.c_size_t, C.c_void_p, C.c_size_t)
POLL, STATE = C.CFUNCTYPE(None), C.CFUNCTYPE(C.c_int16, C.c_uint, C.c_uint, C.c_uint, C.c_uint)


class Refused(Exception):
    pass


class Game(C.Structure):
    _fields_ = [("path", C.c_char_p), ("data", C.c_void_p), ("size", C.c_size_t), ("meta", C.c_char_p)]


class Variable(C.Structure):
    _fields_ = [("key", C.c_char_p), ("value", C.c_char_p)]


class SystemInfo(C.Structure):
    _fields_ = [("name", C.c_char_p), ("version", C.c_char_p), ("extensions", C.c_char_p),
                ("need_fullpath", C.c_bool), ("block_extract", C.c_bool)]


class AvInfo(C.Structure):
    _fields_ = [("base_width", C.c_uint), ("base_height", C.c_uint), ("max_width", C.c_uint),
                ("max_height", C.c_uint), ("aspect", C.c_float), ("fps", C.c_double), ("rate", C.c_double)]


class Memory(C.Structure):
    _fields_ = [("flags", C.c_uint64), ("ptr", C.c_void_p), ("offset", C.c_size_t), ("start", C.c_size_t),
                ("select", C.c_size_t), ("disconnect", C.c_size_t), ("len", C.c_size_t), ("space", C.c_char_p)]


class MemoryMap(C.Structure):
    _fields_ = [("items", C.POINTER(Memory)), ("count", C.c_uint)]


def end_quietly():
    """a core that crashes takes this process with it. faulthandler writes where to headless.log and hands
    the signal on to C's own _exit, so the system never shows its "quit unexpectedly" window."""
    libc = C.CDLL(None)
    libc.signal.argtypes, libc.signal.restype = [C.c_int, C.c_void_p], C.c_void_p
    for fatal in (signal.SIGSEGV, signal.SIGBUS, signal.SIGABRT, signal.SIGILL, signal.SIGFPE):
        libc.signal(fatal, C.cast(libc._exit, C.c_void_p))
    faulthandler.enable()


def write_whole(path, data):
    """replace a file in one go, so a kill or a full disk leaves the old one."""
    part = path.with_name(path.name + ".part")
    try:
        with open(part, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(part, path)
    finally:
        part.unlink(missing_ok=True)


def discard(path):
    if path.is_dir():
        shutil.rmtree(path)
    path.unlink(missing_ok=True)


def stamp(item):
    """changes whenever a file, or anything in a folder, gets written."""
    files = sorted(item.rglob("*")) if item.is_dir() else [item]
    return [(f, f.stat().st_size, f.stat().st_mtime_ns) for f in files]


def borrow(theirs, mine):
    """copy whatever the game window has saved in a folder and this side doesn't have yet. somebody may be
    playing there, so a copy only counts if nothing was written while it was made."""
    mine.mkdir(parents=True, exist_ok=True)
    for item in theirs.iterdir() if theirs.is_dir() else ():
        copy, part = mine / item.name, mine / f"{item.name}.part"
        if copy.exists():
            continue
        problem = "it's being written right now"
        for _ in range(4):
            discard(part)  # one left by a copy that was killed
            try:
                before = stamp(item)
                (shutil.copytree if item.is_dir() else shutil.copyfile)(item, part)
                if stamp(item) == before:
                    part.rename(copy)
                    break
            except OSError as e:
                problem = e.strerror or str(e)[:150]
            time.sleep(0.5)
        else:
            discard(part)
            raise Refused(f"couldn't copy the game window's save {item.name} ({problem})")


def link(place, target):
    target.mkdir(parents=True, exist_ok=True)
    if not place.exists():
        place.symlink_to(target)


def png(w, h, rgb):
    chunk = lambda kind, body: struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    rows = b"".join(b"\0" + rgb[y * w * 3:(y + 1) * w * 3] for y in range(h))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows, 1)) + chunk(b"IEND", b""))


def spread(bits):
    """a 5-bit colour value as 8 bits."""
    return bits << 3 | bits >> 2


# 16-bit pixels come apart by byte: each table turns one of the two bytes into its share of a colour
RED565, BLUE565 = bytes(spread(b >> 3) for b in range(256)), bytes(spread(b & 31) for b in range(256))
GREEN_HIGH = bytes((b & 7) << 5 | (b & 7) >> 1 for b in range(256))
GREEN_LOW = bytes(b >> 5 << 2 for b in range(256))


def to_rgb(raw, w, h, pitch, fmt):
    """a core's frame as packed rgb. fmt is libretro's: 0 is 0RGB1555, 1 XRGB8888, 2 RGB565."""
    size = 4 if fmt == 1 else 2
    if pitch != w * size:
        raw = b"".join(raw[y * pitch:y * pitch + w * size] for y in range(h))
    out = bytearray(w * h * 3)
    if fmt == 1:
        out[0::3], out[1::3], out[2::3] = raw[2::4], raw[1::4], raw[0::4]
        return bytes(out)
    if fmt == 0:  # one more bit of green makes it 565
        px = array.array("H", raw)
        raw = array.array("H", [(p & 0x7FE0) << 1 | (p >> 4 & 0x20) | (p & 31) for p in px]).tobytes()
    low, high = raw[0::2], raw[1::2]
    either = int.from_bytes(high.translate(GREEN_HIGH), "big") | int.from_bytes(low.translate(GREEN_LOW), "big")
    out[0::3], out[1::3], out[2::3] = high.translate(RED565), either.to_bytes(w * h, "big"), low.translate(BLUE565)
    return bytes(out)


def read_options(path):
    """retroarch's own option file: key = "value"."""
    text = path.read_text(errors="replace", encoding="utf-8") if path.exists() else ""
    return {k.encode(): v.encode() for k, v in re.findall(r'^(\S+) = "(.*)"$', text, re.MULTILINE)}


class Core:
    def __init__(self, core, system, saves, options):
        self.system, self.saves = os.fsencode(str(system)), os.fsencode(str(saves))
        self.chosen, self.defaults = options, {}
        self.fmt, self.frame, self.maps, self.said = 0, None, [], ""
        self.wants_gpu = self.over = self.heard = False
        self.mask, self.touch, self.stick = 0, None, {}
        self.wav, self.wav_end, self.wav_problem = None, 0, None
        self.lib = lib = C.CDLL(str(core))
        lib.retro_get_memory_data.restype = C.c_void_p
        for f in ("get_memory_size", "serialize_size"):
            getattr(lib, f"retro_{f}").restype = C.c_size_t
        for f in ("load_game", "serialize", "unserialize"):
            getattr(lib, f"retro_{f}").restype = C.c_bool
        # kept on self: a callback python has let go of takes the core down with it
        self.callbacks = {"environment": ENVIRONMENT(self.environment), "video_refresh": VIDEO(self.video),
                          "audio_sample": AUDIO(self.sample), "audio_sample_batch": AUDIO_BATCH(self.samples),
                          "input_poll": POLL(lambda: None), "input_state": STATE(self.button)}
        for name, callback in self.callbacks.items():
            getattr(lib, f"retro_set_{name}")(callback)
        lib.retro_init()

    # ---------- what the core asks for ----------

    def environment(self, cmd, data):
        cmd &= 0xFFFF
        put = lambda kind, v: setattr(kind.from_address(data), "value", v)
        if cmd == GET_CAN_DUPE:  # can repeat a frame
            put(C.c_bool, True)
        elif cmd in (SET_MESSAGE, SET_MESSAGE_EXT):  # a message for the player, which is often why a game won't start
            self.said = (C.c_char_p.from_address(data).value or b"").decode(errors="replace")
            print(self.said, flush=True)
        elif cmd == SHUTDOWN:
            self.over = True
        elif cmd == GET_SYSTEM_DIRECTORY:
            put(C.c_char_p, self.system)
        elif cmd == SET_PIXEL_FORMAT:
            self.fmt = C.c_int.from_address(data).value
        elif cmd == SET_HW_RENDER:
            self.wants_gpu = True
            return False
        elif cmd == GET_VARIABLE:
            v = Variable.from_address(data)
            value = self.chosen.get(v.key, self.defaults.get(v.key))
            v.value = value
            return value is not None
        elif cmd in OPTION_LISTS:
            self.read_defaults(cmd, data)
        elif cmd == GET_VARIABLE_UPDATE:  # options never change while it runs
            put(C.c_bool, False)
        elif cmd == GET_INPUT_DEVICE_CAPABILITIES:
            put(C.c_uint64, 1 << JOYPAD | 1 << ANALOG | 1 << POINTER)
        elif cmd in (GET_CORE_ASSETS_DIRECTORY, GET_SAVE_DIRECTORY):
            put(C.c_char_p, self.saves)
        elif cmd == SET_SYSTEM_AV_INFO:
            self.av = AvInfo.from_buffer_copy(C.string_at(data, C.sizeof(AvInfo)))
        elif cmd == SET_MEMORY_MAPS:
            m = MemoryMap.from_address(data)
            self.maps = [Memory.from_buffer_copy(m.items[i]) for i in range(m.count)]
        elif cmd in (GET_LANGUAGE, GET_DISK_CONTROL_VERSION, GET_MESSAGE_VERSION):  # english, and the plain versions of the disc and message interfaces
            put(C.c_uint, 0)
        elif cmd == GET_CORE_OPTIONS_VERSION:
            put(C.c_uint, 2)
        else:
            return cmd in ACCEPTED
        return True

    def read_defaults(self, cmd, data):
        """the value each option has until someone changes it."""
        word = C.sizeof(C.c_void_p)
        at = lambda address, i=0: C.c_void_p.from_address(address + i * word).value
        text = C.string_at
        if cmd == SET_VARIABLES:
            while at(data):
                self.defaults[text(at(data))] = text(at(data, 1)).split(b"; ", 1)[-1].split(b"|")[0]
                data += 2 * word
            return
        if cmd in (SET_CORE_OPTIONS_INTL, SET_CORE_OPTIONS_V2_INTL):
            data = at(data)  # the english set comes first
        # an option is a row of pointers: its texts, 128 pairs of value and label, then the default
        if cmd in (SET_CORE_OPTIONS_V2, SET_CORE_OPTIONS_V2_INTL):
            values, size = 6, 263
            data = at(data, 1)
        else:
            values, size = 3, 260
        while at(data):
            value = at(data, size - 1) or at(data, values)
            if value:
                self.defaults[text(at(data))] = text(value)
            data += size * word

    def video(self, data, w, h, pitch):
        if data == C.c_void_p(-1).value:
            self.wants_gpu = True
        elif data:
            self.frame = C.string_at(data, pitch * h), w, h, pitch, self.fmt

    def sample(self, left, right):
        self.hear(struct.pack("<hh", left, right))

    def samples(self, data, count):
        self.hear(C.string_at(data, count * 4))
        return count

    def hear(self, sound):
        self.heard = True
        if self.wav and not self.wav_problem:
            try:
                self.wav.writeframesraw(sound)
            except OSError as e:  # a full disk ends the recording, not the game
                self.wav_problem = e.strerror or str(e)

    def button(self, port, device, index, which):
        if port:
            return 0
        if device & 255 == JOYPAD:
            return C.c_int16(self.mask).value if which == MASK else self.mask >> which & 1
        if device & 255 == POINTER and self.touch and not index:
            return (*self.touch, 1, 1)[which] if which < 4 else 0
        if device & 255 == ANALOG:
            return self.stick.get((index, which), 0)
        return 0

    # ---------- what cart asks for ----------

    def load_game(self, rom):
        info = SystemInfo()
        self.lib.retro_get_system_info(C.byref(info))
        raw = None if info.need_fullpath else Path(rom).read_bytes()
        self.game = Game(os.fsencode(str(rom)), C.cast(C.c_char_p(raw), C.c_void_p) if raw else None, len(raw or b""), None)
        self.raw = raw  # the core may keep reading the game from here
        if not self.lib.retro_load_game(C.byref(self.game)):
            raise Refused("the emulator couldn't open this game" + (f" ({self.said.strip()[:150]})" if self.said else ""))
        self.av = AvInfo()
        self.lib.retro_get_system_av_info(C.byref(self.av))
        self.lib.retro_set_controller_port_device(0, JOYPAD)

    def boot(self, limit=20):
        """run until the game itself is going: a picture and sound, even a silent one. PPSSPP starts the
        game on a thread of its own and hands out empty pictures until it's done."""
        end = time.monotonic() + limit
        self.run(1)
        while not (self.frame and self.heard) and not self.over and time.monotonic() < end:
            time.sleep(0.01)
            self.run(1)

    def run(self, frames):
        for _ in range(frames):
            self.lib.retro_run()

    def touch_at(self, x, y):
        """touch the ds's lower screen, which sits under the upper one in the picture."""
        w, h = DS_SCREEN
        self.touch = tuple(round(((v + 0.5) * 2 / size - 1) * 0x7FFF) for v, size in ((x, w), (y + h, h * 2)))

    def picture(self):
        if not self.frame:
            raise Refused("nothing drawn yet")
        raw, w, h, pitch, fmt = self.frame
        return png(w, h, to_rgb(raw, w, h, pitch, fmt))

    def save_ram(self):
        size = self.lib.retro_get_memory_size(SAVE_RAM)
        at = self.lib.retro_get_memory_data(SAVE_RAM)
        return (at, size) if at and size else (None, 0)

    def state(self):
        size = self.lib.retro_serialize_size()
        raw = C.create_string_buffer(size)
        if not size or not self.lib.retro_serialize(raw, C.c_size_t(size)):
            raise Refused("the emulator couldn't save here")
        # the same wrapper retroarch puts around a state, so either one can load it
        return (b"RASTATE\1MEM " + struct.pack("<I", size) + raw.raw + b"\0" * (-size % 8) + b"END " + b"\0" * 4)

    def load_state(self, data):
        if data[:7] == b"RASTATE":
            at, found = 8, b""
            while at + 8 <= len(data) and data[at:at + 4] != b"END ":
                size = struct.unpack_from("<I", data, at + 4)[0]
                if data[at:at + 4] == b"MEM ":
                    found = data[at + 8:at + 8 + size]
                    if len(found) < size:
                        raise Refused("that save is only half written")
                at += 8 + size + -size % 8
            data = found
        if not data or not self.lib.retro_unserialize(C.c_char_p(data), C.c_size_t(len(data))):
            raise Refused("the emulator refused that save")
        self.run(1)  # draws the place it's at now

    def memory(self, address, for_write=False):
        """(pointer, bytes left) for a console address, found the way retroarch finds it."""
        if not self.maps:
            raise Refused("no memory map defined")
        for m in self.maps:
            offset = address - m.start
            if m.select:
                if (m.start ^ address) & m.select:
                    continue
                gaps = m.disconnect & 0xFFFFFFFF
                while gaps:
                    low = (gaps - 1) & ~gaps
                    offset = (offset & low) | (offset >> 1 & ~low)
                    gaps = (gaps & (gaps - 1)) >> 1
            if not 0 <= offset < m.len:
                continue
            if not m.ptr:
                raise Refused("no data for descriptor")
            if for_write and m.flags & 1:
                raise Refused("descriptor data is readonly")
            return m.ptr + m.offset + offset, m.len - offset
        raise Refused("no descriptor for address")

    def cheats(self, path):
        """switch on what's in retroarch's cheat file for this game."""
        self.lib.retro_cheat_reset()
        text = path.read_text(errors="replace", encoding="utf-8") if path.exists() else ""
        for i, code in enumerate(re.findall(r'^cheat\d+_code = "(.*)"$', text, re.MULTILINE)):
            self.lib.retro_cheat_set(C.c_uint(i), C.c_bool(True), C.c_char_p(code.encode()))

    def record(self, path, seconds=0.0):
        """start a recording, or end the one that's going."""
        if path:
            if self.wav:
                raise Refused("a recording is already going")
            self.wav = wave.open(path, "wb")  # noqa: SIM115  (closed by the call that stops it)
            self.wav.setnchannels(2)
            self.wav.setsampwidth(2)
            self.wav.setframerate(round(self.av.rate))
            self.wav_end, self.wav_problem = time.monotonic() + seconds + 2 * TICK, None
        elif self.wav:
            wav, self.wav = self.wav, None
            try:
                wav.close()
            except OSError as e:
                self.wav_problem = self.wav_problem or e.strerror or str(e)
            if self.wav_problem:
                raise Refused(f"couldn't write the recording ({self.wav_problem})")

    def close(self):
        with contextlib.suppress(Refused):
            self.record(None)
        self.lib.retro_unload_game()
        self.lib.retro_deinit()


class Session:
    def __init__(self, home, core, rom, core_name, name):
        mine = home / "headless"
        self.pipe, self.replies, self.shots = mine / "cmd.fifo", mine / "replies.txt", mine / "shots"
        self.states, self.window_states = mine / "states" / core_name, home / "states" / core_name
        saves, system = mine / "saves" / core_name, home / "system"
        for d in (self.states, saves, self.shots):
            d.mkdir(parents=True, exist_ok=True)
        # two consoles save through folders of the core's own instead of handing the save over
        if core_name == "PPSSPP":
            borrow(home / "saves" / core_name / "PSP" / "SAVEDATA", saves / "PSP" / "SAVEDATA")
        elif (system / "pcsx2").is_dir() and "PS2" in core_name:
            system = mine / "system"
            borrow(home / "system" / "pcsx2" / "memcards", system / "pcsx2" / "memcards")
            link(system / "pcsx2" / "bios", home / "system" / "pcsx2" / "bios")
        self.name, self.slot, self.paused, self.shot = name, 0, False, 0
        self.fd = os.open(self.pipe, os.O_RDWR | os.O_NONBLOCK)
        # through the pipe, so a stop waits for the frame it lands in and still closes the game properly
        signal.signal(signal.SIGTERM, lambda *_: os.write(self.fd, b"QUIT\n"))
        options = {**read_options(mine / "core-options.cfg"), **{k.encode(): v.encode() for k, v in OPTIONS.items()}}
        self.core = Core(core, system, saves, options)
        self.core.load_game(rom)
        self.in_game = saves / f"{name}.srm"
        first = home / "saves" / core_name / f"{name}.srm"
        self.load_in_game(self.in_game if self.in_game.exists() else first)
        self.core.cheats(mine / "cheats" / core_name / f"{Path(rom).stem}.cht")
        self.core.boot()
        if self.core.over:
            raise Refused("the emulator couldn't open this game")
        if self.core.wants_gpu and not self.core.frame:
            raise Refused("this console's emulator only draws through a graphics card, which needs a window")

    def load_in_game(self, path):
        at, size = self.core.save_ram()
        if at and path.exists():
            data = path.read_bytes()[:size]
            C.memmove(at, data, len(data))
        self.kept = self.seen = C.string_at(at, size) if at else b""

    def keep_in_game(self, settled=False):
        """write the in-game save if the game has changed it. settled waits for two looks in a row to match,
        since a game takes a while to write one. returns what went wrong, if anything did."""
        at, size = self.core.save_ram()
        now = C.string_at(at, size) if at else b""
        wait, self.seen = settled and now != self.seen, now
        if now != self.kept and not wait:
            try:
                write_whole(self.in_game, now)
            except OSError as e:  # the game goes on, and the next look tries again
                return e.strerror or str(e)
            self.kept = now
        return None

    def answer(self, line):
        # with the disk full cart gets no answer and says so, which beats losing the game
        with contextlib.suppress(OSError), open(self.replies, "a", encoding="utf-8") as f:
            f.write(line + "\n")

    def state_file(self, folder):
        return folder / f"{self.name}.state{self.slot or ''}"

    def do(self, verb, args):
        """run one command. returns what goes after its name in the reply."""
        core = self.core
        if verb in ("KEYS", "RUN"):
            keys = args if verb == "KEYS" else ["0", *args]
            core.mask = int(keys[0])
            if len(keys) > 3:
                core.touch_at(int(keys[2]), int(keys[3]))
            try:
                core.run(int(keys[1]))
            finally:
                core.mask, core.touch = 0, None
            return keys[1]
        if verb == "FRAMEADVANCE":  # like retroarch, the first one only pauses
            if self.paused:
                core.run(1)
            self.paused = True
        elif verb == "PAUSE_TOGGLE":
            self.paused = not self.paused
        elif verb == "RESET":
            core.lib.retro_reset()
            core.run(1)
        elif verb in ("STATE_SLOT_PLUS", "STATE_SLOT_MINUS"):
            self.slot = max(self.slot + (1 if verb.endswith("PLUS") else -1), 0)
        elif verb == "SCREENSHOT":
            self.shot += 1
            write_whole(self.shots / f"headless-{self.shot}.png", core.picture())
            return self.shots / f"headless-{self.shot}.png"
        elif verb == "SAVE_STATE":
            write_whole(self.state_file(self.states), core.state())
            return self.state_file(self.states)
        elif verb == "LOAD_STATE":
            path = self.state_file(self.states)
            if not path.exists() and not self.slot:
                path = self.state_file(self.window_states)
            if not path.exists():
                raise Refused("there's no save to load yet")
            core.load_state(path.read_bytes())
            return path
        elif verb == "READ_CORE_MEMORY":
            at, left = core.memory(int(args[0], 16))
            return " ".join([args[0], *(f"{b:02X}" for b in C.string_at(at, max(min(int(args[1]), left), 0)))])
        elif verb == "WRITE_CORE_MEMORY":
            data = bytes(int(b, 16) for b in args[1:])
            at, left = core.memory(int(args[0], 16), for_write=True)
            C.memmove(at, data[:left], min(len(data), left))
            return f"{args[0]} {min(len(data), left)}"
        elif verb == "RECORD":
            core.record(" ".join(args[1:]), float(args[0]) if args else 0)
        return "ok"

    def command(self, line):
        tag = ""
        if line.startswith("@"):
            tag, _, line = line.partition(" ")
        verb, *args = line.split(" ")
        if verb == "VERSION":
            self.answer(f"{tag} 1 {self.core.av.fps:.4f}")
            return
        if verb == "QUIT":
            self.core.over = True
            return
        try:
            said = self.do(verb, args)
        except Exception as e:  # noqa: BLE001  (one command that goes wrong mustn't take the game with it)
            why = e.strerror if isinstance(e, OSError) and e.strerror else " ".join(str(e).split()) or repr(e)
            said = f"{args[0] if verb.endswith('CORE_MEMORY') and args else ''} -1 {why}".strip()
        if tag:
            self.answer(f"{tag} {verb} {said}")

    def wanted(self):
        """false once another session took over the pipe, or the folder is gone."""
        try:
            return os.stat(self.pipe).st_ino == os.fstat(self.fd).st_ino
        except OSError:
            return False

    def serve(self):
        waiting, asked = b"", time.monotonic()
        due = checked = asked
        while not self.core.over:
            now = time.monotonic()
            if now - checked > TICK:
                checked = now
                self.keep_in_game(settled=True)
                if not self.wanted():
                    break
                if self.core.wav and now > self.core.wav_end:  # the cart that asked for it was killed
                    with contextlib.suppress(Refused):
                        self.core.record(None)
            moving = not self.paused and (self.core.wav or now - asked < REST)
            if select.select([self.fd], [], [], max(due - now, 0) if moving else TICK)[0]:
                waiting += os.read(self.fd, 65536)
                *lines, waiting = waiting.split(b"\n")
                for line in lines:
                    self.command(line.decode(errors="replace"))
                asked = due = time.monotonic()
            elif moving:
                self.core.run(1)
                due = max(due + 1 / (self.core.av.fps or 60), time.monotonic() - 0.1)  # a slow core doesn't race to catch up
        problem = self.keep_in_game()
        if problem:
            print(f"LOST the last in-game save couldn't be written ({problem})", flush=True)
        self.core.close()


def main():
    end_quietly()
    home, core, rom, core_name, name = sys.argv[1:6]
    # cart took this lock and handed it over at the start. the system lets go of it when this process ends,
    # however it ends, which is how cart knows a live game from a dead one
    (Path(home) / "headless" / "running.lock").write_text(str(os.getpid()), encoding="utf-8")
    try:
        session = Session(Path(home), core, rom, core_name, name)
    except (Refused, OSError) as e:
        print(f"FAIL {e}", flush=True)
        os._exit(1)
    session.serve()
    sys.stdout.flush()
    os._exit(0)  # some cores leave threads behind that would hold up a normal exit


if __name__ == "__main__":
    main()
