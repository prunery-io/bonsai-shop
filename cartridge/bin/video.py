"""pull a game's videos out as mp4, and put edited clips back. runs inside the cartridge tools image.

usage: video.py rip <game file> <out dir>
       video.py splice <output game file> <video dir>
rip writes one mp4 per video plus video.json (where each came from, format, size, frame count).
splice re-encodes every mp4 whose bytes changed since the rip and writes it over the original
video in the output game (a copy of the original cart made beforehand), same frame count, size and byte budget:
- ps1 STR (MDEC v1/v2/v3): in-house MDEC encoder, each frame fits its own video sectors, the
  interleaved XA audio sectors stay as they were, EDC/ECC recomputed.
- psp PMF (h264 in PSMF): libx264 at the original profile and size, each GOP fits the packs it
  had, the ATRAC audio packs stay as they were, written in place on the iso.
- ds Mobiclip (.mods) decodes; .vx and put-back aren't possible.
prints one summary line.
"""
import hashlib
import json
import math
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

FFMPEG = "ffmpeg"
FFPROBE = "ffprobe"


def die(msg):
    print(f"FAIL {msg}")
    sys.exit(1)


def sh(*cmd, data=None):
    r = subprocess.run(cmd, input=data, capture_output=True, check=False)
    if r.returncode:
        raise ValueError(f"{cmd[0]} failed: {r.stderr.decode(errors='replace').strip()[-300:]}")
    return r.stdout


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def probe(path, *extra):
    out = sh(FFPROBE, "-v", "error", *extra, "-select_streams", "v:0", "-show_entries",
             "stream=width,height,nb_read_frames,r_frame_rate,profile,level", "-of", "json", str(path))
    s = json.loads(out)["streams"]
    return s[0] if s else {}


def frame_count(path):
    return int(probe(path, "-count_frames").get("nb_read_frames") or 0)


def safe_name(path):
    return path.replace("/", "_").rsplit(".", 1)[0] + ".mp4"


# ---------------- ps1 disc ----------------

RAW = 2352


def ps1_walk(f):
    """every file on a raw mode 2 .bin: (path, lba, size)."""
    def user(lba, n):
        out = b""
        while n > 0:
            f.seek(lba * RAW + 24)
            out += f.read(min(2048, n))
            n -= 2048
            lba += 1
        return out
    pvd = user(16, 2048)
    if pvd[1:6] != b"CD001":
        raise ValueError("not a ps1 data disc")
    root = pvd[156:190]
    stack = [("", struct.unpack_from("<I", root, 2)[0], struct.unpack_from("<I", root, 10)[0])]
    seen, files = set(), []
    while stack:
        pre, lba, size = stack.pop()
        if lba in seen:
            continue
        seen.add(lba)
        d, p = user(lba, size), 0
        while p < len(d):
            n = d[p]
            if n == 0:
                p = (p // 2048 + 1) * 2048
                continue
            r = d[p:p + n]
            raw = r[33:33 + r[32]]
            if raw not in (b"\0", b"\1"):
                name = raw.decode("ascii", "replace").split(";")[0]
                flba, fsize = struct.unpack_from("<I", r, 2)[0], struct.unpack_from("<I", r, 10)[0]
                if r[25] & 2:
                    stack.append((f"{pre}{name}/", flba, fsize))
                else:
                    files.append((pre + name, flba, fsize))
            p += n
    return sorted(files)


def str_frames(f, lba, count):
    """the video frames of an STR file: {frame number: [(sector, chunk, chunks, header)]}."""
    frames, info = {}, None
    for i in range(count):
        f.seek((lba + i) * RAW)
        sec = f.read(RAW)
        if len(sec) < RAW:
            break
        form2 = bool(sec[18] & 0x20)
        user = sec[24:24 + (2324 if form2 else 2048)]
        h = struct.unpack_from("<HHHHIIHHHHHH", user)
        if h[0] != 0x160 or h[1] != 0x8001:
            continue
        frames.setdefault(h[4], []).append((lba + i, h[2], h[3], form2, sec[17]))
        if info is None and h[2] == 0:
            info = {"width": h[6], "height": h[7], "version": user[32 + 6] | user[32 + 7] << 8,
                    "form2": form2}
    return frames, info


# ---------------- MDEC (ps1 video) encoder ----------------

ZIGZAG = np.array([0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34,
                   27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51,
                   58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63])
QMAT = np.array([8, 16, 19, 22, 26, 27, 29, 34, 16, 16, 22, 24, 27, 29, 34, 37,
                 19, 22, 26, 27, 29, 34, 34, 38, 22, 22, 26, 27, 29, 34, 37, 40,
                 22, 26, 27, 29, 32, 35, 40, 48, 26, 27, 29, 32, 35, 40, 48, 58,
                 26, 27, 29, 34, 38, 46, 56, 69, 27, 29, 35, 38, 46, 56, 69, 83], float)
# MPEG-1 table B.14 (ffmpeg ff_mpeg1_vlc_table / ff_mpeg12_run / ff_mpeg12_level), in that order
_VLC = [(0x3, 2), (0x4, 4), (0x5, 5), (0x6, 7), (0x26, 8), (0x21, 8), (0xa, 10), (0x1d, 12), (0x18, 12),
        (0x13, 12), (0x10, 12), (0x1a, 13), (0x19, 13), (0x18, 13), (0x17, 13), (0x1f, 14), (0x1e, 14),
        (0x1d, 14), (0x1c, 14), (0x1b, 14), (0x1a, 14), (0x19, 14), (0x18, 14), (0x17, 14), (0x16, 14),
        (0x15, 14), (0x14, 14), (0x13, 14), (0x12, 14), (0x11, 14), (0x10, 14), (0x18, 15), (0x17, 15),
        (0x16, 15), (0x15, 15), (0x14, 15), (0x13, 15), (0x12, 15), (0x11, 15), (0x10, 15), (0x3, 3),
        (0x6, 6), (0x25, 8), (0xc, 10), (0x1b, 12), (0x16, 13), (0x15, 13), (0x1f, 15), (0x1e, 15),
        (0x1d, 15), (0x1c, 15), (0x1b, 15), (0x1a, 15), (0x19, 15), (0x13, 16), (0x12, 16), (0x11, 16),
        (0x10, 16), (0x5, 4), (0x4, 7), (0xb, 10), (0x14, 12), (0x14, 13), (0x7, 5), (0x24, 8), (0x1c, 12),
        (0x13, 13), (0x6, 5), (0xf, 10), (0x12, 12), (0x7, 6), (0x9, 10), (0x12, 13), (0x5, 6), (0x1e, 12),
        (0x14, 16), (0x4, 6), (0x15, 12), (0x7, 7), (0x11, 12), (0x5, 7), (0x11, 13), (0x27, 8), (0x10, 13),
        (0x23, 8), (0x1a, 16), (0x22, 8), (0x19, 16), (0x20, 8), (0x18, 16), (0xe, 10), (0x17, 16), (0xd, 10),
        (0x16, 16), (0x8, 10), (0x15, 16), (0x1f, 12), (0x1a, 12), (0x19, 12), (0x17, 12), (0x16, 12),
        (0x1f, 13), (0x1e, 13), (0x1d, 13), (0x1c, 13), (0x1b, 13), (0x1f, 16), (0x1e, 16), (0x1d, 16),
        (0x1c, 16), (0x1b, 16)]
_RUN = [0] * 40 + [1] * 18 + [2] * 5 + [3] * 4 + [4] * 3 + [5] * 3 + [6] * 3 + [7, 7, 8, 8, 9, 9, 10, 10,
        11, 11, 12, 12, 13, 13, 14, 14, 15, 15, 16, 16] + list(range(17, 32))
_LEVEL = list(range(1, 41)) + list(range(1, 19)) + list(range(1, 6)) + [1, 2, 3, 4] + [1, 2, 3] * 3 \
    + [1, 2] * 10 + [1] * 15
AC_CODE = np.zeros((64, 512), np.int64)
AC_LEN = np.zeros((64, 512), np.int64)
for (_c, _n), _r, _lv in zip(_VLC, _RUN, _LEVEL, strict=True):
    AC_CODE[_r, _lv], AC_LEN[_r, _lv] = _c, _n
DC_LUM = [(0x4, 3), (0x0, 2), (0x1, 2), (0x5, 3), (0x6, 3), (0xe, 4), (0x1e, 5), (0x3e, 6), (0x7e, 7),
          (0xfe, 8), (0x1fe, 9), (0x1ff, 9)]
DC_CHROMA = [(0x0, 2), (0x1, 2), (0x2, 2), (0x6, 3), (0xe, 4), (0x1e, 5), (0x3e, 6), (0x7e, 7), (0xfe, 8),
             (0x1fe, 9), (0x3fe, 10), (0x3ff, 10)]
DCT = np.array([[(math.sqrt(0.5) if u == 0 else 1) / 2 * math.cos((2 * x + 1) * u * math.pi / 16)
                 for x in range(8)] for u in range(8)])


def mdec_blocks(y, cb, cr):
    """the 8x8 blocks in bitstream order: macroblocks top to bottom then left to right, each Cr Cb Y1-Y4."""
    mh, mw = y.shape[0] // 16, y.shape[1] // 16
    yb = y.reshape(mh, 2, 8, mw, 2, 8).transpose(3, 0, 1, 4, 2, 5).reshape(mw, mh, 4, 8, 8)
    cbb = cb.reshape(mh, 8, mw, 8).transpose(2, 0, 1, 3)[:, :, None]
    crb = cr.reshape(mh, 8, mw, 8).transpose(2, 0, 1, 3)[:, :, None]
    blocks = np.concatenate([crb, cbb, yb], axis=2).reshape(-1, 8, 8).astype(float)
    coef = DCT @ blocks @ DCT.T
    return coef.reshape(-1, 64)[:, ZIGZAG]


def pack_bits(vals, lens):
    total = int(lens.sum())
    starts = np.repeat(np.cumsum(lens) - lens, lens)
    k = np.arange(total) - starts
    bits = (np.repeat(vals, lens) >> (np.repeat(lens, lens) - 1 - k)) & 1
    return bits.astype(np.uint8), total


def mdec_frame(coef, q, version):
    """one STR frame (header + bitstream) at quantiser q."""
    nb = coef.shape[0]
    qm = QMAT[ZIGZAG][1:]
    ac = np.trunc(coef[:, 1:] * 8 / (q * qm) + np.sign(coef[:, 1:]) * 0.35).astype(np.int64)
    ac = np.clip(ac, -511, 511)
    syms_v, syms_l, keys = [], [], []
    if version == 3:
        dcv = np.clip(np.round(coef[:, 0] / 8), 0, 255).astype(np.int64)  # mean, 1/4 of the 10-bit dc
        comp = np.tile([2, 1, 0, 0, 0, 0], nb // 6)
        dv, dl = np.zeros(nb, np.int64), np.zeros(nb, np.int64)
        for c, table in ((0, DC_LUM), (1, DC_CHROMA), (2, DC_CHROMA)):
            idx = np.nonzero(comp == c)[0]
            seq = dcv[idx]
            diff = np.diff(seq, prepend=128)
            size = np.where(diff == 0, 0, np.floor(np.log2(np.abs(diff) + 0.5)).astype(np.int64) + 1)
            extra = np.where(diff > 0, diff, diff + (1 << size) - 1)
            code = np.array([t[0] for t in table])[size]
            clen = np.array([t[1] for t in table])[size]
            dv[idx], dl[idx] = (code << size) | extra, clen + size
        dc_v, dc_l = dv, dl
    else:
        q_dc = np.clip(np.round((coef[:, 0] - 1024) / 2), -512, 511).astype(np.int64)
        dc_v, dc_l = q_dc & 0x3FF, np.full(nb, 10)
    syms_v.append(dc_v)
    syms_l.append(dc_l)
    keys.append(np.arange(nb) * 66)
    b, pos = np.nonzero(ac)
    lev = ac[b, pos]
    prev = np.empty_like(pos)
    if len(pos):
        prev[0] = -1
        prev[1:] = np.where(b[1:] == b[:-1], pos[:-1], -1)
    run = pos - prev - 1
    alev = np.abs(lev)
    fit = alev < 41
    code = np.where(fit, AC_CODE[run, np.minimum(alev, 511)], 0)
    clen = np.where(fit, AC_LEN[run, np.minimum(alev, 511)], 0)
    esc = clen == 0
    v = np.where(esc, (1 << 16) | (run << 10) | (lev & 0x3FF), (code << 1) | (lev < 0))
    n = np.where(esc, 22, clen + 1)
    syms_v.append(v)
    syms_l.append(n)
    keys.append(b * 66 + pos + 1)
    syms_v.append(np.full(nb, 2))
    syms_l.append(np.full(nb, 2))
    keys.append(np.arange(nb) * 66 + 65)
    order = np.argsort(np.concatenate(keys), kind="stable")
    vals = np.concatenate(syms_v)[order]
    lens = np.concatenate(syms_l)[order]
    vals = np.append(vals, 0x1FF if version != 3 else 0x3FF)  # end of frame
    lens = np.append(lens, 10)
    bits, total = pack_bits(vals, lens)
    pad = (-total) % 32
    raw = np.packbits(np.concatenate([bits, np.zeros(pad, np.uint8)])).reshape(-1, 2)[:, ::-1].tobytes()
    codes = nb * 2 + len(pos)
    head = struct.pack("<HHHH", ((codes + 1) // 2 + 31) // 32 * 32, 0x3800, q, version)
    return head + raw


def mdec_fit(coef, capacity, version, start=1):
    """the finest quantiser (1-63) whose frame fits, searched outward from the last frame's."""
    q = start
    data = mdec_frame(coef, q, version)
    if len(data) <= capacity:
        while q > 1:
            finer = mdec_frame(coef, q - 1, version)
            if len(finer) > capacity:
                break
            q, data = q - 1, finer
        return q, data
    while q < 63:
        q += 1
        data = mdec_frame(coef, q, version)
        if len(data) <= capacity:
            return q, data
    return None


# ---------------- sector checksums ----------------

def _edc_table():
    t = []
    for i in range(256):
        v = i
        for _ in range(8):
            v = (v >> 1) ^ (0xD8018001 if v & 1 else 0)
        t.append(v)
    return t


EDC_T = _edc_table()


def edc(data):
    e = 0
    for x in data:
        e = (e >> 8) ^ EDC_T[(e ^ x) & 0xFF]
    return e


def fix_form2(sec):
    """form 2 has only an EDC (over subheader + 2324 bytes), and zero means none was written."""
    if sec[0x92C:0x930] != b"\0\0\0\0":
        sec[0x92C:0x930] = struct.pack("<I", edc(sec[0x10:0x92C]))


# ---------------- ffmpeg frame plumbing ----------------

def read_frames(src, w, h, fps, count, work, pix="yuvj420p"):
    """the clip as `count` frames of w x h at fps: scaled to fit, letterboxed, last frame held. they're
    decoded into a file in work, not memory: a few minutes of raw psp video runs to gigabytes."""
    vf = (f"scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,"
          f"setsar=1,fps={fps},tpad=stop_mode=clone:stop={count}")
    out = Path(work) / "frames.yuv"
    sh(FFMPEG, "-v", "error", "-y", "-i", str(src), "-vf", vf, "-frames:v", str(count), "-pix_fmt", pix,
       "-f", "rawvideo", str(out))
    size = w * h * 3 // 2
    n = out.stat().st_size // size
    if n < count:
        raise ValueError(f"{src.name} gave {n} frames, needs {count}")
    return out, size


# ---------------- ps1 ----------------

def rip_ps1(game, out, rec):
    with open(game, "rb") as f:
        files = [x for x in ps1_walk(f) if x[0].upper().endswith(".STR")]
        for path, lba, size in files:
            count = -(-size // 2048)
            frames, info = str_frames(f, lba, count)
            if not frames or not info:
                continue
            fps = round(150 * len(frames) / count, 3)  # 2x cd speed: 150 sectors a second
            with tempfile.NamedTemporaryFile(suffix=".str") as tmp:
                f.seek(lba * RAW)
                tmp.write(f.read(count * RAW))
                tmp.flush()
                mp4 = out / safe_name(path)
                try:
                    sh(FFMPEG, "-v", "error", "-y", "-r", str(fps), "-f", "psxstr", "-i", tmp.name,
                       "-c:v", "libx264", "-crf", "14", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                       "-c:a", "aac", "-b:a", "128k", str(mp4))
                except ValueError:
                    mp4.unlink(missing_ok=True)
                    continue
            ver = info["version"]
            ok = ver in (1, 2, 3) and 0 < info["width"] <= 640 and 0 < info["height"] <= 480
            rec.append({"file": path, "mp4": mp4.name, "format": f"STR MDEC v{ver}", "lba": lba,
                        "sectors": count, "width": info["width"], "height": info["height"],
                        "frames": frame_count(mp4), "str_frames": len(frames), "fps": fps,
                        "bytes": size, "put_back": ok, "sha256": sha(mp4)})


def splice_ps1(game_out, vdir, v):
    w, h, ver = v["width"], v["height"], v["format"].rsplit("v", 1)[1]
    ver = int(ver)
    pw, ph = -(-w // 16) * 16, -(-h // 16) * 16
    with open(game_out, "r+b") as f, tempfile.TemporaryDirectory() as work:
        frames, _ = str_frames(f, v["lba"], v["sectors"])
        order = sorted(frames)
        clip, size = read_frames(vdir / v["mp4"], w, h, v["fps"], len(order), work)
        raw = np.memmap(clip, np.uint8, "r")
        import paint
        worst, written, last = 0, 0, 1
        for k, num in enumerate(order):
            slots = sorted(frames[num], key=lambda s: s[1])
            form2 = slots[0][3]
            chunk = 2324 - 32 if form2 else 2048 - 32
            yuv = np.frombuffer(raw, np.uint8, size, k * size)
            y = yuv[:w * h].reshape(h, w)
            cb = yuv[w * h:w * h + w * h // 4].reshape(h // 2, w // 2)
            cr = yuv[w * h + w * h // 4:].reshape(h // 2, w // 2)
            if (pw, ph) != (w, h):
                y = np.pad(y, ((0, ph - h), (0, pw - w)), mode="edge")
                cb = np.pad(cb, ((0, (ph - h) // 2), (0, (pw - w) // 2)), mode="edge")
                cr = np.pad(cr, ((0, (ph - h) // 2), (0, (pw - w) // 2)), mode="edge")
            coef = mdec_blocks(y, cb, cr)
            best = mdec_fit(coef, chunk * len(slots), ver, last)
            if best is None:
                raise ValueError(f"frame {num} won't fit its {len(slots)} sectors even at the roughest quality")
            q, data = best
            worst, last = max(worst, q), q
            for i, (lba, idx, n, f2, _sub) in enumerate(slots):
                f.seek(lba * RAW)
                sec = bytearray(f.read(RAW))
                body = data[i * chunk:(i + 1) * chunk]
                head = struct.pack("<HHHHIIHH", 0x160, 0x8001, idx, n, num, len(data), w, h) + data[:8] \
                    + b"\0\0\0\0"
                user = head + body + b"\0" * (chunk - len(body))
                sec[24:24 + 32 + chunk] = user
                if f2:
                    fix_form2(sec)
                else:
                    paint.fix_sector(sec)
                f.seek(lba * RAW)
                f.write(sec)
                written += 1
    return f"{len(order)} frames, quality step {worst} at worst, {written} sectors"


# ---------------- psp ----------------

def psp_files(game):
    sys.path.insert(0, str(Path(__file__).parent))
    import iso
    with open(game, "rb") as f:
        files, _, _ = iso.walk(f)
        found = [(v[0], v[2], v[3]) for k, v in files.items() if k.endswith(".PMF")]
        # some games keep their movies inside one big archive (MHFU: 17 PSMF streams in DATA.BIN, the rest
        # of it encrypted). a stream starts on a sector, so only sector starts are checked
        for k, v in files.items():
            if k.endswith(".PMF") or v[3] < 1 << 20:
                continue
            f.seek(v[2] * 2048)
            done = 0
            while done < v[3]:
                chunk = f.read(min(64 << 20, v[3] - done) // 2048 * 2048)
                if not chunk:
                    break
                heads = np.frombuffer(chunk, np.uint8).reshape(-1, 2048)[:, :4]
                for s in np.nonzero((heads == np.frombuffer(b"PSMF", np.uint8)).all(1))[0]:
                    at = done + int(s) * 2048
                    off, size = struct.unpack_from(">II", chunk, int(s) * 2048 + 8)
                    if 0 < off + size <= v[3] - at:
                        found.append((f"{v[0]}@{at:09x}.PMF", v[2] + at // 2048, off + size))
                done += len(chunk)
    return sorted(found)


def pes_ts(b):
    return ((b[0] >> 1) & 7) << 30 | (b[1] << 7 | b[2] >> 1) << 15 | (b[3] << 7 | b[4] >> 1)


def ts_bytes(prefix, ts):
    return bytes([(prefix << 4) | ((ts >> 29) & 0x0E) | 1, (ts >> 22) & 0xFF, ((ts >> 14) & 0xFE) | 1,
                  (ts >> 7) & 0xFF, ((ts << 1) & 0xFE) | 1])


def pmf_parse(d):
    """packs of a PSMF stream: [(offset, [(stream id, pes start, pes end, header bytes)])]."""
    off, size = struct.unpack_from(">II", d, 8)
    if d[:4] != b"PSMF":
        raise ValueError("not a PSMF file")
    packs, p = [], off
    while p + 2048 <= min(len(d), off + size):
        if d[p:p + 4] != b"\0\0\1\xba":
            raise ValueError(f"no pack header at {p:#x}")
        q = p + 14 + (d[p + 13] & 7)
        pes = []
        while q < p + 2048 and d[q:q + 3] == b"\0\0\1":
            sid, n = d[q + 3], struct.unpack_from(">H", d, q + 4)[0]
            pes.append((sid, q, q + 6 + n))
            q += 6 + n
        if q != p + 2048:
            raise ValueError(f"pack at {p:#x} isn't 2048 bytes")
        packs.append((p, pes))
        p += 2048
    return off, packs


def au_starts(es):
    """byte offsets of every access unit (each begins with an access unit delimiter)."""
    a = np.frombuffer(es, np.uint8)
    hits = np.nonzero((a[:-4] == 0) & (a[1:-3] == 0) & (a[2:-2] == 0) & (a[3:-1] == 1) & ((a[4:] & 0x1F) == 9))[0]
    return [int(x) for x in hits]


def pmf_video(d):
    """the h264 stream, its access units, timestamps and the entry (GOP) packs."""
    _off, packs = pmf_parse(d)
    es, marks, entries = bytearray(), [], []
    ext = None
    for i, (p, pes) in enumerate(packs):
        if any(s == 0xBB for s, _, _ in pes):
            entries.append(i)
        for sid, a, b in pes:
            if sid != 0xE0:
                continue
            hl = d[a + 8]
            flags = d[a + 7]
            if flags & 0x80:
                pts = pes_ts(d[a + 9:a + 14])
                dts = pes_ts(d[a + 14:a + 19]) if flags & 0x40 else pts
                marks.append((len(es), pts, dts))
                if ext is None and flags & 0x01:
                    ext = bytes(d[a + 9 + (10 if flags & 0x40 else 5):a + 9 + hl])
            es += d[a + 9 + hl:b]
    starts = au_starts(bytes(es))
    ts = [None] * len(starts)
    for pos, pts, dts in marks:
        k = next((j for j, s in enumerate(starts) if s >= pos), None)
        if k is not None and ts[k] is None:
            ts[k] = (pts, dts)
    return bytes(es), starts, ts, entries, packs, ext


def rip_psp(game, out, rec):
    with open(game, "rb") as f:
        for path, lba, size in psp_files(game):
            f.seek(lba * 2048)
            d = f.read(size)
            mp4 = out / safe_name(path)
            with tempfile.NamedTemporaryFile(suffix=".pmf") as tmp:
                tmp.write(d)
                tmp.flush()
                try:
                    sh(FFMPEG, "-v", "error", "-y", "-i", tmp.name, "-map", "0:v:0", "-map", "0:a?",
                       "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", str(mp4))
                except ValueError:
                    try:
                        sh(FFMPEG, "-v", "error", "-y", "-i", tmp.name, "-map", "0:v:0", "-c:v", "copy", str(mp4))
                    except ValueError:
                        mp4.unlink(missing_ok=True)
                        continue
                info = probe(tmp.name)
            try:
                _es, starts, _ts, entries, _packs, _ext = pmf_video(d)
                ok = bool(entries) and entries[0] == 0
            except ValueError:
                starts, entries, ok = [], [], False
            num, den = (int(x) for x in info.get("r_frame_rate", "30000/1001").split("/"))
            frames = frame_count(mp4)
            if starts and frames != len(starts):
                # ffmpeg's program stream reader drops pictures on some PMFs (Tekken 6 ending_hwa: 1176 of
                # 1235); the stream pulled out pack by pack has them all, so wrap that instead
                with tempfile.NamedTemporaryFile(suffix=".h264") as tmp:
                    tmp.write(_es)
                    tmp.flush()
                    sh(FFMPEG, "-v", "error", "-y", "-f", "h264", "-framerate", f"{num}/{den}", "-i", tmp.name,
                       "-c:v", "copy", str(mp4))
                frames = frame_count(mp4)
            rec.append({"file": path, "mp4": mp4.name, "format": f"PMF h264 {info.get('profile', '?')}",
                        "level": info.get("level"), "lba": lba, "bytes": size,
                        "width": info.get("width"), "height": info.get("height"), "frames": frames,
                        "access_units": len(starts), "gops": len(entries), "fps": f"{num}/{den}",
                        "put_back": ok, "sha256": sha(mp4)})


def x264(frames, v, gop_frames, kbps, zones, work):
    w, h = v["width"], v["height"]
    keys = "+".join(f"eq(n,{k})" for k in gop_frames)
    profile = "baseline" if "Baseline" in v["format"] else "main"
    level = f"{v.get('level') or 21}"
    level = f"{level[0]}.{level[1:] or 0}" if len(level) > 1 else level
    params = ("bframes=0:ref=1:scenecut=0:keyint=100000:min-keyint=1:open-gop=0:aud=1:repeat-headers=1:"
              "weightp=0:sliced-threads=0:threads=1:zones=" + zones)
    common = ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuvj420p", "-s", f"{w}x{h}", "-r", v["fps"],
              "-i", str(frames), "-c:v", "libx264", "-profile:v", profile, "-level", level, "-pix_fmt", "yuvj420p",
              "-force_key_frames", f"expr:{keys}", "-forced-idr", "1", "-b:v", f"{kbps}k",
              "-x264-params", params, "-passlogfile", str(work / "x264")]
    sh(FFMPEG, *common, "-pass", "1", "-f", "null", "-")
    out = work / "new.h264"
    sh(FFMPEG, *common, "-pass", "2", "-f", "h264", str(out))
    return out.read_bytes()


def pmf_mux(d, new_es, gop_frames):
    """lay the new stream into the original packs, GOP by GOP. returns the new file or the worst overflow."""
    _es, starts, ts, entries, packs, ext = pmf_video(d)
    nstarts = au_starts(new_es)
    if len(nstarts) != len(starts):
        raise ValueError(f"new clip has {len(nstarts)} frames, the game wants {len(starts)}")
    out = bytearray(d)
    bounds = [*entries, len(packs)]
    overflow = 0.0
    ext = ext or b""
    for g, first_au in enumerate(gop_frames):
        last_au = gop_frames[g + 1] if g + 1 < len(gop_frames) else len(nstarts)
        a0 = nstarts[first_au]
        a1 = nstarts[last_au] if last_au < len(nstarts) else len(new_es)
        chunk = new_es[a0:a1]
        aus = [s - a0 for s in nstarts[first_au:last_au]]
        cur, au_i = 0, 0
        ends = {}  # au index in gop -> pack index (relative) holding its last byte
        for pi in range(bounds[g], bounds[g + 1]):
            p, pes = packs[pi]
            vid = [x for x in pes if x[0] == 0xE0]
            if not vid:
                continue
            start = vid[0][1]
            region = p + 2048 - start
            if any(x[1] > start and x[0] != 0xBE for x in pes):
                raise ValueError("video packet shares a pack with other data")
            room = region - 9
            if cur >= len(chunk):
                body = b"\0\0\1\xbe" + struct.pack(">H", region - 6) + b"\xff" * (region - 6)
                out[start:start + region] = body
                continue
            take = min(room, len(chunk) - cur)
            hdr = b""
            # timestamps go on the same pictures the original stamped, when one starts first in a packet
            if au_i < len(aus) and aus[au_i] < cur + take and ts[first_au + au_i]:
                short = min(room - 10 - len(ext), len(chunk) - cur)
                if aus[au_i] < cur + short:
                    pts, dts = ts[first_au + au_i]
                    hdr, take = ts_bytes(3, pts) + ts_bytes(1, dts) + ext, short
            payload = chunk[cur:cur + take]
            left = room - len(hdr) - take
            pad = b""
            if left >= 6 + 1 and left > 32 - len(hdr):
                pad = b"\0\0\1\xbe" + struct.pack(">H", left - 6) + b"\xff" * (left - 6)
                left = 0
            elif left > 32 - len(hdr):
                raise ValueError("can't pad a video packet")
            flags = (0xC0 if hdr else 0) | (0x01 if hdr and ext else 0)
            body = hdr + b"\xff" * left
            pes_len = 3 + len(body) + len(payload)
            pkt = b"\0\0\1\xe0" + struct.pack(">HBBB", pes_len, 0x81, flags, len(body)) + body + payload + pad
            if len(pkt) != region:
                raise ValueError("packet size mismatch")
            out[start:start + region] = pkt
            # every au that starts in this payload is past; note the pack that holds each one's last byte
            while au_i < len(aus) and aus[au_i] < cur + take:
                au_i += 1
            end_byte = cur + take
            for k in range(len(aus)):
                au_end = aus[k + 1] if k + 1 < len(aus) else len(chunk)
                if k not in ends and au_end <= end_byte:
                    ends[k] = pi - bounds[g]
            cur += take
        if cur < len(chunk):
            overflow = max(overflow, len(chunk) / max(cur, 1))
            continue
        # the gop index in the entry pack's private stream 2: where the first pictures end, and each size
        p, pes = packs[bounds[g]]
        bf = next((x for x in pes if x[0] == 0xBF), None)
        if bf:
            body = bytearray(out[bf[1] + 6:bf[2]])
            for k in range(4):
                if 2 + 2 * k + 2 <= len(body):
                    struct.pack_into(">H", body, 2 + 2 * k, ends.get(k, 0))
            n = struct.unpack_from(">H", body, 16)[0]
            if n == len(aus):
                for k in range(n):
                    au_end = aus[k + 1] if k + 1 < len(aus) else len(chunk)
                    struct.pack_into(">HH", body, 18 + 4 * k, 0x80 if k + 1 < n else 0, au_end - aus[k])
            out[bf[1] + 6:bf[2]] = body
    return (None, overflow) if overflow else (bytes(out), 0)


def splice_psp(game_out, vdir, v):
    with open(game_out, "rb") as f:
        f.seek(v["lba"] * 2048)
        d = f.read(v["bytes"])
    _es, starts, _ts, entries, packs, _ext = pmf_video(d)
    # gop k begins at the access unit that starts in entry pack k
    pos, gop_frames = 0, []
    pack_es = []
    for _p, pes in packs:
        n = sum(b - (a + 9 + d[a + 8]) for s, a, b in pes if s == 0xE0)
        pack_es.append((pos, pos + n))
        pos += n
    for e in entries:
        a, _b = pack_es[e]
        k = next(i for i, s in enumerate(starts) if s >= a)
        gop_frames.append(k)
    gop_frames[0] = 0
    # each gop has to fit the packs it had, so its share of the bitrate follows its room
    bounds = [*entries, len(packs)]
    room = [sum(p + 2048 - x[1] - 9 for p, pes in packs[bounds[g]:bounds[g + 1]] for x in pes if x[0] == 0xE0)
            for g in range(len(entries))]
    counts = [b - a for a, b in zip(gop_frames, [*gop_frames[1:], len(starts)], strict=True)]
    avg = sum(room) / len(starts)
    zones = "/".join(f"{a},{a + n - 1},b={max(0.05, r / n / avg):.3f}"
                     for a, n, r in zip(gop_frames, counts, room, strict=True))
    num, den = (int(x) for x in v["fps"].split("/"))
    seconds = len(starts) * den / num
    kbps = int(sum(room) * 8 / seconds / 1000 * 0.9)
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        frames, _ = read_frames(vdir / v["mp4"], v["width"], v["height"], v["fps"], len(starts), work)
        for _ in range(8):
            new_es = x264(frames, v, gop_frames, kbps, zones, work)
            new, over = pmf_mux(d, new_es, gop_frames)
            if new:
                break
            kbps = int(kbps / over * 0.95)
        else:
            raise ValueError("the clip won't fit the original size")
    with open(game_out, "r+b") as f:
        f.seek(v["lba"] * 2048)
        f.write(new)
    return f"{len(starts)} frames at {kbps}kbps, {len(gop_frames)} GOPs in their old packs"


# ---------------- ds ----------------

def mobiclip_mp4(src, w, h, mp4):
    """Mobiclip frames are YCgCo, which this ffmpeg reads as YCbCr (purple skin); convert them by hand."""
    dec = subprocess.Popen([FFMPEG, "-v", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"],
                           stdout=subprocess.PIPE)
    enc = subprocess.Popen([FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
                            "-framerate", probe(src).get("r_frame_rate", "30"), "-i", "-", "-i", src,
                            "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "14", "-preset", "veryfast",
                            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", str(mp4)],
                           stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    size = w * h * 3 // 2
    while True:
        raw = dec.stdout.read(size)
        if len(raw) < size:
            break
        y = np.frombuffer(raw, np.uint8, w * h).reshape(h, w).astype(np.int16)
        cg = np.frombuffer(raw, np.uint8, w * h // 4, w * h).reshape(h // 2, w // 2).astype(np.int16) - 128
        co = np.frombuffer(raw, np.uint8, w * h // 4, w * h * 5 // 4).reshape(h // 2, w // 2).astype(np.int16) - 128
        cg, co = cg.repeat(2, 0).repeat(2, 1), co.repeat(2, 0).repeat(2, 1)
        t = y - cg
        rgb = np.stack([t + co, y + cg, t - co], -1)
        enc.stdin.write(np.clip(rgb, 0, 255).astype(np.uint8).tobytes())
    enc.stdin.close()
    err = enc.stderr.read()
    if dec.wait() or enc.wait():
        raise ValueError(f"mobiclip convert failed: {err.decode(errors='replace')[-200:]}")


def rip_ds(game, out, rec):
    import ndspy.rom
    rom = ndspy.rom.NintendoDSRom.fromFile(str(game))
    names = []

    def walk(folder, prefix):
        names.extend(prefix + n for n in folder.files)
        for sub, f in folder.folders:
            walk(f, prefix + sub + "/")
    walk(rom.filenames, "")
    for name in sorted(names):
        low = name.lower()
        if not low.endswith((".mods", ".vx", ".moflex")):
            continue
        data = rom.getFileByName(name)
        entry = {"file": name, "bytes": len(data), "put_back": False}
        if low.endswith(".vx"):
            rec.append({**entry, "format": "Actimagine VX", "mp4": None,
                        "note": "no free decoder for VX; ffmpeg only reads Mobiclip"})
            continue
        mp4 = out / safe_name(name)
        with tempfile.NamedTemporaryFile(suffix=Path(name).suffix) as tmp:
            tmp.write(data)
            tmp.flush()
            try:
                info = probe(tmp.name)
                mobiclip_mp4(tmp.name, info["width"], info["height"], mp4)
            except (ValueError, KeyError):
                mp4.unlink(missing_ok=True)
                rec.append({**entry, "format": "Mobiclip", "mp4": None, "note": "ffmpeg couldn't decode it"})
                continue
        listed = struct.unpack_from("<I", data, 8)[0] if bytes(data[:4]) == b"MODS" else None
        rec.append({**entry, "format": "Mobiclip", "mp4": mp4.name, "width": info.get("width"),
                    "height": info.get("height"), "frames": frame_count(mp4), "header_frames": listed,
                    "sha256": sha(mp4)})


# ---------------- commands ----------------

def console_of(game):
    ext = game.suffix.lower()
    return {".nds": "ds", ".bin": "ps1", ".iso": "psp"}.get(ext)


def cmd_rip(game, out):
    console = console_of(game)
    rec = []
    if console == "ps1":
        rip_ps1(game, out, rec)
    elif console == "psp":
        rip_psp(game, out, rec)
    elif console == "ds":
        rip_ds(game, out, rec)
    else:
        die(f"can't read videos from {game.suffix} files")
    if not rec:
        die("found no videos in a format cart knows (ps1 STR, psp PMF, ds Mobiclip/VX)")
    (out / "video.json").write_text(json.dumps({"game": game.name, "console": console, "videos": rec},
                                               indent=1) + "\n", encoding="utf-8")
    got = sum(1 for r in rec if r.get("mp4"))
    if not got:
        die(f"found {len(rec)} videos but none decode ({rec[0]['format']}; nothing free reads it)")
    back = sum(1 for r in rec if r.get("put_back"))
    frames = sum(r.get("frames") or 0 for r in rec)
    skipped = len(rec) - got
    print(f"{got} videos, {frames} frames" + (f", {back} can go back in" if back else ", none can go back in")
          + (f", {skipped} not decodable" if skipped else ""))


def cmd_splice(game_out, vdir):
    meta = json.loads((vdir / "video.json").read_text(encoding="utf-8"))
    if meta["console"] == "ds":
        die("ds videos can't go back in (no Mobiclip or VX encoder exists)")
    changed = [v for v in meta["videos"] if v.get("mp4") and (vdir / v["mp4"]).exists()
               and sha(vdir / v["mp4"]) != v.get("sha256")]
    if not changed:
        die("no video changed since the rip; replace one of the mp4s (same name) first")
    blocked = [v["mp4"] for v in changed if not v.get("put_back")]
    if blocked:
        die(f"{blocked[0]} is in a layout cart can't write back")
    notes = []
    for v in changed:
        note = splice_ps1(game_out, vdir, v) if meta["console"] == "ps1" else splice_psp(game_out, vdir, v)
        notes.append(f"{v['mp4']}: {note}")
    print(f"{len(changed)} video{'s' if len(changed) != 1 else ''} spliced ({'; '.join(notes)})")


def main():
    if len(sys.argv) < 4 or sys.argv[1] not in ("rip", "splice"):
        die("usage: video.py rip <game> <out> | splice <game out> <video dir>")
    if sys.argv[1] == "rip":
        cmd_rip(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        cmd_splice(Path(sys.argv[2]), Path(sys.argv[3]))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, struct.error) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
