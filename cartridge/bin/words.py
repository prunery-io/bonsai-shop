"""pull a game's text out into an editable file, find a string, and put edits back.

usage:
  words.py pull <game file> <out folder>      writes words.txt + words.json
  words.py find <game file> <text>            one line: where that text lives
  words.py put <game file> <words folder> <output game file>

ds: BMG message files (MESGbmg1) are read and rebuilt properly, so a message can grow. every other
file, arm9 and the overlays are scanned for plain ascii / shift-jis / utf-16le runs, which have to fit
the bytes they came from. ps1 and psp have no standard text container: every file on the disc is
scanned and edits are written over the same bytes (ps1 sectors get their EDC/ECC back).
runs inside the cartridge tools image (imports paint and rip). prints one summary line.
"""
import json
import re
import struct
import sys
from pathlib import Path

import numpy as np

MIN_CHARS = 4
PACKED_BITS = 7.2  # entropy per byte above which a 2KB block counts as compressed
MAX_SCAN = 16 * 1024 * 1024  # bigger files are read in chunks this size
# files that can't hold readable text: video, audio, pictures, archives cart can't open
SKIP_EXT = {".pmf", ".at3", ".at9", ".vag", ".mps", ".pss", ".str", ".xa", ".png", ".gim", ".bmp", ".wav",
            ".mp3", ".tm2", ".tim", ".vab", ".vh", ".vb", ".seq", ".sdat", ".mods", ".moflex", ".vx", ".mpg"}
# nitro formats that are pictures, models or sound, never text
DS_BINARY = (b"RGCN", b"RLCN", b"RECN", b"RNAN", b"RCSN", b"BMD0", b"BTX0", b"BCA0", b"BTP0", b"BTA0",
             b"BMA0", b"SDAT", b"SSEQ", b"SBNK", b"SWAR", b"STRM", b"NCLR", b"NCGR", b"RTFN", b"\x89PNG")
BMG_ENC = {1: "cp1252", 2: "utf-16-le", 3: "cp932", 4: "utf-8"}
ESC = {"\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t", "{": "\\{"}
UNESC = {"\\": "\\", "n": "\n", "r": "\r", "t": "\t", "{": "{"}

ASCII_RUN = re.compile(rb"(?:[\x20-\x7e\t\n\r]|[\xc2-\xdf][\x80-\xbf]|[\xe0-\xef][\x80-\xbf]{2}"
                       rb"|[\x81-\x9f\xe0-\xef][\x40-\x7e\x80-\xfc]){4,}")
NOT_LATIN = re.compile("[^\\x00-\\x7e\\u00a0-\\u024f\\u2010-\\u2122]")  # accents, dashes, quotes, the tm sign
WORD = re.compile(r"(?<![A-Za-z0-9])[A-Za-z]{2,}(?![A-Za-z0-9])")
VOWEL = re.compile(r"[aeiouAEIOU]")
CLUSTER = re.compile(r"[^aeiouyAEIOUY\W\d_]{5}")
REPEAT = re.compile(r"([^\s.\-=*_])\1\1")
CASED = re.compile(r"[A-Z]?[a-z]+|[A-Z]+")
ODD = re.compile(r"[#$@^`{}|~<>\[\]\\=*_]")
WORDISH = re.compile(r"(?<![A-Za-z])(?:[A-Z]?[a-z]*[aeiou][a-z]*|[A-Z]*[AEIOU][A-Z]*)(?![A-Za-z])")
PRINTABLE = re.compile(rb"[\x20-\x7e]*")
# a four-capital record tag glued to the front of a message ("ENTRFight some robots" in Ratchet & Clank's
# LOCALDAT.BIN): the tag is the container's, the text starts at the capital after it
TAG = re.compile(rb"[A-Z]{4}(?=[A-Z][a-z]{2})")
JUNK_WIDE = re.compile(r"[;:\u2160-\u217f]")  # roman numerals and semicolons turn up in mis-read pixel data
WIDE = re.compile(r"[\u3000-\uffff]")
KANA = re.compile(r"[\u3040-\u30ff]")  # hiragana and katakana


# ---------------- text <-> one editable line ----------------

def render(parts):
    """parts: str pieces and raw-byte control codes. control codes show as {hex} so they survive."""
    out = []
    for p in parts:
        if isinstance(p, bytes):
            out.append("{" + p.hex() + "}")
            continue
        for c in p:
            if c in ESC:
                out.append(ESC[c])
            elif ord(c) < 0x20 or ord(c) == 0x7F:
                out.append(f"\\u{ord(c):04x}")
            else:
                out.append(c)
    return "".join(out)


def encode_line(line, enc):
    """the inverse of render: an edited line back to bytes in the string's own encoding."""
    out, buf, i = bytearray(), [], 0
    while i < len(line):
        c = line[i]
        if c == "\\" and line[i + 1:i + 2] == "u" and re.fullmatch(r"[0-9a-fA-F]{4}", line[i + 2:i + 6]):
            buf.append(chr(int(line[i + 2:i + 6], 16)))
            i += 6
        elif c == "\\" and i + 1 < len(line) and line[i + 1] in UNESC:
            buf.append(UNESC[line[i + 1]])
            i += 2
        elif c == "{":
            end = line.find("}", i)
            if end < 0:
                raise ValueError("a { has no matching }")
            out += "".join(buf).encode(enc)
            buf = []
            out += bytes.fromhex(line[i + 1:end])
            i = end + 1
        else:
            buf.append(c)
            i += 1
    out += "".join(buf).encode(enc)
    return bytes(out)


# ---------------- raw string scanning ----------------

def real_word(w):
    """a letter run that could be a word: right casing, a vowel, no pile of consonants or repeats."""
    return (len(w) >= 2 and CASED.fullmatch(w) is not None and VOWEL.search(w) is not None
            and not CLUSTER.search(w) and not REPEAT.search(w))


def texty(s):
    """plain-text test for a scanned run: real words, not packed numbers, pixels or code bytes."""
    core = s.strip()
    if len(core) < MIN_CHARS or REPEAT.search(core):
        return False
    kana = len(KANA.findall(core))
    if kana:
        wide = len(WIDE.findall(core))
        return (kana >= 2 and kana * 3 >= wide * 2 and wide * 2 >= len(core) and not ODD.search(core)
                and len(set(KANA.findall(core))) >= 3 and not JUNK_WIDE.search(core))
    if len(core) < 5 or not WORDISH.search(core) or NOT_LATIN.search(core) or len(set(core)) < 3:
        return False
    if len(ODD.findall(core)) > len(core) // 12:
        return False
    letters = sum(map(str.isalpha, core))
    good = sum(len(w) for w in WORD.findall(core) if real_word(w))
    other = len(core) - letters - core.count(" ")
    return good >= 3 and good * 10 >= letters * 8 and other * 10 <= len(core) * 3


def runs(mask, least):
    """start and end arrays of every stretch of True in mask at least `least` long."""
    edge = np.diff(np.concatenate(([0], mask.astype(np.int8), [0])))
    starts, ends = np.flatnonzero(edge == 1), np.flatnonzero(edge == -1)
    keep = ends - starts >= least
    return starts[keep], ends[keep]


def packed(b, block=2048):
    """True over every block that looks compressed or encrypted (near 8 bits of entropy per byte).

    text can't be edited in there anyway, and random bytes throw up endless fake strings.
    """
    n = len(b) // block
    out = np.zeros(len(b), bool)
    if not n:
        return out
    ids = (np.arange(n * block, dtype=np.int32) // block) * 256 + b[:n * block]
    counts = np.bincount(ids, minlength=n * 256).reshape(n, 256) / block
    with np.errstate(divide="ignore", invalid="ignore"):
        bits = -np.nansum(counts * np.log2(counts), axis=1)
    out[:n * block] = np.repeat(bits > PACKED_BITS, block)
    return out


def decode_run(raw):
    """(encoding, text) for a byte run: ascii, utf-8 (accents, the tm sign) or shift-jis with kana."""
    if raw.isascii():
        return "ascii", raw.decode("ascii")
    try:
        s = raw.decode("utf-8")
        if not NOT_LATIN.search(s) or len(KANA.findall(s)) >= 2:
            return "utf-8", s
    except UnicodeDecodeError:
        pass
    try:
        s = raw.decode("cp932")
    except UnicodeDecodeError:
        return None, None
    if len(KANA.findall(s)) * 3 < sum(1 for c in s if ord(c) > 0x7F):
        return None, None
    return "cp932", s


def scan(data, base=0):
    """yield (offset, byte length, encoding, text, pad byte) for every readable run in data.

    numpy finds the stretches that could be text first; the regex only runs inside those.
    """
    b = np.frombuffer(data, np.uint8)
    plain = ((b >= 0x20) & (b < 0x7F)) | (b == 9) | (b == 10) | (b == 13)
    # most packed data has short printable stretches; only keep ones with three letters in a row
    letter = ((b | 0x20) >= 0x61) & ((b | 0x20) <= 0x7A)
    unpacked = ~packed(b)
    plain &= unpacked
    tri = np.flatnonzero(letter[:-2] & letter[1:-1] & letter[2:])
    wordy = np.concatenate(([0], np.cumsum(letter | (b == 0x20))))
    spans = []
    # plain ascii, then the same with utf-8 accents and symbols allowed inside
    for mask in (plain, plain | ((b >= 0x80) & (b <= 0xEF) & unpacked)):
        lo, hi = runs(mask, MIN_CHARS + 1)
        keep = (np.searchsorted(tri, lo) < np.searchsorted(tri, hi - 2)) & ((wordy[hi] - wordy[lo]) * 10 >= (hi - lo) * 6)
        spans += zip(lo[keep].tolist(), hi[keep].tolist())
    # shift-jis: start only where two kana sit side by side, which packed data almost never does
    k = np.zeros(len(b), bool)
    k[:-1] = ((b[:-1] == 0x82) & (b[1:] >= 0x9F) & (b[1:] <= 0xF1)) | ((b[:-1] == 0x83) & (b[1:] >= 0x40) & (b[1:] <= 0x96))
    seeds = np.flatnonzero(k[:-2] & k[2:])
    # utf-8 kana: e3 81/82/83 xx, twice in a row
    u = np.zeros(len(b), bool)
    u[:-1] = (b[:-1] == 0xE3) & (b[1:] >= 0x81) & (b[1:] <= 0x83)
    seeds = np.concatenate((seeds, np.flatnonzero(u[:-3] & u[3:])))
    if len(seeds):
        maybe = plain | ((b >= 0x81) & (b <= 0xFC)) | ((b >= 0x40) & (b <= 0xFC))
        edge = np.diff(np.concatenate(([0], maybe.astype(np.int8), [0])))
        starts, ends = np.flatnonzero(edge == 1), np.flatnonzero(edge == -1)
        at = np.unique(np.searchsorted(ends, seeds, side="right"))
        spans += [(starts[i], ends[i]) for i in at.tolist()]
    seen, found = set(), []
    for lo, hi in spans:
        for m in ASCII_RUN.finditer(data, int(lo), int(hi)):
            if m.span() in seen:
                continue
            seen.add(m.span())
            start = m.start()
            tag = TAG.match(data, start, m.end())
            if tag and not texty(m.group().decode("latin-1")):
                start = tag.end()
            enc, s = decode_run(data[start:m.end()])
            if s is not None and texty(s):
                found.append((start, m.end(), enc, s))
    # the masks overlap; where two runs share bytes the longer one wins
    taken, keep = np.zeros(len(data), bool), []
    for f in sorted(found, key=lambda f: f[0] - f[1]):
        if not taken[f[0]:f[1]].any():
            taken[f[0]:f[1]] = True
            keep.append(f)
    for start, end, enc, s in sorted(keep):
        yield base + start, end - start, enc, s, 0 if end >= len(data) or data[end] == 0 else 0x20
    v = np.frombuffer(data[:len(data) // 2 * 2], "<u2")
    latin = ((v >= 0x20) & (v < 0x7F)) | (v == 10)
    kana = (v >= 0x3040) & (v < 0x3100)
    wide = latin | kana | ((v >= 0x3000) & (v < 0x3040)) | ((v >= 0x4E00) & (v < 0xA000)) | ((v >= 0xFF00) & (v < 0xFFF0))
    kana_sum = np.concatenate(([0], np.cumsum(kana)))
    wlo, whi = runs(wide, MIN_CHARS)
    keep = kana_sum[whi] - kana_sum[wlo] >= 2
    taken = list(zip(wlo[keep].tolist(), whi[keep].tolist()))
    llo, lhi = runs(latin, MIN_CHARS)
    if taken:
        tl = np.array([t[0] for t in taken])
        th = np.array([t[1] for t in taken])
        inside = np.searchsorted(tl, llo, side="right") - 1
        clear = (inside < 0) | (llo >= th[np.maximum(inside, 0)])
        llo, lhi = llo[clear], lhi[clear]
    spans = [*taken, *zip(llo.tolist(), lhi.tolist())]
    for lo, hi in spans:
        raw = data[lo * 2:hi * 2]
        if PRINTABLE.fullmatch(raw):
            continue  # plain ascii read two bytes at a time
        s = raw.decode("utf-16-le", "replace")
        if texty(s):
            end = hi * 2
            yield base + lo * 2, len(raw), "utf-16-le", s, 0 if data[end:end + 2] in (b"\0\0", b"") else 0x20


def find_raw(data, text):
    """offsets of text in data, any case, in ascii/shift-jis and utf-16le."""
    hits = []
    pat = re.compile(re.escape(text.encode("cp932", "ignore")), re.IGNORECASE)
    hits += [(m.start(), "ascii") for m in pat.finditer(data)]
    if not text.isascii():
        hits += [(m.start(), "utf-8") for m in re.finditer(re.escape(text.encode("utf-8")), data, re.IGNORECASE)]
    u = b"".join(b"(?:" + re.escape(c.lower().encode("utf-16-le")) + b"|" + re.escape(c.upper().encode("utf-16-le"))
                 + b")" for c in text)
    hits += [(m.start(), "utf-16-le") for m in re.finditer(u, data)]
    return hits


# ---------------- BMG ----------------

def bmg_sections(data):
    out, off = {}, 0x20
    count = struct.unpack_from("<I", data, 12)[0]
    for _ in range(count):
        if off + 8 > len(data):
            break
        magic, size = data[off:off + 4], struct.unpack_from("<I", data, off + 4)[0]
        if size < 8:
            break
        out[magic] = (off, size)
        off += size
    return out


def bmg_enc(data):
    enc = BMG_ENC.get(data[16])
    if enc:
        return enc
    secs = bmg_sections(data)
    off, size = secs.get(b"DAT1", (0, 0))
    body = data[off + 8:off + size]
    return "utf-16-le" if body[1::2].count(0) * 2 > len(body) // 2 else "cp1252"


def bmg_message(dat, at, enc):
    """parts of the message at `at` in the DAT1 payload: text pieces and {tag} byte runs."""
    wide = enc == "utf-16-le"
    step = 2 if wide else 1
    parts, start, pos = [], at, at
    while pos + step <= len(dat):
        v = struct.unpack_from("<H", dat, pos)[0] if wide else dat[pos]
        if v == 0:
            break
        if v == 0x1A and pos + step < len(dat):
            size = dat[pos + step]
            if size >= step + 1:
                if pos > start:
                    parts.append(dat[start:pos].decode(enc, "replace"))
                parts.append(bytes(dat[pos:pos + size]))
                pos += size
                start = pos
                continue
        if not wide and enc == "cp932" and (0x81 <= v <= 0x9F or 0xE0 <= v <= 0xFC):
            pos += 1
        pos += step
    if pos > start:
        parts.append(dat[start:pos].decode(enc, "replace"))
    return parts


def bmg_messages(data):
    """[(index, parts)] for every message in a BMG file."""
    secs = bmg_sections(data)
    if b"INF1" not in secs or b"DAT1" not in secs:
        return None, []
    enc = bmg_enc(data)
    ioff, _ = secs[b"INF1"]
    count, esize = struct.unpack_from("<HH", data, ioff + 8)
    doff, dsize = secs[b"DAT1"]
    dat = data[doff + 8:doff + dsize]
    out = []
    for i in range(count):
        at = struct.unpack_from("<I", data, ioff + 16 + i * esize)[0]
        if at < len(dat):
            out.append((i, bmg_message(dat, at, enc)))
    return enc, out


def bmg_rebuild(data, changes):
    """changes: {message index: encoded bytes without terminator}. new text goes on the end of DAT1."""
    secs = bmg_sections(data)
    enc = bmg_enc(data)
    term = b"\0\0" if enc == "utf-16-le" else b"\0"
    ioff, _ = secs[b"INF1"]
    esize = struct.unpack_from("<H", data, ioff + 10)[0]
    doff, dsize = secs[b"DAT1"]
    dat = bytearray(data[doff + 8:doff + dsize])
    while dat.endswith(term * 2):
        dat = dat[:-len(term)]  # drop the section padding; re-added below
    inf = bytearray(data[ioff:ioff + secs[b"INF1"][1]])
    for idx, raw in sorted(changes.items()):
        if len(dat) % 2:
            dat.append(0)
        struct.pack_into("<I", inf, 16 + idx * esize, len(dat))
        dat += raw + term
    body = bytearray(b"DAT1\0\0\0\0") + dat
    body += b"\0" * (-len(body) % 32)
    struct.pack_into("<I", body, 4, len(body))
    out = bytearray(data[:0x20])
    for magic, (off, size) in sorted(secs.items(), key=lambda kv: kv[1][0]):
        out += inf if magic == b"INF1" else body if magic == b"DAT1" else data[off:off + size]
    struct.pack_into("<I", out, 8, len(out))
    return bytes(out)


# ---------------- DS ----------------

def ds_files(rom):
    """yield (path, data, chain) for every file in the rom, through NARCs and lz, plus arm9 and overlays."""
    import ndspy.narc
    import rip
    try:
        arm9 = rom.loadArm9().save(compress=False)
    except Exception:  # noqa: BLE001 - odd arm9 builds; the files still get scanned
        arm9 = None
    if arm9:
        yield "arm9.bin", arm9, [["arm9"]]
    try:
        ovs = rom.loadArm9Overlays()
    except Exception:  # noqa: BLE001
        ovs = {}
    ov_files = {ov.fileID for ov in ovs.values()}
    for oid, ov in sorted(ovs.items()):
        yield f"overlay9_{oid:04d}.bin", bytes(ov.data), [["ov9", oid]]
    stack = [(name, rom.getFileByName(name), [["rom", name]]) for name in reversed(_names(rom.filenames))]
    stack = [s for s in stack if rom.filenames.idOf(s[0]) not in ov_files]
    while stack:
        name, data, chain = stack.pop()
        if not data:
            continue
        data, lz = bytes(data), 0
        if data[:1] in (b"\x10", b"\x11") and len(data) < 4 * 1024 * 1024:
            full = rip.lz_decompress(data)
            if full:
                lz, data = data[0], full
        chain = [*chain[:-1], [*chain[-1], lz]]
        if data[:4] == b"NARC":
            try:
                arc = ndspy.narc.NARC(data)
            except Exception:  # noqa: BLE001, S112 - malformed archive, skip it
                continue
            names = {}
            if arc.filenames is not None:
                for p in _names(arc.filenames):
                    names[arc.filenames.idOf(p)] = p
            for i in range(len(arc.files) - 1, -1, -1):
                stack.append((f"{name}/{names.get(i, str(i))}", arc.files[i], [*chain, ["narc", i]]))
            continue
        yield name, data, chain


def _names(folder, prefix=""):
    out = [prefix + f for f in folder.files]
    for sub_name, sub in folder.folders:
        out += _names(sub, prefix + sub_name + "/")
    return out


def pull_ds(game, add):
    import ndspy.rom
    rom = ndspy.rom.NintendoDSRom.fromFile(str(game))
    for path, data, chain in ds_files(rom):
        if data[:8] == b"MESGbmg1":
            try:
                enc, msgs = bmg_messages(data)
            except (struct.error, IndexError):
                continue
            for idx, parts in msgs:
                add(path, render(parts), {"t": "bmg", "file": chain, "msg": idx, "enc": enc})
            continue
        if data[:4] in DS_BINARY or Path(path).suffix.lower() in SKIP_EXT:
            continue
        for at, n, enc, s, pad in scan(data):
            add(path, render([s]), {"t": "ds_raw", "file": chain, "at": at, "len": n, "enc": enc, "pad": pad})


class DsCode:
    """paint's DsFiles plus arm9 and the arm9 overlays, which ndspy unpacks and stores uncompressed."""

    def __init__(self, game):
        import paint
        self.fs = paint.DsFiles(game)
        self.rom = self.fs.rom
        self.arm9 = self.ovs = None

    def get(self, chain):
        if chain[0][0] == "arm9":
            if self.arm9 is None:
                self.arm9 = bytearray(self.rom.loadArm9().save(compress=False))
            return self.arm9
        if chain[0][0] == "ov9":
            if self.ovs is None:
                self.ovs = self.rom.loadArm9Overlays()
                for ov in self.ovs.values():
                    ov.data = bytearray(ov.data)
                self.ov_dirty = set()
            self.ov_dirty.add(chain[0][1])
            return self.ovs[chain[0][1]].data
        data = self.fs.get(chain)
        self.touch(chain)
        return data

    def touch(self, chain):
        # every archive on the way down too: DsFiles.commit only writes back keys already marked dirty
        for n in range(1, len(chain) + 1):
            self.fs.touch(chain[:n])

    def put(self, chain, data):
        if chain[0][0] in ("arm9", "ov9"):
            self.get(chain)[:] = data
            return
        self.fs.get(chain)[:] = data
        self.touch(chain)

    def save(self):
        import ndspy.code
        if self.arm9 is not None:
            self.rom.arm9 = ndspy.code.MainCodeFile(bytes(self.arm9), self.rom.arm9RamAddress).save(compress=False)
        if self.ovs is not None:
            for oid in self.ov_dirty:
                ov = self.ovs[oid]
                ov.data = bytes(ov.data)
                self.rom.files[ov.fileID] = ov.save(compress=False)
            self.rom.arm9OverlayTable = ndspy.code.saveOverlayTable(self.ovs)
        return self.fs.commit()


# ---------------- discs (ps1 / psp) ----------------

class Disc:
    """an iso9660 disc read by sector number. ps1 .bin images are raw 2352-byte sectors."""

    def __init__(self, f):
        self.f = f
        f.seek(0, 2)
        size = f.tell()
        f.seek(0)
        self.raw = f.read(12) == b"\x00" + b"\xff" * 10 + b"\x00"
        self.sectors = size // (2352 if self.raw else 2048)
        self.touched = set()

    def where(self, lba):
        """file position of a sector's 2048 user bytes, and whether it's form 2 (xa audio/video)."""
        if not self.raw:
            return lba * 2048, False
        self.f.seek(lba * 2352 + 15)
        mode = self.f.read(4)
        if mode[0] == 1:
            return lba * 2352 + 16, False
        return lba * 2352 + 24, bool(mode[3] & 0x20)

    def read(self, lba, count):
        if not self.raw:
            self.f.seek(lba * 2048)
            return self.f.read(count * 2048), []
        self.f.seek(lba * 2352)
        block = self.f.read(count * 2352)
        out, form2 = bytearray(), []
        for k in range(len(block) // 2352):
            sec = block[k * 2352:(k + 1) * 2352]
            if sec[15] == 1:
                out += sec[16:2064]
                continue
            out += sec[24:2072]
            if sec[18] & 0x20:
                form2.append(k)
        return bytes(out), form2

    def write(self, at, data):
        """write bytes at a user-data address (sector * 2048 + offset)."""
        pos = 0
        while pos < len(data):
            s, o = divmod(at + pos, 2048)
            take = min(len(data) - pos, 2048 - o)
            base, _ = self.where(s)
            self.f.seek(base + o)
            self.f.write(data[pos:pos + take])
            self.touched.add(s)
            pos += take

    def finish(self):
        if not self.raw:
            return
        import paint
        for s in sorted(self.touched):
            self.f.seek(s * 2352)
            sec = bytearray(self.f.read(2352))
            if sec[15] == 2:
                paint.fix_sector(sec)
            elif sec[15] == 1:
                edc = 0
                for x in sec[0:0x810]:
                    edc = (edc >> 8) ^ paint.EDC[(edc ^ x) & 0xFF]
                sec[0x810:0x814] = struct.pack("<I", edc)
                paint.ecc_block(sec, 86, 24, 2, 86, 0x81C)
                paint.ecc_block(sec, 52, 43, 86, 88, 0x8C8)
            self.f.seek(s * 2352)
            self.f.write(sec)

    def files(self):
        """(path, lba, size) for every file on the disc."""
        pvd, _ = self.read(16, 1)
        if pvd[1:6] != b"CD001":
            raise ValueError("this disc image has no iso9660 file system")
        root = pvd[156:190]
        stack, seen, out = [("", struct.unpack_from("<I", root, 2)[0], struct.unpack_from("<I", root, 10)[0])], set(), []
        self.records = {}  # path -> user-data address of its directory record
        while stack:
            prefix, lba, size = stack.pop()
            if lba in seen:
                continue
            seen.add(lba)
            data, _ = self.read(lba, -(-size // 2048))
            pos = 0
            while pos < len(data):
                n = data[pos]
                if n == 0:
                    pos = (pos // 2048 + 1) * 2048
                    continue
                rec = data[pos:pos + n]
                raw = rec[33:33 + rec[32]]
                if raw not in (b"\0", b"\1"):
                    name = raw.decode("ascii", "replace").split(";")[0].rstrip(".")
                    flba, fsize = struct.unpack_from("<I", rec, 2)[0], struct.unpack_from("<I", rec, 10)[0]
                    if rec[25] & 2:
                        stack.append((f"{prefix}{name}/", flba, fsize))
                    else:
                        out.append((f"{prefix}{name}", flba, fsize))
                        self.records[f"{prefix}{name}"] = lba * 2048 + pos
                pos += n
        return sorted(out, key=lambda x: x[1])

    def chunks(self, lba, size):
        """(user-data address, bytes) chunks of a file, form 2 sectors blanked out."""
        step = MAX_SCAN // 2048
        total = -(-size // 2048)
        for s in range(0, total, step):
            n = min(step, total - s)
            data, form2 = self.read(lba + s, n)
            if len(form2) == n:
                continue
            if form2:
                data = bytearray(data)
                for k in form2:
                    data[k * 2048:(k + 1) * 2048] = b"\0" * 2048
            end = min(size - s * 2048, len(data))
            yield (lba + s) * 2048, bytes(data[:end])


def disc_files(disc):
    for path, lba, size in disc.files():
        if Path(path).suffix.lower() in SKIP_EXT or size == 0:
            continue
        yield path, lba, size


def pull_disc(game, add):
    with open(game, "rb") as f:
        disc = Disc(f)
        for path, lba, size in disc_files(disc):
            for base, data in disc.chunks(lba, size):
                if data[:4] == b"~PSP":
                    add.note(f"{path} is encrypted")
                    break
                for at, n, enc, s, pad in scan(data, base):
                    add(path, render([s]), {"t": "disc", "at": at, "len": n, "enc": enc, "pad": pad})


# ---------------- pull / find / put ----------------

class Book:
    def __init__(self):
        self.files, self.words, self.notes = {}, [], []

    def __call__(self, path, line, info):
        self.files.setdefault(path, []).append(len(self.words))
        self.words.append((path, line, info))

    def note(self, msg):
        self.notes.append(msg)


def pull(game):
    book = Book()
    ext = game.suffix.lower()
    if ext == ".nds":
        pull_ds(game, book)
    elif ext in (".bin", ".iso", ".img"):
        pull_disc(game, book)
    else:
        raise ValueError(f"can't read text from {ext} files")
    return book


def cmd_pull(game, out):
    book = pull(game)
    if not book.words:
        print("FAIL found no text this game stores as letters | fix: it may draw text from pictures; try cart rip")
        sys.exit(1)
    width = max(4, len(str(len(book.words))))
    lines = ["# edit the text after the tab. keep the id. \\n is a new line, {..} is a game control code, leave those",
             "# ds message files (bmg) can grow; every other line has to fit its original length", ""]
    record, bmg = {}, 0
    for path, idxs in book.files.items():
        lines.append(f"# {path}")
        for i in idxs:
            _p, line, info = book.words[i]
            wid = f"{i + 1:0{width}d}"
            lines.append(f"{wid}\t{line}")
            record[wid] = dict(info, path=_p, text=line)
            bmg += info["t"] == "bmg"
        lines.append("")
    out.mkdir(parents=True, exist_ok=True)
    (out / "words.txt").write_text("\n".join(lines), encoding="utf-8")
    (out / "words.json").write_text(json.dumps({"game": game.name, "words": record}) + "\n", encoding="utf-8")
    msg = f"{len(book.words)} strings from {len(book.files)} files"
    if bmg:
        msg += f" ({bmg} in message files)"
    if book.notes:
        msg += f", skipped {len(book.notes)} encrypted: " + ", ".join(book.notes[:2])
    print(msg)


def cached_words(game):
    """the pulled strings for find, kept in /cache (cart's own folder) keyed on the game's name, size and
    time, so the next find on the same game skips the minutes a full pull takes."""
    cache = Path("/cache")
    st = game.stat()
    key = cache / f"{''.join(c if c.isalnum() else '_' for c in game.name)}-{st.st_size}-{int(st.st_mtime)}.json"
    if key.exists():
        try:
            return [tuple(w) for w in json.loads(key.read_text(encoding="utf-8"))]
        except ValueError:
            pass
    words = pull(game).words
    if cache.is_dir():
        tmp = key.with_suffix(".tmp")
        tmp.write_text(json.dumps(words), encoding="utf-8")
        tmp.replace(key)  # a half-written cache never gets read
    return words


def cmd_find(game, text):
    words = cached_words(game)
    want = text.lower()
    hits = [(i, p, line) for i, (p, line, _info) in enumerate(words) if want in line.lower()]
    hits.sort(key=lambda h: (h[2].strip().lower() != want, len(h[2])))  # exact matches first
    width = max(4, len(str(len(words))))
    if hits:
        show = "; ".join(f'{i + 1:0{width}d} "{line[:40]}" in {p}' for i, p, line in hits[:5])
        more = f" (+{len(hits) - 5} more)" if len(hits) > 5 else ""
        print(f"{len(hits)} match{'es' if len(hits) != 1 else ''}: {show}{more}")
        return
    raw = raw_search(game, text)
    if raw:
        print(f'"{text}" is in {", ".join(raw[:3])} but not as its own string, so cart words can\'t edit it')
        return
    print(f'FAIL no "{text}" stored as letters anywhere | fix: it\'s drawn from a picture, or the game keeps '
          "its text packed or encrypted; pictures show up in cart rip or cart grab")
    sys.exit(1)


def raw_search(game, text):
    found = []
    if game.suffix.lower() == ".nds":
        import ndspy.rom
        rom = ndspy.rom.NintendoDSRom.fromFile(str(game))
        for path, data, _chain in ds_files(rom):
            if find_raw(data, text):
                found.append(path)
        return found
    with open(game, "rb") as f:
        disc = Disc(f)
        for path, lba, size in disc_files(disc):
            for _base, data in disc.chunks(lba, size):
                if find_raw(data, text):
                    found.append(path)
                    break
    return found


def read_edits(folder):
    meta = json.loads((folder / "words.json").read_text(encoding="utf-8"))
    edits = {}
    for line in (folder / "words.txt").read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#") or "\t" not in line:
            continue
        wid, text = line.split("\t", 1)
        info = meta["words"].get(wid.strip())
        if info and text != info["text"]:
            edits[wid.strip()] = (info, text)
    return edits


def fit(wid, info, text):
    raw = encode_line(text, info["enc"])
    if len(raw) > info["len"]:
        unit = 2 if info["enc"] == "utf-16-le" else 1
        over = (len(raw) - info["len"]) // unit
        raise ValueError(f"{wid} is {over} letter{'s' if over != 1 else ''} too long "
                         f"(its slot holds {info['len'] // unit}) | fix: shorten line {wid} in words.txt")
    pad = bytes([info.get("pad", 0)]) * (info["len"] - len(raw))
    return raw + pad


def cmd_put(game, folder, dest):
    edits = read_edits(folder)
    if not edits:
        print(f"FAIL nothing in {folder.name}/words.txt was changed")
        sys.exit(1)
    for wid, (info, text) in edits.items():
        try:
            if info["t"] == "bmg":
                encode_line(text, info["enc"])
            else:
                fit(wid, info, text)
        except UnicodeEncodeError as e:
            print(f"FAIL line {wid} has a letter the game's text can't store ({text[e.start:e.end]!r}) "
                  "| fix: use plain letters there")
            sys.exit(1)
        except ValueError as e:
            print(f"FAIL {e}" if "|" in str(e) else f"FAIL line {wid}: {e} | fix: put the {{..}} codes back as they were")
            sys.exit(1)
    note = ""
    if game.suffix.lower() == ".nds":
        code = DsCode(game)
        bmgs = {}
        for wid, (info, text) in edits.items():
            key = json.dumps(info["file"])
            if info["t"] == "bmg":
                bmgs.setdefault(key, {})[info["msg"]] = encode_line(text, info["enc"])
            else:
                data = code.get(info["file"])
                data[info["at"]:info["at"] + info["len"]] = fit(wid, info, text)
                code.put(info["file"], data)
        for key, changes in bmgs.items():
            chain = json.loads(key)
            code.put(chain, bmg_rebuild(bytes(code.get(chain)), changes))
        dest.write_bytes(code.save())
    else:
        with open(dest, "r+b") as f:
            disc = Disc(f)
            for wid, (info, text) in edits.items():
                disc.write(info["at"], fit(wid, info, text))
            if any(i["path"].upper() == BOOT for i, _t in edits.values()):
                note = boot_over_eboot(disc)
            disc.finish()
    print(f"{len(edits)} string{'s' if len(edits) != 1 else ''} rewritten{note}")


BOOT, EBOOT = "PSP_GAME/SYSDIR/BOOT.BIN", "PSP_GAME/SYSDIR/EBOOT.BIN"


def boot_over_eboot(disc):
    """psp: the emulator boots the encrypted EBOOT.BIN, not its plain copy BOOT.BIN. once BOOT.BIN holds
    the edit, write it over EBOOT.BIN's sectors (it's smaller than the encrypted one) so the game runs it."""
    files = {p.upper(): (p, lba, size) for p, lba, size in disc.files()}
    if BOOT not in files or EBOOT not in files:
        return ""
    _p, blba, bsize = files[BOOT]
    ep, elba, esize = files[EBOOT]
    head, _ = disc.read(elba, 1)
    if head[:4] != b"~PSP":
        return ""
    if -(-bsize // 2048) > -(-esize // 2048):
        raise ValueError("BOOT.BIN is bigger than EBOOT.BIN's slot, so the edit can't reach the running game "
                         "| fix: leave the BOOT.BIN lines unchanged")
    data, _ = disc.read(blba, -(-bsize // 2048))
    disc.write(elba * 2048, data[:bsize] + b"\0" * (-(-esize // 2048) * 2048 - bsize))
    disc.write(disc.records[ep] + 10, struct.pack("<I", bsize) + struct.pack(">I", bsize))
    return ", BOOT.BIN copied over the encrypted EBOOT.BIN so it runs"


def main():
    mode = sys.argv[1]
    if mode == "pull":
        cmd_pull(Path(sys.argv[2]), Path(sys.argv[3]))
    elif mode == "find":
        cmd_find(Path(sys.argv[2]), sys.argv[3])
    elif mode == "put":
        cmd_put(Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4]))
    else:
        print("FAIL usage: words.py pull|find|put")
        sys.exit(1)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
