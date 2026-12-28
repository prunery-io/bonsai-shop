"""pull a game's sounds out as wavs and put edited ones back. runs inside the cartridge tools image.

usage:
  audio.py rip <game file> <out dir>
  audio.py dub <game file> <sound folder> <output game file> [new cue]

rip writes plain wavs (and .mid for ds sequences) plus sound.json, the record of where each one
came from. dub reads sound.json, finds the wavs that changed and writes them back in the game's own
encoding. the output game file has to exist already as a copy of the original (cart clones it), except
on ds, where the rom is rebuilt.

  ds   SDAT: STRM streams, SWAR/SWAV samples (PCM8, PCM16, IMA-ADPCM), SSEQ/SSAR sequences as midi
       (rip only). any size goes back; the rom's file table is rebuilt
  ps1  CD-DA tracks (any length, new track file + cue), XA streams and VAB/VAG banks (fit the old slot)
  psp  VAG and PCM wav (fit the old slot, written in place), ATRAC3/ATRAC3plus .at3 (rip only)
prints one summary line.
"""
import bisect
import hashlib
import json
import mmap
import os
import struct
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import sound

MAX_SOUNDS = 50000


def fail(msg):
    print(f"FAIL {msg}")
    sys.exit(1)


def sha1(path):
    return hashlib.sha1(Path(path).read_bytes()).hexdigest()


def safe(name):
    return "".join(c if c.isalnum() or c in "-_." else "_" for c in name).strip("_") or "sound"


# ---------------- wav in and out ----------------

def write_wav(path, pcm, rate):
    """pcm: int16 array, (n,) or (n, channels)."""
    pcm = np.asarray(pcm, np.int16)
    ch = 1 if pcm.ndim == 1 else pcm.shape[1]
    data = pcm.astype("<i2").tobytes()
    head = struct.pack("<4sI4s4sIHHIIHH4sI", b"RIFF", 36 + len(data), b"WAVE", b"fmt ", 16, 1, ch, rate,
                       rate * ch * 2, ch * 2, 16, b"data", len(data))
    Path(path).write_bytes(head + data)


def read_wav(path):
    """any pcm or float wav -> (float array (n, channels) in -1..1, rate)."""
    raw = Path(path).read_bytes()
    if raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        raise ValueError(f"{Path(path).name} isn't a wav file")
    pos, fmt, data = 12, None, None
    while pos + 8 <= len(raw):
        cid, size = struct.unpack_from("<4sI", raw, pos)
        body = raw[pos + 8:pos + 8 + size]
        if cid == b"fmt ":
            fmt = body
        elif cid == b"data":
            data = body
        pos += 8 + size + (size & 1)
    if fmt is None or data is None:
        raise ValueError(f"{Path(path).name} has no audio in it")
    tag, ch, rate, _bps, _align, bits = struct.unpack_from("<HHIIHH", fmt)
    if tag == 0xFFFE and len(fmt) >= 26:
        tag = struct.unpack_from("<H", fmt, 24)[0]
    n = len(data) // (ch * (bits // 8))
    data = data[:n * ch * (bits // 8)]
    if tag == 3 and bits == 32:
        a = np.frombuffer(data, "<f4").astype(np.float64)
    elif tag == 3 and bits == 64:
        a = np.frombuffer(data, "<f8").astype(np.float64)
    elif tag == 1 and bits == 8:
        a = (np.frombuffer(data, np.uint8).astype(np.float64) - 128) / 128
    elif tag == 1 and bits == 16:
        a = np.frombuffer(data, "<i2") / 32768.0
    elif tag == 1 and bits == 24:
        b = np.frombuffer(data, np.uint8).reshape(-1, 3).astype(np.int32)
        a = ((b[:, 0] | b[:, 1] << 8 | b[:, 2] << 16) << 8 >> 8) / 8388608.0
    elif tag == 1 and bits == 32:
        a = np.frombuffer(data, "<i4") / 2147483648.0
    else:
        raise ValueError(f"{Path(path).name} is a kind of wav this can't read (save it as 16-bit pcm)")
    return a.reshape(-1, ch), rate


def fit(a, rate, to_rate, to_ch, n=None):
    """resample and remix to the slot's format. n trims or pads to that many frames.
    returns (int16 array (frames, to_ch), trimmed?)."""
    if a.shape[1] != to_ch:
        a = np.repeat(a.mean(1, keepdims=True), to_ch, 1) if a.shape[1] == 1 or to_ch == 1 else a[:, :to_ch]
    if rate != to_rate and len(a):
        m = max(1, round(len(a) * to_rate / rate))
        t = np.arange(m) * rate / to_rate
        a = np.stack([np.interp(t, np.arange(len(a)), a[:, c]) for c in range(a.shape[1])], 1)
    trimmed = False
    if n is not None:
        if len(a) > n:
            a, trimmed = a[:n], True
        elif len(a) < n:
            a = np.concatenate([a, np.zeros((n - len(a), a.shape[1]))])
    return (np.clip(a, -1, 32767 / 32768) * 32768).round().astype(np.int16), trimmed


class Out:
    """writes the wavs and remembers where each came from."""

    def __init__(self, root):
        self.root = Path(root)
        self.sources = {}
        self.counts = {}

    def path(self, rel, ext):
        p = self.root / (rel + ext)
        p.parent.mkdir(parents=True, exist_ok=True)
        n = 1
        while p.exists():
            n += 1
            p = self.root / f"{rel}_{n}{ext}"
        return p

    def add(self, kind, rel, pcm, rate, src):
        if len(self.sources) >= MAX_SOUNDS or pcm is None or not len(pcm):
            return
        p = self.path(rel, ".wav")
        write_wav(p, pcm, rate)
        self.counts[kind] = self.counts.get(kind, 0) + 1
        self.sources[p.relative_to(self.root).as_posix()] = dict(src, sha1=sha1(p))

    def add_file(self, kind, rel, ext, data):
        p = self.path(rel, ext)
        p.write_bytes(data)
        self.counts[kind] = self.counts.get(kind, 0) + 1


def ffmpeg_decode(data, fmt=None, suffix=".bin"):
    """decode bytes with ffmpeg -> (int16 array (n, ch), rate)."""
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp) / f"in{suffix}", Path(tmp) / "out.wav"
        src.write_bytes(data)
        cmd = ["ffmpeg", "-v", "error", "-y"] + (["-f", fmt] if fmt else []) + ["-i", str(src), "-map", "0:a:0",
                                                                               "-c:a", "pcm_s16le", str(dst)]
        r = subprocess.run(cmd, capture_output=True, check=False)
        if r.returncode or not dst.exists():
            raise ValueError("ffmpeg couldn't decode it")
        a, rate = read_wav(dst)
    return (a * 32768).round().astype(np.int16), rate


# ---------------- SPU ADPCM (ps1 VAB/VAG, psp VAG) ----------------

SPU_K = np.array(sound.ADPCM_F + [(0, 0)] * 3, np.int32)


def spu_decode_many(bodies, batch=256):
    """decode SPU ADPCM bodies the way the sound chip does (psx-spx): shift 13-15 acts as 9, the
    filter needs the two samples before it, results clamp to 16 bits. bodies of similar length
    decode side by side in numpy; blocks flagged 7 and filters 5-7 sit past a sample's end and come
    out silent."""
    out = [None] * len(bodies)
    order = sorted(range(len(bodies)), key=lambda i: len(bodies[i]))
    for g in range(0, len(order), batch):
        idx = order[g:g + batch]
        nb = max(len(bodies[i]) // 16 for i in idx)
        if nb == 0:
            for i in idx:
                out[i] = np.zeros(0, np.int16)
            continue
        blk = np.zeros((len(idx), nb, 16), np.uint8)
        for r, i in enumerate(idx):
            n = len(bodies[i]) // 16
            blk[r, :n] = np.frombuffer(bodies[i][:n * 16], np.uint8).reshape(n, 16)
        shift = (blk[:, :, 0] & 15).astype(np.int32)
        shift[shift > 12] = 9
        filt = (blk[:, :, 0] >> 4).astype(np.int32)
        dead = (filt > 4) | (blk[:, :, 1] & 7 == 7)
        filt[dead] = 0
        nib = np.empty((len(idx), nb, 28), np.int32)
        nib[:, :, 0::2], nib[:, :, 1::2] = blk[:, :, 2:] & 15, blk[:, :, 2:] >> 4
        nib = (nib << 28) >> 28  # sign extend 4 bits
        res = (nib << 12) >> shift[:, :, None]
        res[dead] = 0
        k1, k2 = SPU_K[filt, 0], SPU_K[filt, 1]
        pcm = np.empty((len(idx), nb * 28), np.int32)
        s1 = np.zeros(len(idx), np.int32)
        s2 = np.zeros(len(idx), np.int32)
        for b in range(nb):
            a1, a2, rb = k1[:, b], k2[:, b], res[:, b]
            for j in range(28):
                v = np.clip(rb[:, j] + ((s1 * a1 + s2 * a2) >> 6), -32768, 32767)
                pcm[:, b * 28 + j] = v
                s2, s1 = s1, v
        for r, i in enumerate(idx):
            out[i] = pcm[r, :len(bodies[i]) // 16 * 28].astype(np.int16)
    return out


def spu_slot(body):
    """which 16-byte blocks of an existing body new audio may go into: skip a silent lead-in block,
    stop after the first end flag (anything after it never plays)."""
    nb = len(body) // 16
    first = 1 if nb > 1 and not any(body[2:16]) else 0
    last = nb
    for b in range(first, nb):
        if body[b * 16 + 1] & 0x01:
            last = b + 1
            break
    return first, last


def spu_encode_slot(body, pcm):
    """re-encode pcm (int16, mono) into the blocks of an existing body; flags stay as they were."""
    first, last = spu_slot(body)
    out = bytearray(body)
    h1 = h2 = 0
    for b in range(first, last):
        blk = pcm[(b - first) * 28:(b - first + 1) * 28].tolist()
        _e, f, shift, nibs, h1, h2 = sound.adpcm_unit(blk, h1, h2)
        out[b * 16] = (f << 4) | shift
        out[b * 16 + 2:b * 16 + 16] = bytes(nibs[i] | nibs[i + 1] << 4 for i in range(0, 28, 2))
    return bytes(out)


def spu_capacity(body):
    first, last = spu_slot(body)
    return (last - first) * 28


def spu_strip(pcm, body):
    """the decoded samples that belong to the slot (drops the lead-in and anything after the end)."""
    first, last = spu_slot(body)
    return pcm[first * 28:last * 28]


# ---------------- XA ADPCM (ps1 form 2 audio sectors) ----------------

XA_F = [(0, 0), (60, 0), (115, -52), (98, -55)]
XA_EDC = None


def form2_edc(sec):
    global XA_EDC
    if XA_EDC is None:
        import paint
        XA_EDC = paint.EDC
    edc = 0
    for x in sec[0x10:0x92C]:
        edc = (edc >> 8) ^ XA_EDC[(edc ^ x) & 0xFF]
    return edc


def xa_info(coding):
    return 2 if coding & 3 == 1 else 1, 18900 if coding & 0x0C else 37800, 8 if coding & 0x30 else 4


def xa_encode_sectors(sectors, pcm, ch):
    """write pcm (int16, (n, ch)) into the audio part of each raw sector, in order."""
    hist = [[0, 0] for _ in range(ch)]
    per = 18 * 8 * 28 // ch
    for s, sec in enumerate(sectors):
        chunk = pcm[s * per:(s + 1) * per]
        for g in range(18):
            base = 0x18 + g * 128
            params, nib = [0] * 8, [[0] * 28 for _ in range(8)]
            for u in range(8):
                c = u % ch
                k = g * (8 // ch) + u // ch
                blk = chunk[k * 28:(k + 1) * 28, c].tolist()
                _e, f, shift, nibs, h1, h2 = sound.adpcm_unit(blk, hist[c][0], hist[c][1], XA_F, rnd=32)
                hist[c] = [h1, h2]
                params[u], nib[u] = (f << 4) | shift, nibs
            sec[base + 4:base + 12] = bytes(params)
            sec[base:base + 4] = sec[base + 4:base + 8]
            sec[base + 12:base + 16] = sec[base + 8:base + 12]
            for j in range(28):
                for k in range(4):
                    sec[base + 16 + j * 4 + k] = nib[2 * k][j] | nib[2 * k + 1][j] << 4
        if sec[0x92C:0x930] != b"\0\0\0\0":  # form 2 EDC is optional; a disc that left it zero keeps it zero
            sec[0x92C:0x930] = struct.pack("<I", form2_edc(sec))


def runs(nums):
    """[1,3,5,7,20] -> [[1,2,4],[20,1,1]]: start, step, count."""
    out = []
    for x in nums:
        if out:
            s, step, c = out[-1]
            if c == 1 and x > s:
                out[-1] = [s, x - s, 2]
                continue
            if x == s + step * c:
                out[-1][2] += 1
                continue
        out.append([x, 1, 1])
    return out


def unruns(rs):
    return [s + step * i for s, step, c in rs for i in range(c)]


# ---------------- DS ----------------

IMA_STEP = np.array([7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60,
                     66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371,
                     408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707,
                     1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132,
                     7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623,
                     27086, 29794, 32767], np.int32)
IMA_IDX = np.array([-1, -1, -1, -1, 2, 4, 6, 8], np.int32)


STEP_L, IDX_L = IMA_STEP.tolist(), IMA_IDX.tolist()


def ima_decode_one(block):
    """one block in plain python: faster than numpy when there's only one row."""
    pred = struct.unpack_from("<h", block)[0]
    idx = min(88, block[2])
    out = []
    for b in block[4:]:
        for n in (b & 15, b >> 4):
            step = STEP_L[idx]
            diff = step >> 3
            if n & 1:
                diff += step >> 2
            if n & 2:
                diff += step >> 1
            if n & 4:
                diff += step
            pred = max(pred - diff, -0x7FFF) if n & 8 else min(pred + diff, 0x7FFF)
            idx = min(88, max(0, idx + IDX_L[n & 7]))
            out.append(pred)
    return np.array(out, np.int16)


def ima_encode_one(x, pred, idx):
    out = bytearray(struct.pack("<hBB", pred, idx, 0))
    codes = []
    for v in x.tolist():
        step = STEP_L[idx]
        d = v - pred
        code = 8 if d < 0 else 0
        d = abs(d)
        diff = step >> 3
        for bit, part in ((4, step), (2, step >> 1), (1, step >> 2)):
            if d >= part:
                code |= bit
                d -= part
                diff += part
        pred = max(pred - diff, -0x7FFF) if code & 8 else min(pred + diff, 0x7FFF)
        idx = min(88, max(0, idx + IDX_L[code & 7]))
        codes.append(code)
    out += bytes(codes[i] | codes[i + 1] << 4 for i in range(0, len(codes), 2))
    return bytes(out)


def ima_decode(blocks):
    """DS IMA-ADPCM. blocks: equal-length byte strings, each a 4-byte header (start value, step
    index) then nibbles low first. decoded side by side, one block per row."""
    if len(blocks) < 8:
        return np.stack([ima_decode_one(b) for b in blocks])
    arr = np.frombuffer(b"".join(blocks), np.uint8).reshape(len(blocks), -1)
    pred = arr[:, 0].astype(np.int32) | (arr[:, 1].astype(np.int32) << 8)
    pred = (pred << 16) >> 16
    idx = np.clip(arr[:, 2].astype(np.int32), 0, 88)
    body = arr[:, 4:]
    nib = np.empty((len(blocks), body.shape[1] * 2), np.int32)
    nib[:, 0::2], nib[:, 1::2] = body & 15, body >> 4
    out = np.empty(nib.shape, np.int16)
    for j in range(nib.shape[1]):
        n = nib[:, j]
        step = IMA_STEP[idx]
        diff = (step >> 3) + np.where(n & 1, step >> 2, 0) + np.where(n & 2, step >> 1, 0) + np.where(n & 4, step, 0)
        pred = np.where(n & 8, np.maximum(pred - diff, -0x7FFF), np.minimum(pred + diff, 0x7FFF))
        idx = np.clip(idx + IMA_IDX[n & 7], 0, 88)
        out[:, j] = pred
    return out


def ima_encode(x, pred, idx):
    """x: int array (rows, n) with n even; pred/idx: each row's starting state. returns rows of bytes
    (header + nibbles) that ima_decode turns back into x."""
    rows = x.shape[0]
    if rows < 8:
        return [ima_encode_one(x[r], int(pred[r]), int(idx[r])) for r in range(rows)]
    pred, idx = pred.astype(np.int32).copy(), idx.astype(np.int32).copy()
    head = np.zeros((rows, 4), np.uint8)
    head[:, 0], head[:, 1], head[:, 2] = pred & 0xFF, (pred >> 8) & 0xFF, idx
    nib = np.empty(x.shape, np.uint8)
    for j in range(x.shape[1]):
        step = IMA_STEP[idx]
        d = x[:, j].astype(np.int32) - pred
        code = np.where(d < 0, 8, 0)
        d = np.abs(d)
        diff = step >> 3
        for bit, part in ((4, step), (2, step >> 1), (1, step >> 2)):
            hit = d >= part
            code = code | np.where(hit, bit, 0)
            d = np.where(hit, d - part, d)
            diff = diff + np.where(hit, part, 0)
        pred = np.where(code & 8, np.maximum(pred - diff, -0x7FFF), np.minimum(pred + diff, 0x7FFF))
        idx = np.clip(idx + IMA_IDX[code & 7], 0, 88)
        nib[:, j] = code
    packed = nib[:, 0::2] | (nib[:, 1::2] << 4)
    return [bytes(r) for r in np.concatenate([head, packed], 1)]


def ima_start(x):
    """a step index that suits the first few samples of a block."""
    d = np.abs(np.diff(x[:, :9].astype(np.int32), axis=1)).mean(1) if x.shape[1] > 1 else np.zeros(len(x))
    return np.clip(np.searchsorted(IMA_STEP, d), 0, 88)


def ds_decode(wave_type, blocks):
    """WaveType 0 PCM8, 1 PCM16, 2 IMA-ADPCM. blocks: one channel's blocks."""
    if wave_type == 0:
        return np.frombuffer(b"".join(blocks), np.int8).astype(np.int16) << 8
    if wave_type == 1:
        raw = b"".join(blocks)
        return np.frombuffer(raw[:len(raw) // 2 * 2], "<i2").copy()
    full = [b for b in blocks if len(b) == len(blocks[0])]
    parts = [ima_decode(full).reshape(-1)] if full else []
    parts += [ima_decode([b])[0] for b in blocks[len(full):] if len(b) > 4]
    return np.concatenate(parts) if parts else np.zeros(0, np.int16)


def ds_encode(wave_type, x, per_block):
    """x: int16 one channel. returns blocks of per_block samples (the last one shorter)."""
    starts = range(0, len(x), per_block)
    if wave_type == 0:
        return [(x[s:s + per_block] >> 8).astype(np.int8).tobytes() for s in starts]
    if wave_type == 1:
        return [x[s:s + per_block].astype("<i2").tobytes() for s in starts]
    nfull = len(x) // per_block
    out = []
    if nfull:
        m = x[:nfull * per_block].reshape(nfull, per_block).astype(np.int32)
        prev = np.concatenate([[m[0, 0]], x[per_block - 1:nfull * per_block - 1:per_block]])
        out = ima_encode(m, prev, ima_start(m))
    rest = x[nfull * per_block:]
    if len(rest):
        r = np.concatenate([rest, np.zeros(len(rest) & 1, np.int16)]).astype(np.int32)[None]
        prev = np.array([x[nfull * per_block - 1] if nfull else r[0, 0]])
        out += ima_encode(r, prev, ima_start(r))
    return out


def sdat_parse(data):
    """the SDAT's own tables: names, file ids, FAT. returns (entries, fat).
    entries: list of (kind, name, file id); fat: {file id: (offset, size)}."""
    symb_off, _ss, info_off, _is, fat_off = struct.unpack_from("<IIIII", data, 0x10)
    names = {}
    if symb_off:
        for rec in (0, 1, 2, 3, 7):
            r = symb_off + struct.unpack_from("<I", data, symb_off + 8 + rec * 4)[0]
            count = struct.unpack_from("<I", data, r)[0]
            step = 8 if rec == 1 else 4
            for i in range(count):
                o = struct.unpack_from("<I", data, r + 4 + i * step)[0]
                if o:
                    end = data.index(b"\0", symb_off + o)
                    names[(rec, i)] = data[symb_off + o:end].decode("ascii", "replace")
    kinds = {0: "sseq", 1: "ssar", 2: "sbnk", 3: "swar", 7: "strm"}
    entries = []
    for rec, kind in kinds.items():
        r = info_off + struct.unpack_from("<I", data, info_off + 8 + rec * 4)[0]
        count = struct.unpack_from("<I", data, r)[0]
        for i in range(count):
            o = struct.unpack_from("<I", data, r + 4 + i * 4)[0]
            if o:
                fid = struct.unpack_from("<H", data, info_off + o)[0]
                entries.append((kind, names.get((rec, i), f"{kind.upper()}_{i:03d}"), fid))
    nfat = struct.unpack_from("<I", data, fat_off + 8)[0]
    fat = {i: struct.unpack_from("<II", data, fat_off + 12 + i * 16) for i in range(nfat)}
    return entries, fat


def sdat_replace(data, new):
    """rebuild an SDAT's FILE block with some files swapped ({file id: bytes}). files keep their order
    and alignment; ones before the first change don't move."""
    _sy, _ss, _io, _is, fat_off, _fs, file_off, _fsz = struct.unpack_from("<8I", data, 0x10)
    _entries, fat = sdat_parse(data)
    order = sorted({off for off, _size in fat.values()})
    out = bytearray(data[:order[0] if order else file_off + 16])
    moved, shift = {}, 0
    for off in order:
        fids = [i for i, (o, _s) in fat.items() if o == off]
        size = max(fat[i][1] for i in fids)
        blob = next((new[i] for i in fids if i in new), data[off:off + size])
        if off + shift < len(out):  # an earlier file grew into this one: move along, 32-byte aligned
            shift += (len(out) - off - shift + 31) // 32 * 32
        out += bytes(off + shift - len(out))
        moved[off] = (len(out), len(blob))
        out += blob
    out += bytes((-len(out)) % 32)
    for i, (off, _size) in fat.items():
        noff, nsize = moved[off]
        struct.pack_into("<II", out, fat_off + 12 + i * 16, noff, nsize)
    struct.pack_into("<I", out, 8, len(out))
    struct.pack_into("<II", out, 0x28, file_off, len(out) - file_off)
    struct.pack_into("<I", out, file_off + 4, len(out) - file_off)
    return bytes(out)


MIDI_PPQN = 48


def sseq_midi(first, events, max_ticks=48 * 4 * 600):
    """play an SSEQ event list out as midi, one track per sequence track. loops play once."""
    import ndspy.soundSequence as S
    pos = {id(e): i for i, e in enumerate(events)}
    tracks = {0: first}
    for e in events:
        if isinstance(e, S.BeginTrackSequenceEvent) and e.firstEvent is not None:
            tracks.setdefault(e.trackNumber, e.firstEvent)
    chunks = []
    for tn, start in sorted(tracks.items()):
        ch = tn & 15
        ev = []  # (tick, order, bytes)
        tick, i, wait, steps = 0, pos.get(id(start)), True, 0
        calls, loops = [], []
        while i is not None and i < len(events) and tick < max_ticks and steps < 200000:
            steps += 1
            e = events[i]
            nxt = i + 1
            if isinstance(e, S.NoteSequenceEvent):
                ev.append((tick, 1, bytes([0x90 | ch, e.pitch & 127, max(1, e.velocity)])))
                ev.append((tick + e.duration, 0, bytes([0x80 | ch, e.pitch & 127, 0])))
                if wait:
                    tick += e.duration
            elif isinstance(e, S.RestSequenceEvent):
                tick += e.duration
            elif isinstance(e, S.InstrumentSwitchSequenceEvent):
                ev.append((tick, 0, bytes([0xC0 | ch, e.instrumentID & 127])))
            elif isinstance(e, S.TempoSequenceEvent) and e.value:
                us = 60000000 // e.value
                ev.append((tick, 0, b"\xff\x51\x03" + us.to_bytes(3, "big")))
            elif isinstance(e, S.TrackVolumeSequenceEvent):
                ev.append((tick, 0, bytes([0xB0 | ch, 7, e.value & 127])))
            elif isinstance(e, S.PanSequenceEvent):
                ev.append((tick, 0, bytes([0xB0 | ch, 10, e.value & 127])))
            elif isinstance(e, S.ExpressionSequenceEvent):
                ev.append((tick, 0, bytes([0xB0 | ch, 11, e.value & 127])))
            elif isinstance(e, S.MonoPolySequenceEvent):
                wait = bool(e.value)
            elif isinstance(e, S.CallSequenceEvent) and e.destination is not None:
                calls.append(nxt)
                nxt = pos.get(id(e.destination))
            elif isinstance(e, S.ReturnSequenceEvent):
                nxt = calls.pop() if calls else None
            elif isinstance(e, S.BeginLoopSequenceEvent):
                loops.append([nxt, max(1, e.loopCount) - 1])
            elif isinstance(e, S.EndLoopSequenceEvent) and loops:
                if loops[-1][1] > 0:
                    loops[-1][1] -= 1
                    nxt = loops[-1][0]
                else:
                    loops.pop()
            elif isinstance(e, S.JumpSequenceEvent):
                dest = pos.get(id(e.destination)) if e.destination is not None else None
                nxt = dest if dest is not None and dest > i else None  # a jump back is the song's loop
            elif isinstance(e, S.EndTrackSequenceEvent):
                nxt = None
            i = nxt
        if not any(b[0] & 0xF0 == 0x90 for _t, _o, b in ev) and tn:
            continue
        ev.sort(key=lambda t: (t[0], t[1]))
        body, last = bytearray(), 0
        for t, _o, b in ev:
            body += midi_vlq(t - last) + b
            last = t
        body += b"\x00\xff\x2f\x00"
        chunks.append(b"MTrk" + struct.pack(">I", len(body)) + bytes(body))
    if not chunks:
        return None
    return b"MThd" + struct.pack(">IHHH", 6, 1, len(chunks), MIDI_PPQN) + b"".join(chunks)


def midi_vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append(0x80 | (n & 0x7F))
        n >>= 7
    return bytes(reversed(out))


def rip_ds(path, out):
    import ndspy.rom
    import ndspy.soundSequence
    import ndspy.soundSequenceArchive
    import ndspy.soundStream
    import ndspy.soundWaveArchive
    rom = ndspy.rom.NintendoDSRom.fromFile(str(path))
    sdats = [(i, f) for i, f in enumerate(rom.files) if f[:4] == b"SDAT"]
    if not sdats:
        fail("this game has no SDAT sound archive (it keeps its sounds its own way)")
    for idx, data in sdats:
        data = bytes(data)
        rom_name = rom.filenames.filenameOf(idx) or f"file_{idx}"
        top = safe(Path(rom_name).stem)
        entries, fat = sdat_parse(data)
        done = set()
        for kind, name, fid in entries:
            if fid not in fat or (kind, fid) in done:
                continue
            done.add((kind, fid))
            off, size = fat[fid]
            blob = data[off:off + size]
            src = {"t": kind, "sdat": rom_name, "fid": fid}
            try:
                if kind == "strm":
                    st = ndspy.soundStream.STRM(blob)
                    chans = [ds_decode(int(st.waveType), c) for c in st.channels]
                    n = min(len(c) for c in chans) if chans else 0
                    pcm = np.stack([c[:n] for c in chans], 1) if chans else None
                    out.add("streams", f"{top}/streams/{safe(name)}", pcm, st.sampleRate, src)
                elif kind == "swar":
                    sw = ndspy.soundWaveArchive.SWAR(blob)
                    for wi, w in enumerate(sw.waves):
                        out.add("samples", f"{top}/samples/{safe(name)}/{wi:03d}",
                                ds_decode(int(w.waveType), [w.data]), w.sampleRate, dict(src, i=wi))
                elif kind == "sseq":
                    sq = ndspy.soundSequence.SSEQ(blob)
                    sq.parse()
                    if sq.events:
                        mid = sseq_midi(sq.events[0], sq.events)
                        if mid:
                            out.add_file("sequences", f"{top}/sequences/{safe(name)}", ".mid", mid)
                elif kind == "ssar":
                    sa = ndspy.soundSequenceArchive.SSAR(blob)
                    sa.parse()
                    for si, (sname, seq) in enumerate(sa.sequences):
                        if seq is None or seq.firstEvent is None:
                            continue
                        mid = sseq_midi(seq.firstEvent, sa.events)
                        if mid:
                            out.add_file("sequences", f"{top}/sequences/{safe(name)}/{safe(sname or str(si))}",
                                         ".mid", mid)
            except (ValueError, AssertionError, struct.error, IndexError, KeyError, RecursionError):
                continue


def dub_ds(game, folder, dest, edits):
    import ndspy.rom
    import ndspy.soundStream
    import ndspy.soundWave
    import ndspy.soundWaveArchive
    rom = ndspy.rom.NintendoDSRom.fromFile(str(game))
    by_sdat = {}
    for rel, info, a, rate in edits:
        by_sdat.setdefault(info["sdat"], []).append((rel, info, a, rate))
    done, skipped = 0, []
    for rom_name, items in by_sdat.items():
        idx = rom.filenames.idOf(rom_name)
        data = bytes(rom.files[idx])
        _entries, fat = sdat_parse(data)
        new, swars = {}, {}
        for rel, info, a, rate in items:
            fid = info["fid"]
            off, size = fat[fid]
            try:
                if info["t"] == "strm":
                    st = ndspy.soundStream.STRM(data[off:off + size])
                    wt = int(st.waveType)
                    pcm, _t = fit(a, rate, st.sampleRate, len(st.channels))
                    if wt == 2 and len(pcm) & 1:
                        pcm = np.concatenate([pcm, np.zeros((1, pcm.shape[1]), np.int16)])
                    per = st.samplesPerBlock
                    st.channels = [ds_encode(wt, pcm[:, c], per) for c in range(pcm.shape[1])]
                    st.samplesInLastBlock = len(pcm) - (len(st.channels[0]) - 1) * per
                    if st.loopOffset >= len(pcm):
                        st.loopOffset = 0
                    new[fid] = st.save()[0]
                elif info["t"] == "swar":
                    sw = swars.get(fid) or ndspy.soundWaveArchive.SWAR(data[off:off + size])
                    swars[fid] = sw
                    w = sw.waves[info["i"]]
                    wt = int(w.waveType)
                    unit = {0: 4, 1: 2, 2: 8}[wt]
                    pcm, _t = fit(a, rate, w.sampleRate, 1)
                    x = np.concatenate([pcm[:, 0], np.zeros((-len(pcm)) % unit, np.int16)])
                    if wt == 2:
                        r = x.astype(np.int32)[None]
                        body = ima_encode(r, r[:, 0], ima_start(r))[0]
                        head_words = 1
                    else:
                        body = ds_encode(wt, x, len(x))[0]
                        head_words = 0
                    w.data = body
                    if w.loopOffset * 4 >= len(body):
                        w.loopOffset = head_words
                    w.totalLength = len(body) // 4
                    saved = sw.save()
                    new[fid] = saved[0] if isinstance(saved, tuple) else saved
                done += 1
            except (ValueError, AssertionError, struct.error, IndexError, KeyError) as e:
                skipped.append(f"{rel} ({e})")
        if new:
            rom.files[idx] = sdat_replace(data, new)
    if done:
        data = rom.save()
        # ndspy packs the rom tighter than the cart; melonDS hangs on a size that isn't a power of two
        size = 1 << (max(len(data), os.path.getsize(game)) - 1).bit_length()
        Path(dest).write_bytes(data + b"\xff" * (size - len(data)))
    return done, skipped, []


# ---------------- PS1 ----------------

class RawIso:
    """a raw 2352-byte-sector .bin seen through the 2048-byte iso view (for iso.walk)."""

    def __init__(self, f):
        self.f, self.pos = f, 0

    def seek(self, p):
        self.pos = p

    def read(self, n):
        out = bytearray()
        while n > 0:
            s, o = divmod(self.pos, 2048)
            take = min(n, 2048 - o)
            self.f.seek(s * 2352 + 24 + o)
            out += self.f.read(take)
            self.pos, n = self.pos + take, n - take
        return bytes(out)


def parse_cue(cue):
    """[(file name, track number, kind, index 01 byte offset)] for a cue with one file per track."""
    tracks, cur = [], None
    for line in Path(cue).read_text(errors="replace", encoding="utf-8").splitlines():
        w = line.strip().split()
        if not w:
            continue
        if w[0].upper() == "FILE" and line.count('"') >= 2:
            cur = line.split('"')[1]
            if not cur or cur in (".", "..") or Path(cur).name != cur or "\\" in cur:
                fail(f"the cue points at {cur!r}, which isn't a file beside it")
        elif w[0].upper() == "TRACK" and len(w) >= 3:
            tracks.append([cur, int(w[1]), w[2].upper(), 0])
        elif w[0].upper() == "INDEX" and len(w) >= 3 and w[1] == "01" and tracks:
            m, s, fr = (int(x) for x in w[2].split(":"))
            tracks[-1][3] = ((m * 60 + s) * 75 + fr) * 2352
    return tracks


def find_cue(path):
    path = Path(path)
    if path.suffix.lower() == ".cue":
        return path
    for c in sorted(path.parent.glob("*.cue")):
        if f'"{path.name}"' in c.read_text(errors="replace", encoding="utf-8"):
            return c
    return None


def ps1_layout(binf):
    """sector map of a raw data track: form-1 sector list (rip's user-data view), iso files."""
    import iso
    n = os.path.getsize(binf) // 2352
    raw = np.memmap(binf, np.uint8, "r", shape=(n, 2352))
    mode, sub = np.asarray(raw[:, 15]), np.asarray(raw[:, 18])
    form1 = np.nonzero(~((mode == 2) & ((sub & 0x20) != 0)))[0]
    with open(binf, "rb") as f:
        try:
            files, _ext, _vol = iso.walk(RawIso(f))
        except (ValueError, IndexError, struct.error):
            files = {}
    return raw, form1, files


def vb_fits(flags, at, sizes):
    """does a VAB body start here? every sample in it has to end on a block with the end flag."""
    if at % 16 or not sizes:
        return False
    b = at // 16
    for size in sizes:
        n = size // 16
        # the end bit sits on a sample's last block (and the one before, when a flag-7 block closes it),
        # never earlier
        if n and (b + n > len(flags) or not flags[b + n - 1] & 1 or (flags[b:max(b, b + n - 2)] & 1).any()):
            return False
        b += n
    return True


def vb_search(flags, sizes, limit=8):
    """find a VAB body anywhere on the disc by the end flags its sample sizes predict."""
    cum = np.cumsum([s // 16 for s in sizes])
    if not len(cum) or cum[-1] < 4:
        return []
    cand = np.arange(len(flags) - cum[-1] + 1)
    for c in cum:
        cand = cand[(flags[cand + c - 1] & 1) == 1]
        if not len(cand):
            return []
    if len(cand) > 4096:
        return []
    hits = [int(c) * 16 for c in cand if vb_fits(flags, int(c) * 16, sizes)]
    return hits if len(hits) < limit else []  # too many hits means it proves nothing


def rip_ps1(path, out):
    cue = find_cue(path)
    tracks = parse_cue(cue) if cue else []
    data_bin = (cue.parent / tracks[0][0]) if tracks and tracks[0][0] else Path(path)
    if Path(path).suffix.lower() == ".bin" and not cue:
        data_bin = Path(path)
    if len(tracks) > 1 and len({t[0] for t in tracks}) == 1:
        fail("this cue keeps every track in one bin; cart only reads games with one file per track")
    # CD-DA: each audio track in its own file
    files_seen = set()
    for name, num, kind, off in tracks:
        if kind != "AUDIO" or not name or name in files_seen:
            continue
        files_seen.add(name)
        f = cue.parent / name
        if not f.exists():
            continue
        raw = f.read_bytes()[off:]
        pcm = np.frombuffer(raw[:len(raw) // 4 * 4], "<i2").reshape(-1, 2)
        out.add("cd tracks", f"cd/track_{num:02d}", pcm, 44100, {"t": "cdda", "file": name, "track": num,
                                                                 "pregap": off})
    raw, form1, files = ps1_layout(data_bin)
    owner = sorted((lba, max(1, -(-size // 2048)), p) for p, _r, lba, size in files.values())

    def owner_of(s):
        lo, hi = 0, len(owner) - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            lba, cnt, p = owner[mid]
            if s < lba:
                hi = mid - 1
            elif s >= lba + cnt:
                lo = mid + 1
            else:
                return p
        return None

    # XA: form 2 sectors with the audio bit, grouped per file, file number and channel
    sub = np.asarray(raw[:, 16:20])
    audio = np.nonzero((np.asarray(raw[:, 15]) == 2) & ((sub[:, 2] & 0x24) == 0x24))[0]
    groups = {}
    for s in audio.tolist():
        key = (owner_of(s) or "loose", int(sub[s, 0]), int(sub[s, 1]))
        groups.setdefault(key, []).append(s)
    for (owner_name, fnum, chan), secs in sorted(groups.items(), key=lambda kv: kv[1][0]):
        coding = int(sub[secs[0], 3])
        ch, rate, bits = xa_info(coding)
        if bits != 4:
            out.counts["xa skipped (8-bit)"] = out.counts.get("xa skipped (8-bit)", 0) + 1
            continue
        blob = b"".join(raw[s].tobytes() for s in secs)
        try:
            pcm, _r = ffmpeg_decode(blob, "psxstr", ".str")
        except ValueError:
            continue
        if pcm.shape[1] != ch:
            pcm = pcm[:, :ch]
        multi = len({k[1] for k in groups if k[0] == owner_name}) > 1
        rel = f"xa/{safe(owner_name)}" + (f"_file{fnum}" if multi else "") + f"_ch{chan}"
        out.add("xa streams", rel, pcm, rate, {"t": "xa", "sectors": runs(secs), "ch": ch})
    # VAB banks (VH header + VB body, together or as sibling files) and loose VAG files, in the
    # same 2048-byte user view rip and paint use
    user = np.asarray(raw[form1][:, 24:24 + 2048]).tobytes()
    inv = {int(s): i for i, s in enumerate(form1.tolist())}
    by_lba = {lba: p for p, _r, lba, _size in files.values()}
    upper = {p.upper(): (p, lba, size) for p, _r, lba, size in files.values()}
    bodies, metas = [], []
    flags = np.frombuffer(user, np.uint8)[1::16]
    starts = sorted((inv[lba] * 2048, p) for p, _r, lba, _size in files.values() if lba in inv)
    i = 0
    while True:
        i = user.find(b"pBAV", i)
        if i < 0:
            break
        try:
            ps, _ts, vs = struct.unpack_from("<HHH", user, i + 0x12)
            vh = 0x20 + 0x800 + ps * 0x200 + 0x200
            if not (0 < ps <= 128 and 0 < vs <= 255) or i + vh > len(user):
                i += 4
                continue
            sizes = [v << 3 for v in struct.unpack_from("<256H", user, i + vh - 0x200)[1:vs + 1]]
            near = []  # where the body usually is: right after the header, or the sibling .VB file
            name = by_lba.get(int(form1[i // 2048])) if i % 2048 == 0 else None
            if name and name.upper().endswith(".VH"):
                vb = upper.get(name.upper()[:-1] + "B")
                if vb and vb[1] in inv:
                    near.append(inv[vb[1]] * 2048)
            near.append(i + vh)
            copies = [b for b in near if vb_fits(flags, b, sizes)] or vb_search(flags, sizes)
            k = bisect.bisect_right(starts, (i, "\uffff")) - 1
            owner_name = starts[k][1] if k >= 0 else None
            label = (safe(Path(owner_name).with_suffix("").as_posix()) + (f"_{i - starts[k][0]:x}" if i != starts[k][0]
                     else "")) if owner_name else f"vab_{i:08x}"
            if not copies:
                out.counts["vab banks with no samples found"] = out.counts.get("vab banks with no samples found", 0) + 1
                i += vh
                continue
            at = 0
            for n, size in enumerate(sizes):
                if size:
                    where = [c + at for c in copies]
                    bodies.append(user[where[0]:where[0] + size])
                    metas.append((f"vab/{label}/{n:03d}", {"t": "vag", "at": where[0], "also": where[1:],
                                                           "size": size, "rate": 22050}))
                at += size
            i += vh
        except struct.error:
            i += 4
    i = 0
    while True:
        i = user.find(b"VAGp", i)
        if i < 0:
            break
        size, rate = struct.unpack_from(">II", user, i + 12)
        if 16 <= size <= 1 << 24 and 1000 <= rate <= 96000 and i + 48 + size <= len(user):
            bodies.append(user[i + 48:i + 48 + size])
            metas.append((f"vag/vag_{i:08x}", {"t": "vag", "at": i + 48, "size": size, "rate": rate}))
        i += 4
    for (rel, src), body, pcm in zip(metas, bodies, spu_decode_many(bodies), strict=True):
        out.add("vab samples" if rel.startswith("vab/") else "vag files", rel, spu_strip(pcm, body),
                src["rate"], src)


def dub_ps1(game, folder, dest, edits, new_cue):
    import paint
    # cart has this write into <game>.part and renames it once it's done; tracks and the cue use the final name
    final = Path(str(dest).removesuffix(".part"))
    cue = find_cue(game)
    done, skipped, trimmed = 0, [], []
    new_tracks = {}
    with open(dest, "r+b") as f:
        disc = paint.Ps1Disc(f)
        for rel, info, a, rate in edits:
            try:
                if info["t"] == "cdda":
                    pcm, _t = fit(a, rate, 44100, 2)
                    head = (cue.parent / info["file"]).read_bytes()[:info["pregap"]]
                    body = head + pcm.astype("<i2").tobytes()
                    body += bytes((-len(body)) % 2352)
                    name = f"{final.stem} (Track {info['track']:02d}).bin"
                    (Path(dest).parent / name).write_bytes(body)
                    new_tracks[info["file"]] = name
                elif info["t"] == "xa":
                    secs = unruns(info["sectors"])
                    raws = []
                    for s in secs:
                        f.seek(s * 2352)
                        raws.append(bytearray(f.read(2352)))
                    ch = info["ch"]
                    per = 18 * 8 * 28 // ch
                    rate_out = xa_info(raws[0][0x13])[1]
                    pcm, t = fit(a, rate, rate_out, ch, per * len(secs))
                    xa_encode_sectors(raws, pcm, ch)
                    for s, sec in zip(secs, raws, strict=True):
                        f.seek(s * 2352)
                        f.write(sec)
                    if t:
                        trimmed.append(rel)
                elif info["t"] == "vag":
                    body = disc.read(info["at"], info["size"])
                    pcm, t = fit(a, rate, info["rate"], 1, spu_capacity(body))
                    data = spu_encode_slot(body, pcm[:, 0])
                    for at in [info["at"], *info.get("also", [])]:
                        disc.write(at, data)
                    if t:
                        trimmed.append(rel)
                else:
                    raise ValueError("unknown kind")
                done += 1
            except (ValueError, OSError, struct.error, IndexError, KeyError) as e:
                skipped.append(f"{rel} ({e})")
        disc.finish()
    if cue:
        lines = []
        tracks = parse_cue(cue)
        data_name = tracks[0][0] if tracks else None
        for line in cue.read_text(errors="replace", encoding="utf-8").splitlines():
            if line.strip().upper().startswith("FILE") and line.count('"') >= 2:
                name = line.split('"')[1]
                rep = final.name if name == data_name else new_tracks.get(name, name)
                line = line.replace(f'"{name}"', f'"{rep}"')
            lines.append(line)
        Path(new_cue).write_text("\n".join(lines) + "\n", encoding="utf-8")
    return done, skipped, trimmed


# ---------------- PSP ----------------

def rip_psp(path, out):
    import iso
    with open(path, "rb") as f:
        try:
            files, _e, _v = iso.walk(f)
        except (ValueError, struct.error):
            files = {}
        m = mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ)
    owner = sorted((lba * 2048, size, p) for p, _r, lba, size in files.values())
    starts = [o for o, _s, _p in owner]

    def name_at(off):
        k = bisect.bisect_right(starts, off) - 1
        if k >= 0 and off < owner[k][0] + max(owner[k][1], 1):
            return owner[k][2], off - owner[k][0]
        return None, off

    def label(kind, off):
        p, inner = name_at(off)
        return f"{kind}/{safe(p)}" + (f"_{inner:x}" if inner else "") if p else f"{kind}/at_{off:09x}"

    bodies, metas = [], []
    i = 0
    while True:
        i = m.find(b"VAGp", i)
        if i < 0:
            break
        size, rate = struct.unpack_from(">II", m, i + 12)
        chans = m[i + 0x1E]
        if 16 <= size <= 1 << 26 and 1000 <= rate <= 96000 and i + 48 + size <= len(m) and chans <= 1:
            bodies.append(bytes(m[i + 48:i + 48 + size]))
            metas.append((label("vag", i), {"t": "vag", "at": i + 48, "size": size, "rate": rate}))
            i += 48 + size // 16 * 16
        else:
            i += 4
    for (rel, src), body, pcm in zip(metas, bodies, spu_decode_many(bodies), strict=True):
        out.add("vag", rel, spu_strip(pcm, body), src["rate"], src)
    del bodies
    at3 = []
    i = 0
    while True:
        i = m.find(b"RIFF", i)
        if i < 0:
            break
        if m[i + 8:i + 16] != b"WAVEfmt ":
            i += 4
            continue
        size = struct.unpack_from("<I", m, i + 4)[0] + 8
        if size < 44 or i + size > len(m):
            i += 4
            continue
        tag, ch, rate, _bps, _align, bits = struct.unpack_from("<HHIIHH", m, i + 20)
        sub = struct.unpack_from("<H", m, i + 44)[0] if tag == 0xFFFE else tag
        if tag == 1 or (tag == 0xFFFE and sub == 1):
            pos = i + 12
            while pos + 8 <= i + size:
                cid, csz = struct.unpack_from("<4sI", m, pos)
                if cid == b"data":
                    break
                pos += 8 + csz + (csz & 1)
            if bits == 16 and pos + 8 <= i + size and 1 <= ch <= 2:
                dlen = min(csz, i + size - pos - 8) // (2 * ch) * 2 * ch
                pcm = np.frombuffer(m[pos + 8:pos + 8 + dlen], "<i2").reshape(-1, ch)
                out.add("wav", label("wav", i), pcm, rate,
                        {"t": "pcm", "at": pos + 8, "size": dlen, "rate": rate, "ch": ch})
        else:
            at3.append((i, size))
        i += size
    def dec(job):
        off, size = job
        try:
            return off, ffmpeg_decode(bytes(m[off:off + size]), None, ".at3")
        except ValueError:
            return off, None
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as pool:
        for off, res in pool.map(dec, at3):
            if res is not None:
                out.add("at3 (rip only)", label("at3", off), res[0], res[1], {"t": "at3", "at": off})
    m.close()


def dub_psp(dest, edits):
    done, skipped, trimmed = 0, [], []
    with open(dest, "r+b") as f:
        for rel, info, a, rate in edits:
            try:
                if info["t"] == "at3":
                    raise ValueError("ATRAC3 has no free encoder, so .at3 sounds are rip-only")
                if info["t"] == "vag":
                    f.seek(info["at"])
                    body = f.read(info["size"])
                    pcm, t = fit(a, rate, info["rate"], 1, spu_capacity(body))
                    f.seek(info["at"])
                    f.write(spu_encode_slot(body, pcm[:, 0]))
                elif info["t"] == "pcm":
                    pcm, t = fit(a, rate, info["rate"], info["ch"], info["size"] // (2 * info["ch"]))
                    f.seek(info["at"])
                    f.write(pcm.astype("<i2").tobytes())
                else:
                    raise ValueError("unknown kind")
                if t:
                    trimmed.append(rel)
                done += 1
            except (ValueError, OSError, struct.error, KeyError) as e:
                skipped.append(f"{rel} ({e})")
    return done, skipped, trimmed


# ---------------- main ----------------

def console_of(path):
    ext = Path(path).suffix.lower()
    return {".nds": "ds", ".cue": "ps1", ".bin": "ps1", ".iso": "psp"}.get(ext)


def cmd_rip(game, dest):
    out = Out(dest)
    console = console_of(game)
    if console == "ds":
        rip_ds(game, out)
    elif console == "ps1":
        rip_ps1(game, out)
    elif console == "psp":
        rip_psp(game, out)
    else:
        fail(f"can't pull sounds from {Path(game).suffix} files")
    if not out.counts:
        fail("found no sounds this game stores in a standard format")
    (Path(dest) / "sound.json").write_text(json.dumps({"game": Path(game).name, "sounds": out.sources}) + "\n", encoding="utf-8")
    print(" ".join(f"{v} {k}" for k, v in sorted(out.counts.items())))


def cmd_dub(game, folder, dest, new_cue=None):
    meta = json.loads((Path(folder) / "sound.json").read_text(encoding="utf-8"))
    edits, bad = [], []
    for rel, info in meta["sounds"].items():
        p = Path(folder) / rel
        if not p.exists() or sha1(p) == info.get("sha1"):
            continue
        try:
            a, rate = read_wav(p)
        except ValueError as e:
            bad.append(str(e))
            continue
        edits.append((rel, info, a, rate))
    if not edits:
        fail(bad[0] if bad else f"none of the wavs in {Path(folder).name} were changed")
    console = console_of(game)
    if console == "ds":
        done, skipped, trimmed = dub_ds(game, folder, dest, edits)
    elif console == "ps1":
        done, skipped, trimmed = dub_ps1(game, folder, dest, edits, new_cue)
    else:
        done, skipped, trimmed = dub_psp(dest, edits)
    skipped += bad
    if not done:
        fail("no sound could go back in: " + "; ".join(skipped[:3]))
    msg = f"{done} sound{'s' if done != 1 else ''} dubbed in"
    if trimmed:
        msg += f", {len(trimmed)} cut short to fit the old slot: " + ", ".join(trimmed[:3])
    if skipped:
        msg += f", {len(skipped)} skipped: " + "; ".join(skipped[:3])
    print(msg)


def main():
    if len(sys.argv) >= 4 and sys.argv[1] == "rip":
        cmd_rip(sys.argv[2], sys.argv[3])
    elif len(sys.argv) >= 5 and sys.argv[1] == "dub":
        cmd_dub(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5] if len(sys.argv) > 5 else None)
    else:
        fail("usage: audio.py rip <game> <out> | dub <game> <folder> <new game> [new cue]")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
