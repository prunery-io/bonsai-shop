"""put changed files back into a psp or ps2 iso without rebuilding it.

usage: iso.py <original.iso> <unpacked folder> <new.iso>
a file that still fits its old slot is written over itself at the same sector (what UMD-Replace does),
so every other file keeps its exact place. a file that grew moves to the end of the image and its
directory entry points there. prints one summary line.
"""
import os
import shutil
import struct
import subprocess
import sys
from pathlib import Path

SECTOR = 2048
SKIP = {"cartridge-mod.json"}


def records(iso, lba, size):
    """every entry in one directory extent: (name, record offset in the iso, lba, size, is_dir)."""
    iso.seek(lba * SECTOR)
    data = iso.read(size)
    pos = 0
    while pos < len(data):
        n = data[pos]
        if n == 0:  # records never cross a sector; the rest of this one is padding
            pos = (pos // SECTOR + 1) * SECTOR
            continue
        rec = data[pos:pos + n]
        flen = rec[32]
        raw = rec[33:33 + flen]
        if raw not in (b"\0", b"\1"):
            name = raw.decode("ascii", "replace").split(";")[0].removesuffix(".")
            yield (name, lba * SECTOR + pos, struct.unpack_from("<I", rec, 2)[0],
                   struct.unpack_from("<I", rec, 10)[0], bool(rec[25] & 2))
        pos += n


def walk(iso, base=0):
    """base: where a layer starts. a two-layer ps2 dvd's second layer is its own volume whose
    sector numbers count from base; everything returned here is absolute."""
    iso.seek((base + 16) * SECTOR)
    pvd = iso.read(SECTOR)
    if pvd[1:6] != b"CD001":
        raise ValueError("not an iso9660 image")
    root = pvd[156:156 + 34]
    files, extents = {}, []
    stack = [("", base + struct.unpack_from("<I", root, 2)[0], struct.unpack_from("<I", root, 10)[0])]
    seen = set()
    while stack:
        prefix, lba, size = stack.pop()
        if lba in seen:
            continue
        seen.add(lba)
        extents.append((lba, size))
        for name, rec_off, flba, fsize, is_dir in records(iso, lba, size):
            path = f"{prefix}{name}"
            if is_dir:
                stack.append((path + "/", base + flba, fsize))
            else:
                files[path.upper()] = (path, rec_off, base + flba, fsize)
                extents.append((base + flba, fsize))
    return files, extents, base + struct.unpack_from("<I", pvd, 80)[0]


def second_layer(iso, volume):
    """a two-layer ps2 dvd has a second volume descriptor right where the first volume ends."""
    iso.seek(volume * SECTOR)
    return volume - 16 if iso.read(6)[1:6] == b"CD001" else None


def same(iso, lba, path):
    iso.seek(lba * SECTOR)
    with open(path, "rb") as f:
        while True:
            a = f.read(1 << 20)
            if not a:
                return True
            if iso.read(len(a)) != a:
                return False


def clone(src, dst):
    """copy-on-write on apfs, a plain copy elsewhere."""
    if sys.platform == "darwin" and subprocess.run(["cp", "-c", str(src), str(dst)], check=False).returncode == 0:
        return
    shutil.copyfile(src, dst)


def main():
    src, folder, dst = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    with open(src, "rb") as iso:
        files, extents, volume = walk(iso)
        layer1 = second_layer(iso, volume)
        bases = {key: 0 for key in files}
        if layer1 is not None:
            files1, extents1, _end = walk(iso, layer1)
            bases.update({key: layer1 for key in files1 if key not in files})
            files.update({k: v for k, v in files1.items() if k not in files})
            extents += extents1
        on_disk = {}
        for p in folder.rglob("*"):
            if p.is_file() and p.name not in SKIP:
                on_disk[p.relative_to(folder).as_posix().upper()] = p
        extra = sorted(on_disk[k].relative_to(folder).as_posix() for k in on_disk if k not in files)
        if extra:
            print(f"FAIL new files can't go into a disc, only replacements: {', '.join(extra[:3])}")
            sys.exit(1)
        changed = []
        for key, p in on_disk.items():
            _path, rec_off, lba, size = files[key]
            new = p.stat().st_size
            if new != size or not same(iso, lba, p):
                changed.append((key, p, rec_off, lba, size, new))
    if not changed:
        print("FAIL nothing changed in that folder, so there's nothing to repack")
        sys.exit(1)
    # a file's slot runs to the next thing on the disc, so a small growth into padding stays in place
    starts = sorted({lba for lba, _ in extents})
    end = volume
    tmp = dst.with_name(dst.name + ".part")
    clone(src, tmp)
    moved = 0
    try:
        with open(tmp, "r+b") as out:
            for key, p, rec_off, lba, _size, new in sorted(changed, key=lambda c: c[3]):
                nxt = next((s for s in starts if s > lba), volume if lba < volume else 1 << 32)
                if -(-new // SECTOR) <= nxt - lba:
                    at = lba
                elif layer1 is not None:
                    raise ValueError(f"{p.name} grew past its old space; on a two-layer disc edited files have to fit")
                else:
                    at, end = end, end + -(-new // SECTOR)
                    moved += 1
                out.seek(at * SECTOR)
                with open(p, "rb") as f:
                    shutil.copyfileobj(f, out, 1 << 20)
                pad = (-new) % SECTOR
                out.write(b"\0" * pad)
                if at == lba:  # clear the rest of the old slot so a shorter file leaves no stale tail
                    left = min(nxt, lba + -(-_size // SECTOR)) * SECTOR - (at * SECTOR + new + pad)
                    if left > 0:
                        out.write(b"\0" * left)
                rel = at - bases[key]  # directory records count from their own layer's start
                out.seek(rec_off + 2)
                out.write(struct.pack("<I", rel) + struct.pack(">I", rel) + struct.pack("<I", new) + struct.pack(">I", new))
            if end != volume:
                for vd in range(16, 32):
                    out.seek(vd * SECTOR)
                    head = out.read(7)
                    if head[1:6] != b"CD001":
                        break
                    if head[0] in (1, 2):
                        out.seek(vd * SECTOR + 80)
                        out.write(struct.pack("<I", end) + struct.pack(">I", end))
                    if head[0] == 255:
                        break
                out.truncate(end * SECTOR)
        os.replace(tmp, dst)
    finally:
        Path(tmp).unlink(missing_ok=True)
    print(f"{len(changed)} file{'s' if len(changed) != 1 else ''} replaced"
          + (f", {moved} grew and moved to the end" if moved else ", all in place"))


if __name__ == "__main__":
    try:
        main()
    except ValueError as e:  # plain refusals: not a disc, or a file that can't fit
        print(f"FAIL {e}")
        sys.exit(1)
    except (OSError, struct.error) as e:
        print(f"FAIL {type(e).__name__}: {e}")
        sys.exit(1)
