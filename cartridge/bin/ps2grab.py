"""ps2 grab: the textures a game has in GS memory, out of a libretro pcsx2 (LRPS2) save state.

layout from LRPS2's libretro/main.c (state_write): the BIOS and subsystem blocks (tagged, their size
depends on the moment) end with the "deci2" tag, then EE ram, IOP ram, the EE and IOP hardware
registers, the scratchpad, VU0/VU1 data and micro memory, then the SPU2, PAD and GS blocks.
the GS block (pcsx2/GS/GSStateFile.c, version 8) is its registers, then the 4MB local memory.
swizzle tables are pcsx2/GS/GSTables.c; pinned by tests/grab/ps2gs.
"""
import struct

import numpy as np
import rip

EE_RAM, IOP_RAM, HW, IOP_HW, SCRATCH = 32 << 20, 2 << 20, 0x10000, 0x10000, 0x4000
VU0_MEM, VU1_MEM, VU0_MICRO, VU1_MICRO = 0x1000, 0x4000, 0x1000, 0x4000
SPU2_MEM = 4 + 0x10000 + 0x200000  # spu2id, register memory, sample memory, then its version
SPU2_TO_GS = 0x2133DA  # the SPU2 and PAD blocks together, LRPS2 build of 2026-12-07
GS_VERSION, GS_REGS, VM = 8, 364, 4 << 20

# GSTables.c: blocks in a page (rows, cols), pixels in a block (rows, cols)
BLOCK32 = (4, 8, "0 1 4 5 16 17 20 21 2 3 6 7 18 19 22 23 8 9 12 13 24 25 28 29 10 11 14 15 26 27 30 31")
BLOCK16 = (8, 4, "0 2 8 10 1 3 9 11 4 6 12 14 5 7 13 15 16 18 24 26 17 19 25 27 20 22 28 30 21 23 29 31")
BLOCK16S = (8, 4, "0 2 16 18 1 3 17 19 8 10 24 26 9 11 25 27 4 6 20 22 5 7 21 23 12 14 28 30 13 15 29 31")
BLOCK8 = BLOCK32
BLOCK4 = BLOCK16
COLUMN32 = (8, 8, "0 1 4 5 8 9 12 13 2 3 6 7 10 11 14 15 16 17 20 21 24 25 28 29 18 19 22 23 26 27 30 31 32 33 36 37 40 41 44 45 34 35 38 39 42 43 46 47 48 49 52 53 56 57 60 61 50 51 54 55 58 59 62 63")
COLUMN16 = (8, 16, "0 2 8 10 16 18 24 26 1 3 9 11 17 19 25 27 4 6 12 14 20 22 28 30 5 7 13 15 21 23 29 31 32 34 40 42 48 50 56 58 33 35 41 43 49 51 57 59 36 38 44 46 52 54 60 62 37 39 45 47 53 55 61 63 64 66 72 74 80 82 88 90 65 67 73 75 81 83 89 91 68 70 76 78 84 86 92 94 69 71 77 79 85 87 93 95 96 98 104 106 112 114 120 122 97 99 105 107 113 115 121 123 100 102 108 110 116 118 124 126 101 103 109 111 117 119 125 127")
COLUMN8 = (16, 16, "0 4 16 20 32 36 48 52 2 6 18 22 34 38 50 54 8 12 24 28 40 44 56 60 10 14 26 30 42 46 58 62 33 37 49 53 1 5 17 21 35 39 51 55 3 7 19 23 41 45 57 61 9 13 25 29 43 47 59 63 11 15 27 31 96 100 112 116 64 68 80 84 98 102 114 118 66 70 82 86 104 108 120 124 72 76 88 92 106 110 122 126 74 78 90 94 65 69 81 85 97 101 113 117 67 71 83 87 99 103 115 119 73 77 89 93 105 109 121 125 75 79 91 95 107 111 123 127 128 132 144 148 160 164 176 180 130 134 146 150 162 166 178 182 136 140 152 156 168 172 184 188 138 142 154 158 170 174 186 190 161 165 177 181 129 133 145 149 163 167 179 183 131 135 147 151 169 173 185 189 137 141 153 157 171 175 187 191 139 143 155 159 224 228 240 244 192 196 208 212 226 230 242 246 194 198 210 214 232 236 248 252 200 204 216 220 234 238 250 254 202 206 218 222 193 197 209 213 225 229 241 245 195 199 211 215 227 231 243 247 201 205 217 221 233 237 249 253 203 207 219 223 235 239 251 255")
COLUMN4 = (16, 32, "0 8 32 40 64 72 96 104 2 10 34 42 66 74 98 106 4 12 36 44 68 76 100 108 6 14 38 46 70 78 102 110 16 24 48 56 80 88 112 120 18 26 50 58 82 90 114 122 20 28 52 60 84 92 116 124 22 30 54 62 86 94 118 126 65 73 97 105 1 9 33 41 67 75 99 107 3 11 35 43 69 77 101 109 5 13 37 45 71 79 103 111 7 15 39 47 81 89 113 121 17 25 49 57 83 91 115 123 19 27 51 59 85 93 117 125 21 29 53 61 87 95 119 127 23 31 55 63 192 200 224 232 128 136 160 168 194 202 226 234 130 138 162 170 196 204 228 236 132 140 164 172 198 206 230 238 134 142 166 174 208 216 240 248 144 152 176 184 210 218 242 250 146 154 178 186 212 220 244 252 148 156 180 188 214 222 246 254 150 158 182 190 129 137 161 169 193 201 225 233 131 139 163 171 195 203 227 235 133 141 165 173 197 205 229 237 135 143 167 175 199 207 231 239 145 153 177 185 209 217 241 249 147 155 179 187 211 219 243 251 149 157 181 189 213 221 245 253 151 159 183 191 215 223 247 255 256 264 288 296 320 328 352 360 258 266 290 298 322 330 354 362 260 268 292 300 324 332 356 364 262 270 294 302 326 334 358 366 272 280 304 312 336 344 368 376 274 282 306 314 338 346 370 378 276 284 308 316 340 348 372 380 278 286 310 318 342 350 374 382 321 329 353 361 257 265 289 297 323 331 355 363 259 267 291 299 325 333 357 365 261 269 293 301 327 335 359 367 263 271 295 303 337 345 369 377 273 281 305 313 339 347 371 379 275 283 307 315 341 349 373 381 277 285 309 317 343 351 375 383 279 287 311 319 448 456 480 488 384 392 416 424 450 458 482 490 386 394 418 426 452 460 484 492 388 396 420 428 454 462 486 494 390 398 422 430 464 472 496 504 400 408 432 440 466 474 498 506 402 410 434 442 468 476 500 508 404 412 436 444 470 478 502 510 406 414 438 446 385 393 417 425 449 457 481 489 387 395 419 427 451 459 483 491 389 397 421 429 453 461 485 493 391 399 423 431 455 463 487 495 401 409 433 441 465 473 497 505 403 411 435 443 467 475 499 507 405 413 437 445 469 477 501 509 407 415 439 447 471 479 503 511")


def _table(t):
    rows, cols, nums = t
    return np.array(nums.split(), np.int64).reshape(rows, cols)


# psm: (block table, column table, bits per pixel, page width, page height)
LAYOUT = {
    "32": (_table(BLOCK32), _table(COLUMN32), 32, 64, 32),
    "16": (_table(BLOCK16), _table(COLUMN16), 16, 64, 64),
    "16S": (_table(BLOCK16S), _table(COLUMN16), 16, 64, 64),
    "8": (_table(BLOCK8), _table(COLUMN8), 8, 128, 64),
    "4": (_table(BLOCK4), _table(COLUMN4), 4, 128, 128),
}
# texture formats: psm number -> (name, layout, bits that hold the pixel)
PSM = {0x00: ("ct32", "32"), 0x01: ("ct24", "32"), 0x02: ("ct16", "16"), 0x0A: ("ct16s", "16S"),
       0x13: ("t8", "8"), 0x14: ("t4", "4"), 0x1B: ("t8h", "32"), 0x24: ("t4hl", "32"), 0x2C: ("t4hh", "32")}
CLUT_PSM = {0x00: "32", 0x02: "16", 0x0A: "16S"}


def bits(v, lo, n):
    return (v >> lo) & ((1 << n) - 1)


def pixel_index(layout, bp, bw, xs, ys):
    """where pixels (xs, ys) of a buffer sit in GS memory, counted in that format's pixels."""
    blk, col, bpp, pw, ph = LAYOUT[layout]
    ch, cw = col.shape
    per_row = bw * 64 // pw  # pages across the buffer (an 8/4-bit buffer one unit wide has none: rows wrap, as on the GS)
    block = (bp + (ys // ph) * per_row * 32 + (xs // pw) * 32 + blk[(ys % ph) // ch, (xs % pw) // cw]) & 0x3FFF
    return block * (2048 // bpp) + col[ys % ch, xs % cw]


def read_pixels(vm, layout, bp, bw, xs, ys):
    """raw pixel values: u32/u16/u8/nibble by layout."""
    idx = pixel_index(layout, bp, bw, xs, ys)
    bpp = LAYOUT[layout][2]
    if bpp == 32:
        return vm.view("<u4")[idx]
    if bpp == 16:
        return vm.view("<u2")[idx].astype(np.uint32)
    if bpp == 8:
        return vm[idx].astype(np.uint32)
    return ((vm[idx >> 1] >> ((idx & 1) * 4)) & 15).astype(np.uint32)


def colors(raw, layout, psm, texa):
    """raw ct32/ct24/ct16 values to rgba, alpha doubled (ps2 0x80 is solid) like the GS's TEXA rules."""
    ta0, aem, ta1 = bits(texa, 0, 8), bits(texa, 15, 1), bits(texa, 32, 8)
    if LAYOUT[layout][2] == 32:
        r, g, b, a = raw & 0xFF, (raw >> 8) & 0xFF, (raw >> 16) & 0xFF, raw >> 24
        if psm == 0x01:
            a = np.where(aem & ((raw & 0xFFFFFF) == 0), 0, ta0)
    else:
        r, g, b = (raw & 31) << 3, ((raw >> 5) & 31) << 3, ((raw >> 10) & 31) << 3
        a = np.where(raw & 0x8000, ta1, np.where(aem & ((raw & 0x7FFF) == 0), 0, ta0))
    a = np.minimum(np.asarray(a, np.uint32) * 2, 255)
    return np.stack([r, g, b, np.broadcast_to(a, r.shape)], -1).astype(np.uint8)


def clut(vm, tex0, texclut, texa, count):
    cbp, cpsm, csm = bits(tex0, 37, 14), bits(tex0, 51, 4), bits(tex0, 55, 1)
    layout = CLUT_PSM.get(cpsm)
    if layout is None:
        raise ValueError("unknown clut format")
    i = np.arange(count)
    if csm:  # csm2: one row of 16-bit colours at TEXCLUT's spot
        xs, ys = bits(texclut, 6, 6) * 16 + i, np.full(count, bits(texclut, 12, 10))
        raw = read_pixels(vm, layout, cbp, max(1, bits(texclut, 0, 6)), xs, ys)
    elif count == 256:  # csm1 8-bit: a 16x16 image with the middle two blocks of every 32 swapped
        j = (i & 0xE7) | ((i & 0x08) << 1) | ((i & 0x10) >> 1)
        raw = read_pixels(vm, layout, cbp, 1, j % 16, j // 16)
    else:  # csm1 4-bit: an 8x2 image
        raw = read_pixels(vm, layout, cbp, 1, i % 8, i // 8)
    return colors(raw, layout, cpsm, texa)


def texture(vm, tex0, texclut, texa):
    tbp, tbw, psm = bits(tex0, 0, 14), bits(tex0, 14, 6), bits(tex0, 20, 6)
    w, h = 1 << bits(tex0, 26, 4), 1 << bits(tex0, 30, 4)
    name, layout = PSM[psm]
    ys, xs = np.mgrid[0:h, 0:w]
    raw = read_pixels(vm, layout, tbp, max(tbw, 1), xs, ys)
    if psm in (0x00, 0x01, 0x02, 0x0A):
        rgba = colors(raw, layout, psm, texa)
    else:
        shift = {0x1B: 24, 0x24: 24, 0x2C: 28}.get(psm, 0)
        idx = (raw >> shift) & (0xFF if name.startswith("t8") else 0xF)
        rgba = clut(vm, tex0, texclut, texa, 256 if name.startswith("t8") else 16)[idx]
    return rip.np_image(rgba.reshape(-1, 4), w, h), name


def sane_tex0(v):
    psm, tw, th, tbw = bits(v, 20, 6), bits(v, 26, 4), bits(v, 30, 4), bits(v, 14, 6)
    if psm not in PSM or not (3 <= tw <= 10 and 3 <= th <= 10) or bits(v, 61, 3) > 5:
        return False
    if psm in (0x13, 0x14, 0x1B, 0x24, 0x2C) and (bits(v, 51, 4) not in CLUT_PSM or bits(v, 37, 14) == 0x3FFF):
        return False
    return tbw > 0 and (psm not in (0x13, 0x14) or tbw % 2 == 0 or tbw == 1)


def gif_tex0(mem):
    """TEX0_1/TEX0_2 values in GIF packets the game built. a tag's register list says what follows:
    PACKED gives each register a qword (TEX0 in its low half, A+D as data then register number),
    REGLIST packs 64-bit values back to back. only values under a tag count; loose numbers that
    happen to look like a TEX0 write are how garbage textures sneak in."""
    q = np.frombuffer(mem[:len(mem) // 16 * 16], "<u8").reshape(-1, 2)
    lo, regs = q[:, 0], q[:, 1]
    nloop, flg, nreg = lo & 0x7FFF, (lo >> 58) & 3, (lo >> 60) & 15
    nreg = np.where(nreg == 0, 16, nreg)
    tags = np.zeros(len(q), bool)
    for k in range(16):
        nib = (regs >> np.uint64(4 * k)) & np.uint64(15)
        tags |= (nreg > k) & ((nib == 6) | (nib == 7) | ((nib == 14) & (flg == 0)))
    # bits 16-45 of a GIF tag are unused and zero; machine code that only looks like a tag isn't
    tags &= ((flg == 0) | (flg == 1)) & (nloop > 0) & (nloop <= 256) & ((lo >> np.uint64(16)) & np.uint64((1 << 30) - 1) == 0)
    words, found = q.reshape(-1), []
    for t in np.nonzero(tags)[0][:200000].tolist():
        n, r, reglist = int(nreg[t]), int(regs[t]), int(flg[t]) == 1
        slots = [(k, (r >> (4 * k)) & 15) for k in range(n) if (r >> (4 * k)) & 15 in (6, 7, 14)]
        for loop in range(min(int(nloop[t]), 256)):
            for k, desc in slots:
                at = (t + 1) * 2 + loop * n + k if reglist else (t + 1 + loop * n + k) * 2
                if at + 1 >= len(words):
                    continue
                if reglist or (desc == 14 and int(words[at + 1]) & 0xFF in (6, 7)) or (desc != 14 and not words[at + 1]):
                    found.append(int(words[at]))  # a PACKED TEX0 leaves its qword's top half empty
    return [v for v in dict.fromkeys(found) if sane_tex0(v)]


def payload(state):
    """the core's own bytes out of retroarch's RASTATE wrapper."""
    if state[:7] != b"RASTATE":
        return state
    pos = 8
    while pos + 8 <= len(state):
        tag, size = state[pos:pos + 4], struct.unpack_from("<I", state, pos + 4)[0]
        if tag == b"MEM ":
            return state[pos + 8:pos + 8 + size]
        pos += 8 + ((size + 7) & ~7)
    raise ValueError("no core memory in this save state")


def regions(state):
    data = payload(state)
    tag = data.find(b"deci2" + b"\0" * 27)
    if tag < 0:
        raise ValueError("this save state isn't from the ps2 core cart uses")
    ram = tag + 32 + 4 + 4 + 256  # deci2addr, deci2handler, deci2buffer[256]
    vu1 = ram + EE_RAM + IOP_RAM + HW + IOP_HW + SCRATCH + VU0_MEM
    spu2 = vu1 + VU1_MEM + VU0_MICRO + VU1_MICRO
    if not 0x0F <= struct.unpack_from("<I", data, spu2 + SPU2_MEM)[0] <= 0x20:
        raise ValueError("ps2 save state layout changed (spu2 block moved); re-pin ps2grab.py")
    gs = spu2 + SPU2_TO_GS
    if struct.unpack_from("<I", data, gs)[0] != GS_VERSION:
        raise ValueError("ps2 save state layout changed (gs block moved); re-pin ps2grab.py")
    return {"ram": data[ram:ram + EE_RAM], "vu1": data[vu1:vu1 + VU1_MEM],
            "scratch": data[ram + EE_RAM + IOP_RAM + HW + IOP_HW:][:SCRATCH],
            "gs": data[gs:gs + GS_REGS], "vm": np.frombuffer(data, np.uint8, VM, gs + GS_REGS)}


def gs_reg(gs, off):
    return struct.unpack_from("<Q", gs, off)[0]


TEXCLUT, TEXA, CTX = 20, 36, (124, 220)  # offsets in the GS block; TEX0 is 8 into a context, FRAME 80, SCISSOR 48


def grab(state, out):
    r = regions(state)
    gs, vm = r["gs"], r["vm"]
    texclut, texa = gs_reg(gs, TEXCLUT), gs_reg(gs, TEXA)
    found = [gs_reg(gs, c + 8) for c in CTX if sane_tex0(gs_reg(gs, c + 8))]
    for mem in (r["vu1"], r["scratch"], r["ram"]):
        found += gif_tex0(mem)
    seen = set()
    for t in found:
        key = t & ((1 << 61) - 1) & ~(0x7 << 34)  # TCC/TFX only change how it's drawn
        if key in seen:
            continue
        seen.add(key)
        try:
            img, name = texture(vm, t, texclut, texa)
        except (ValueError, IndexError, KeyError):
            continue
        out.save("textures in use", f"tex_{bits(t, 0, 14):04x}_{name}_{img.width}x{img.height}", img)
    # what the game drew last: context 1's frame buffer inside its scissor box
    frame, sc = gs_reg(gs, CTX[0] + 80), gs_reg(gs, CTX[0] + 48)
    fpsm = {0x00: 0x00, 0x01: 0x01, 0x02: 0x02, 0x0A: 0x0A}.get(bits(frame, 24, 6))
    w, h = bits(sc, 16, 11) + 1, bits(sc, 48, 11) + 1
    if fpsm is not None and 0 < w <= 2048 and 0 < h <= 2048 and bits(frame, 16, 6):
        ys, xs = np.mgrid[0:h, 0:w]
        layout = PSM[fpsm][1]
        raw = read_pixels(vm, layout, bits(frame, 0, 9) * 32, bits(frame, 16, 6), xs, ys)
        rgba = colors(raw, layout, fpsm, 0x80 | (0x80 << 32))
        rgba[..., 3] = 255
        out.save("screen", "frame", rip.np_image(rgba.reshape(-1, 4), w, h))
    # standard images the game has unpacked into ram
    rip.scan_psp_images(r["ram"], out)
