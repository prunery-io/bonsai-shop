"""sound effects and songs, made locally from text. runs inside the tools image (numpy only).

usage:
  sound.py sfx <console> <kind> <seed> <out dir> <name>
  sound.py song <console> <song.txt> <out dir> <name>

sfx: an sfxr-style synth (the free 8-bit effect generator) with its classic presets; the seed picks a
variation, so the same kind + seed always gives the same sound.
song: a small tracker text format (see SONG_HELP) written out as a 4-channel .mod.
what lands in the game folder:
  ds   audio/<name>.wav or audio/<name>.mod; the Makefile picks up audio/ and maxmod plays them
  ps1  <name>.h with SPU ADPCM data (songs loop in hardware)
  psp  <name>.h with 16-bit PCM
plus <name>.preview.wav to listen to. prints one summary line.
"""
import math
import random
import struct
import sys
import wave
from pathlib import Path

import numpy as np

RATE = 44100

SONG_HELP = """tempo 120
lead square: C5 . E5 . G5 - - . | E5 . C5 . D5 - - .
bass saw:    C3 - . . G2 - . .  | A2 - . . F2 - . .
drums:       k . h . s . h .    | k . h k s . h h
(one step is a 16th note. '.' rest, '-' hold, '|' is only for reading.
instruments: square, saw, triangle, noise; a line called drums takes k s h.)"""


def fail(msg):
    print(f"FAIL {msg}")
    sys.exit(1)


def own_header(path):
    """the header cart is about to write, unless a file the user wrote already has that name."""
    if path.exists() and "made by cart" not in path.read_text(errors="replace", encoding="utf-8").split("\n", 1)[0]:
        fail(f"{path.name} is already in the game and cart didn't make it | fix: give the new one a different name")
    return path


# ---------------- sfxr ----------------

class Params:
    def __init__(self):
        self.wave = 0
        self.base_freq, self.freq_limit, self.freq_ramp, self.freq_dramp = 0.3, 0.0, 0.0, 0.0
        self.duty, self.duty_ramp = 0.0, 0.0
        self.vib_strength, self.vib_speed = 0.0, 0.0
        self.attack, self.sustain, self.punch, self.decay = 0.0, 0.3, 0.0, 0.4
        self.lpf_freq, self.lpf_ramp, self.lpf_resonance = 1.0, 0.0, 0.0
        self.hpf_freq, self.hpf_ramp = 0.0, 0.0
        self.pha_offset, self.pha_ramp = 0.0, 0.0
        self.repeat_speed, self.arp_speed, self.arp_mod = 0.0, 0.0, 0.0


def preset(kind, seed):
    """the presets from DrPetter's sfxr, driven by a seeded generator."""
    rng = random.Random(f"{kind}:{seed}")
    r = rng.random

    def rnd(n):
        return rng.randint(0, n)
    p = Params()
    if kind == "coin":
        p.base_freq = 0.4 + r() * 0.5
        p.sustain, p.decay, p.punch = r() * 0.1, 0.1 + r() * 0.4, 0.3 + r() * 0.3
        if rnd(1):
            p.arp_speed, p.arp_mod = 0.5 + r() * 0.2, 0.2 + r() * 0.4
    elif kind == "laser":
        p.wave = rnd(2)
        if p.wave == 2 and rnd(1):
            p.wave = rnd(1)
        p.base_freq = 0.5 + r() * 0.5
        p.freq_limit = max(0.2, p.base_freq - 0.2 - r() * 0.6)
        p.freq_ramp = -0.15 - r() * 0.2
        if rnd(2) == 0:
            p.base_freq, p.freq_limit, p.freq_ramp = 0.3 + r() * 0.6, r() * 0.1, -0.35 - r() * 0.3
        if rnd(1):
            p.duty, p.duty_ramp = r() * 0.5, r() * 0.2
        else:
            p.duty, p.duty_ramp = 0.4 + r() * 0.5, -r() * 0.7
        p.sustain, p.decay, p.punch = 0.1 + r() * 0.2, r() * 0.4, (r() * 0.3 if rnd(1) else 0)
        if rnd(2) == 0:
            p.pha_offset, p.pha_ramp = r() * 0.2, -r() * 0.2
        if rnd(1):
            p.hpf_freq = r() * 0.3
    elif kind == "explosion":
        p.wave = 3
        if rnd(1):
            p.base_freq, p.freq_ramp = 0.1 + r() * 0.4, -0.1 + r() * 0.4
        else:
            p.base_freq, p.freq_ramp = 0.2 + r() * 0.7, -0.2 - r() * 0.2
        p.base_freq *= p.base_freq
        if rnd(4) == 0:
            p.freq_ramp = 0.0
        if rnd(2) == 0:
            p.repeat_speed = 0.3 + r() * 0.5
        p.sustain, p.decay = 0.1 + r() * 0.3, r() * 0.5
        if rnd(1) == 0:
            p.pha_offset, p.pha_ramp = -0.3 + r() * 0.9, -r() * 0.3
        p.punch = 0.2 + r() * 0.6
        if rnd(1):
            p.vib_strength, p.vib_speed = r() * 0.7, r() * 0.6
        if rnd(2) == 0:
            p.arp_speed, p.arp_mod = 0.6 + r() * 0.3, 0.8 - r() * 1.6
    elif kind == "powerup":
        if rnd(1):
            p.wave = 1
        else:
            p.duty = r() * 0.6
        if rnd(1):
            p.base_freq, p.freq_ramp, p.repeat_speed = 0.2 + r() * 0.3, 0.1 + r() * 0.4, 0.4 + r() * 0.4
        else:
            p.base_freq, p.freq_ramp = 0.2 + r() * 0.3, 0.05 + r() * 0.2
            if rnd(1):
                p.vib_strength, p.vib_speed = r() * 0.7, r() * 0.6
        p.sustain, p.decay = r() * 0.4, 0.1 + r() * 0.4
    elif kind == "hit":
        p.wave = rnd(2)
        if p.wave == 2:
            p.wave = 3
        if p.wave == 0:
            p.duty = r() * 0.6
        p.base_freq, p.freq_ramp = 0.2 + r() * 0.6, -0.3 - r() * 0.4
        p.sustain, p.decay = r() * 0.1, 0.1 + r() * 0.2
        if rnd(1):
            p.hpf_freq = r() * 0.3
    elif kind == "jump":
        p.duty = r() * 0.6
        p.base_freq, p.freq_ramp = 0.3 + r() * 0.3, 0.1 + r() * 0.2
        p.sustain, p.decay = 0.1 + r() * 0.3, 0.1 + r() * 0.2
        if rnd(1):
            p.hpf_freq = r() * 0.3
        if rnd(1):
            p.lpf_freq = 1.0 - r() * 0.6
    elif kind == "blip":
        p.wave = rnd(1)
        if p.wave == 0:
            p.duty = r() * 0.6
        p.base_freq = 0.2 + r() * 0.4
        p.sustain, p.decay = 0.1 + r() * 0.1, r() * 0.2
        p.hpf_freq = 0.1
    else:
        fail(f"no sound called {kind} | fix: coin, laser, explosion, powerup, hit, jump or blip")
    return p


def synth(p):
    """sfxr's SynthSample, one channel at 44.1khz, floats in -1..1."""
    noise = random.Random(0)
    out = []
    phase = 0
    fperiod = 100.0 / (p.base_freq ** 2 + 0.001)
    period = int(fperiod)
    fmaxperiod = 100.0 / (p.freq_limit ** 2 + 0.001)
    fslide = 1.0 - p.freq_ramp ** 3 * 0.01
    fdslide = -p.freq_dramp ** 3 * 0.000001
    square_duty = 0.5 - p.duty * 0.5
    square_slide = -p.duty_ramp * 0.00005
    arp_mod = 1.0 - p.arp_mod ** 2 * 0.9 if p.arp_mod >= 0 else 1.0 + p.arp_mod ** 2 * 10.0
    arp_time, arp_limit = 0, int((1.0 - p.arp_speed) ** 2 * 20000 + 32)
    if p.arp_speed == 1.0:
        arp_limit = 0
    env_len = [int(p.attack ** 2 * 100000), int(p.sustain ** 2 * 100000), int(p.decay ** 2 * 100000)]
    env_stage, env_time = 0, 0
    fltp = fltdp = fltphp = 0.0
    fltw = p.lpf_freq ** 3 * 0.1
    fltw_d = 1.0 + p.lpf_ramp * 0.0001
    fltdmp = min(5.0 / (1.0 + p.lpf_resonance ** 2 * 20.0) * (0.01 + fltw), 0.8)
    flthp = p.hpf_freq ** 2 * 0.1
    flthp_d = 1.0 + p.hpf_ramp * 0.0003
    vib_phase, vib_speed, vib_amp = 0.0, p.vib_speed ** 2 * 0.01, p.vib_strength * 0.5
    fphase = p.pha_offset ** 2 * 1020.0 * (1 if p.pha_offset >= 0 else -1)
    fdphase = p.pha_ramp ** 2 * 1.0 * (1 if p.pha_ramp >= 0 else -1)
    iphase, ipp = abs(int(fphase)), 0
    phaser = [0.0] * 1024
    noise_buf = [noise.random() * 2 - 1 for _ in range(32)]
    rep_time, rep_limit = 0, int((1.0 - p.repeat_speed) ** 2 * 20000 + 32)
    if p.repeat_speed == 0:
        rep_limit = 0
    total = sum(env_len)
    for _ in range(min(total, RATE * 3) + 1):
        rep_time += 1
        if rep_limit and rep_time >= rep_limit:
            rep_time = 0
            fperiod = 100.0 / (p.base_freq ** 2 + 0.001)
            fslide = 1.0 - p.freq_ramp ** 3 * 0.01
            fdslide = -p.freq_dramp ** 3 * 0.000001
            square_duty = 0.5 - p.duty * 0.5
            arp_time = 0
        arp_time += 1
        if arp_limit and arp_time >= arp_limit:
            arp_limit = 0
            fperiod *= arp_mod
        fslide += fdslide
        fperiod *= fslide
        if fperiod > fmaxperiod:
            fperiod = fmaxperiod
            if p.freq_limit > 0:
                break
        rfperiod = fperiod
        if vib_amp > 0:
            vib_phase += vib_speed
            rfperiod = fperiod * (1.0 + math.sin(vib_phase) * vib_amp)
        period = max(int(rfperiod), 8)
        square_duty = min(max(square_duty + square_slide, 0.0), 0.5)
        env_time += 1
        if env_time > env_len[env_stage]:
            env_time, env_stage = 0, env_stage + 1
            if env_stage == 3:
                break
        if env_stage == 0:
            env_vol = env_time / env_len[0] if env_len[0] else 1.0
        elif env_stage == 1:
            env_vol = 1.0 + (1.0 - env_time / env_len[1] if env_len[1] else 0) * 2.0 * p.punch
        else:
            env_vol = 1.0 - env_time / env_len[2] if env_len[2] else 0.0
        fphase += fdphase
        iphase = min(abs(int(fphase)), 1023)
        if flthp_d != 1.0:
            flthp = min(max(flthp * flthp_d, 0.00001), 0.1)
        ssample = 0.0
        for _s in range(8):  # 8x supersampling
            phase += 1
            if phase >= period:
                phase %= period
                if p.wave == 3:
                    noise_buf = [noise.random() * 2 - 1 for _ in range(32)]
            fp = phase / period
            if p.wave == 0:
                sample = 0.5 if fp < square_duty else -0.5
            elif p.wave == 1:
                sample = 1.0 - fp * 2
            elif p.wave == 2:
                sample = math.sin(fp * 2 * math.pi)
            else:
                sample = noise_buf[phase * 32 // period]
            pp = fltp
            fltw = min(max(fltw * fltw_d, 0.0), 0.1)
            if p.lpf_freq != 1.0:
                fltdp += (sample - fltp) * fltw
                fltdp -= fltdp * fltdmp
            else:
                fltp, fltdp = sample, 0.0
            fltp += fltdp
            fltphp += fltp - pp
            fltphp -= fltphp * flthp
            sample = fltphp
            phaser[ipp & 1023] = sample
            sample += phaser[(ipp - iphase + 1024) & 1023]
            ipp = (ipp + 1) & 1023
            ssample += sample * env_vol
        out.append(ssample / 8)
    return np.array(out, np.float64)  # the caller scales it to a fixed peak


# ---------------- songs (.mod) ----------------

NOTES = {"C": 0, "C#": 1, "DB": 1, "D": 2, "D#": 3, "EB": 3, "E": 4, "F": 5, "F#": 6, "GB": 6, "G": 7,
         "G#": 8, "AB": 8, "A": 9, "A#": 10, "BB": 10, "B": 11}
# protracker periods, octaves 1-3 (C-1 = 856)
PERIODS = [856, 808, 762, 720, 678, 640, 604, 570, 538, 508, 480, 453,
           428, 404, 381, 360, 340, 320, 302, 285, 269, 254, 240, 226,
           214, 202, 190, 180, 170, 160, 151, 143, 135, 127, 120, 113]
PAL = 7093789.2
SAMPLE_RATE_C3 = PAL / (2 * 214)  # a sample played at C-3 runs at this rate (16574 hz)


def instrument(kind, low=False):
    """(sample as int8, loop start, loop length). a tone is one cycle: 32 samples puts protracker's
    C-1..B-3 at C3..B5; 64 samples (low) drops it an octave to C2..B4."""
    if kind in ("square", "saw", "triangle"):
        n = 64 if low else 32
        t = np.arange(n) / n
        w = {"square": np.where(t < 0.5, 1.0, -1.0), "saw": 1 - 2 * t,
             "triangle": 1 - 4 * np.abs(t - 0.5)}[kind]
        return (w * 90).astype(np.int8), 0, n
    rng = np.random.default_rng(7)
    if kind == "noise":
        return (rng.uniform(-1, 1, 4096) * 90).astype(np.int8), 0, 4096
    sr = SAMPLE_RATE_C3
    if kind == "k":
        t = np.arange(int(sr * 0.18)) / sr
        w = np.sin(2 * np.pi * (150 * t - 400 * t * t)) * np.exp(-t * 18)
    elif kind == "s":
        t = np.arange(int(sr * 0.15)) / sr
        w = (rng.uniform(-1, 1, t.size) * 0.7 + np.sin(2 * np.pi * 190 * t) * 0.4) * np.exp(-t * 25)
    else:  # hat
        t = np.arange(int(sr * 0.05)) / sr
        w = np.diff(rng.uniform(-1, 1, t.size + 1)) * 0.5 * np.exp(-t * 70)
    w = (np.clip(w, -1, 1) * 110).astype(np.int8)
    return (np.append(w, 0) if len(w) % 2 else w), 0, 0


def parse_song(text):
    tempo, chans = 120, []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        if line.lower().startswith("tempo"):
            try:
                tempo = int(line.split()[1])
            except (IndexError, ValueError):
                fail("tempo needs a number, e.g. tempo 120")
            continue
        if ":" not in line:
            fail(f"can't read {raw.strip()!r} | fix: lines look like 'lead square: C5 . E5 -'")
        head, steps = line.split(":", 1)
        words = head.lower().split()
        name = words[0]
        kind = "drums" if name == "drums" else (words[1] if len(words) > 1 else "square")
        if kind not in ("square", "saw", "triangle", "noise", "drums"):
            fail(f"{kind} isn't an instrument | fix: square, saw, triangle, noise, or a line called drums")
        chans.append((kind, [s for s in steps.replace("|", " ").split() if s]))
    if not chans:
        fail("the song is empty | fix:\n" + SONG_HELP)
    if len(chans) > 4:
        fail("a song has at most 4 lines (the .mod format plays 4 channels)")
    if not 32 <= tempo <= 255:
        fail("tempo goes from 32 to 255")
    return tempo, chans


def note_octave(tok):
    t = tok.upper()
    name = t[:2] if len(t) > 2 and t[1] in "#B" else t[:1]
    try:
        return int(t[len(name):])
    except ValueError:
        fail(f"{tok} isn't a note | fix: notes look like C4, F#3, Bb5")
        return 0


def note_period(tok, low):
    t = tok.upper()
    name = t[:2] if len(t) > 2 and t[1] in "#B" else t[:1]
    try:
        octave = int(t[len(name):])
    except ValueError:
        fail(f"{tok} isn't a note | fix: notes look like C4, F#3, Bb5")
    if name not in NOTES:
        fail(f"{tok} isn't a note")
    i = (octave - (2 if low else 3)) * 12 + NOTES[name]
    if not 0 <= i < len(PERIODS):
        fail(f"{tok} is out of range | fix: one line spans three octaves at most, C2 up to B5")
    return PERIODS[i]


def build_mod(tempo, chans, title):
    samples, slot = [], {}

    def sample_for(kind, low=False):
        key = (kind, low)
        if key not in slot:
            samples.append((kind, *instrument(kind, low)))
            slot[key] = len(samples)
        return slot[key]
    length = max(len(s) for _, s in chans)
    rows = -(-length // 64) * 64
    cells = [[(0, 0, 0, 0)] * 4 for _ in range(rows)]  # (sample, period, effect, param)
    for c, (kind, steps) in enumerate(chans):
        notes = [t for t in steps if t not in (".", "-")]
        low = kind != "drums" and any(note_octave(t) < 3 for t in notes)
        for r in range(rows):
            tok = steps[r % len(steps)] if r < length else "."  # a shorter line repeats under the longer ones
            if tok == "-":
                continue
            if tok == ".":
                cells[r][c] = (0, 0, 0xC, 0)
                continue
            if kind == "drums":
                if tok.lower() not in ("k", "s", "h"):
                    fail(f"drums take k, s and h, not {tok}")
                cells[r][c] = (sample_for(tok.lower()), 214, 0, 0)
            else:
                cells[r][c] = (sample_for(kind, low), note_period(tok, low), 0, 0)
    # row 0, last channel without an effect: speed 6, then the tempo
    cells[0] = list(cells[0])
    spare = [c for c in range(4) if cells[0][c][2] == 0]
    s0, p0, _e, _p = cells[0][spare[0] if spare else 3]
    cells[0][spare[0] if spare else 3] = (s0, p0, 0xF, tempo)
    if len(spare) > 1:
        s1, p1, _e, _p = cells[0][spare[1]]
        cells[0][spare[1]] = (s1, p1, 0xF, 6)
    data = bytearray(title.encode("ascii", "replace")[:20].ljust(20, b"\0"))
    for i in range(31):
        if i < len(samples):
            kind, w, ls, ll = samples[i]
            n = len(w) + len(w) % 2
            data += kind.encode()[:22].ljust(22, b"\0") + struct.pack(">HBBHH", n // 2, 0, 64, ls // 2,
                                                                    max(ll // 2, 1))
        else:
            data += b"\0" * 22 + struct.pack(">HBBHH", 0, 0, 0, 0, 1)
    npat = rows // 64
    data += bytes([npat, 127]) + bytes(range(npat)).ljust(128, b"\0") + b"M.K."
    for r in range(rows):
        for c in range(4):
            smp, per, eff, par = cells[r][c]
            data += bytes([(smp & 0xF0) | (per >> 8), per & 0xFF, ((smp & 0xF) << 4) | eff, par])
    for _kind, w, *_ in samples:
        data += w.tobytes() + (b"\0" if len(w) % 2 else b"")
    return bytes(data), samples, cells


def render_mod(tempo, samples, cells, loops=1):
    """play our own .mod back: speed 6, 4 rows per beat, no effects but note cut."""
    row_len = int(RATE * 60 / (tempo * 4))
    rows = len(cells)
    out = np.zeros(row_len * rows * loops, np.float64)
    for c in range(4):
        pos, inc, cur = 0.0, 0.0, None
        for r in range(rows * loops):
            smp, per, eff, _par = cells[r % rows][c]
            if smp:
                cur, pos = samples[smp - 1], 0.0
                inc = PAL / (2 * per) / RATE
            if eff == 0xC:
                cur = None
            if cur is None:
                continue
            _k, w, ls, ll = cur
            idx = pos + inc * np.arange(row_len)
            if ll > 1:
                idx = np.where(idx >= ls + ll, ls + (idx - ls) % ll, idx)
                chunk = w[idx.astype(np.int64) % len(w)]
            else:
                valid = idx < len(w)
                chunk = np.where(valid, w[np.minimum(idx.astype(np.int64), len(w) - 1)], 0)
            out[r * row_len:(r + 1) * row_len] += chunk / 128 * 0.4
            pos += inc * row_len
            if ll > 1 and pos >= ls + ll:
                pos = ls + (pos - ls) % ll
    return np.clip(out, -1, 1)


# ---------------- output formats ----------------

def resample(a, rate):
    n = int(len(a) * rate / RATE)
    return np.interp(np.arange(n) * RATE / rate, np.arange(len(a)), a)


def write_wav(path, a, rate):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())


ADPCM_F = [(0, 0), (60, 0), (115, -52), (98, -55), (122, -60)]


def adpcm_unit(blk, h1, h2, filters=ADPCM_F, rnd=0):
    """pick the filter and shift that encode one 28-sample unit best, given the two samples before it.
    returns (error, filter, shift, nibbles, new h1, new h2). rnd is 32 for XA, 0 for the SPU."""
    best = None
    for f, (k1, k2) in enumerate(filters):
        p1, p2 = h1, h2
        peak = 0
        for s in blk:  # open loop estimate of the residual size
            e = int(s) - ((p1 * k1 + p2 * k2 + rnd) >> 6)
            peak = max(peak, abs(e))
            p1, p2 = int(s), p1
        shift = 12
        while shift > 0 and peak > (7 << (12 - shift)):
            shift -= 1
        # closed loop encode with this filter and shift
        p1, p2, err, nibs = h1, h2, 0, []
        for s in blk:
            pred = (p1 * k1 + p2 * k2 + rnd) >> 6
            q = round(((int(s) - pred) * (1 << shift)) / 4096.0)
            q = max(-8, min(7, q))
            rec = max(-32768, min(32767, ((q << 12) >> shift) + pred))
            err += (rec - int(s)) ** 2
            nibs.append(q & 15)
            p1, p2 = rec, p1
        if best is None or err < best[0]:
            best = (err, f, shift, nibs, p1, p2)
    return best


def adpcm(a, loop=False):
    """PS1 SPU ADPCM: 28 samples per 16-byte block, the filter and shift that fit each block best."""
    pcm = (np.clip(a, -1, 1) * 32767).astype(np.int32)
    pcm = np.concatenate([pcm, np.zeros((-len(pcm)) % 28, np.int32)])
    out = bytearray(16)  # a silent lead-in block, as the sdk tools write
    h1 = h2 = 0
    blocks = len(pcm) // 28
    for b in range(blocks):
        _e, f, shift, nibs, h1, h2 = adpcm_unit(pcm[b * 28:(b + 1) * 28].tolist(), h1, h2)
        flags = 0
        if loop and b == 0:
            flags = 0x04
        if b == blocks - 1:
            flags = 0x03 if loop else 0x01
        out += bytes([(f << 4) | shift, flags]) + bytes(nibs[i] | nibs[i + 1] << 4 for i in range(0, 28, 2))
    return bytes(out)


def c_words(name, raw, kind="u32", per=8):
    if kind == "s16":
        vals = np.frombuffer(raw, "<i2")
        body = ",\n    ".join(", ".join(str(int(v)) for v in vals[i:i + 16]) for i in range(0, len(vals), 16))
        return f"static const short {name}[{len(vals)}] __attribute__((aligned(16))) = {{\n    {body}\n}};\n"
    raw = raw.ljust(-(-len(raw) // 4) * 4, b"\0")
    vals = np.frombuffer(raw, "<u4")
    body = ",\n    ".join(", ".join(f"0x{int(v):08x}" for v in vals[i:i + per]) for i in range(0, len(vals), per))
    return f"static const unsigned int {name}[{len(vals)}] __attribute__((aligned(16))) = {{\n    {body}\n}};\n"


def emit(console, a, out, name, loop, what):
    ident = "".join(c if c.isalnum() else "_" for c in name)
    if console == "ps1":
        rate = 11025 if loop else 22050
        data = adpcm(resample(a, rate), loop)
        pitch = rate * 4096 // 44100
        own_header(out / f"{name}.h").write_text(
            f"// {name}: {what}, made by cart. SPU ADPCM, {rate} hz{', loops in hardware' if loop else ''}.\n"
            "// upload: SpuSetTransferStartAddr(addr); SpuWrite((const uint32_t *)" + ident + "_adpcm, "
            f"{ident}_size);\n// play: SPU_CH_ADDR(ch) = getSPUAddr(addr); SPU_CH_FREQ(ch) = {ident}_pitch; "
            "SPU_CH_VOL_L/R(ch) = 0x3fff; SpuSetKey(1, 1 << ch);\n"
            f"#pragma once\n#define {ident}_size {len(data)}\n#define {ident}_pitch 0x{pitch:04x}\n"
            + c_words(f"{ident}_adpcm", data), encoding="utf-8")
        return f"{len(data) // 1024 + 1}KB"
    if console == "psp":
        rate, chunk = 44100, 1024
        if loop:  # stretch the loop a hair so it's a whole number of chunks and repeats without a gap
            n = max(chunk, round(len(a) / chunk) * chunk)
            a = np.interp(np.linspace(0, len(a), n, endpoint=False), np.arange(len(a)), a)
        else:
            a = np.concatenate([a, np.zeros((-len(a)) % chunk)])
        pcm = (np.clip(a, -1, 1) * 32767).astype("<i2").tobytes()
        own_header(out / f"{name}.h").write_text(
            f"// {name}: {what}, made by cart. 16-bit mono PCM at {rate} hz, {len(pcm) // 2 // chunk} chunks of {chunk}.\n"
            f"// int ch = sceAudioChReserve(PSP_AUDIO_NEXT_CHANNEL, {chunk}, PSP_AUDIO_FORMAT_MONO);\n"
            f"// then per chunk, from a thread: sceAudioOutputBlocking(ch, PSP_AUDIO_VOLUME_MAX, &{ident}_pcm[i * {chunk}]);\n"
            f"#pragma once\n#define {ident}_count {len(pcm) // 2}\n#define {ident}_chunks {len(pcm) // 2 // chunk}\n"
            + c_words(f"{ident}_pcm", pcm, "s16"), encoding="utf-8")
        return f"{len(pcm) // 1024 + 1}KB"
    return None


def main():
    mode, console = sys.argv[1], sys.argv[2]
    if mode == "sfx":
        kind, seed, out, name = sys.argv[3], sys.argv[4], Path(sys.argv[5]), sys.argv[6]
        a = synth(preset(kind, seed))
        if not np.abs(a).max() > 0.01:
            fail(f"that {kind} came out silent | fix: try another number")
        a = a / np.abs(a).max() * 0.9
        write_wav(out / f"{name}.preview.wav", a, RATE)
        if console == "ds":
            (out / "audio").mkdir(exist_ok=True)
            write_wav(out / "audio" / f"{name}.wav", resample(a, 22050), 22050)
            print(f"{kind} sound, {len(a) / RATE:.2f}s -> audio/{name}.wav (maxmod: mmEffect(SFX_{name.upper()}))")
            return
        size = emit(console, a, out, name, False, f"{kind} sound {seed}")
        print(f"{kind} sound, {len(a) / RATE:.2f}s -> {name}.h ({size})")
        return
    src, out, name = Path(sys.argv[3]), Path(sys.argv[4]), sys.argv[5]
    tempo, chans = parse_song(src.read_text(errors="replace", encoding="utf-8"))
    mod, samples, cells = build_mod(tempo, chans, name)
    a = render_mod(tempo, samples, cells)
    secs = len(a) / RATE
    write_wav(out / f"{name}.preview.wav", render_mod(tempo, samples, cells, loops=2), RATE)
    if console == "ds":
        (out / "audio").mkdir(exist_ok=True)
        (out / "audio" / f"{name}.mod").write_bytes(mod)
        print(f"{secs:.1f}s loop -> audio/{name}.mod (maxmod: mmStart(MOD_{name.upper()}, MM_PLAY_LOOP))")
        return
    if console == "ps1" and secs > 24:
        fail(f"a {secs:.0f}s loop won't fit in the ps1 sound chip | fix: keep it under 24s, or make the lines shorter")
    size = emit(console, a, out, name, True, f"{secs:.1f}s song loop")
    print(f"{secs:.1f}s loop -> {name}.h ({size})")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
