#!/usr/bin/env python3
"""flow-deck icon tools — move icons between inlined data-URIs and referenced files
without ever dragging the base64 through an LLM's context.

  python3 icon-tools.py extract "<deck>.html"   # inlined -> files in <deck>-icons/, IC rewritten to paths
  python3 icon-tools.py inline  "<deck>.html"    # referenced files -> inlined raw-byte data-URIs

windows: python icon-tools.py, or py icon-tools.py.

extract = authoring mode (small, cheap-to-edit deck). inline = delivery (one portable file).
both are lossless: extract decodes the raw original bytes, inline re-embeds them as-is.
the IC object must be a single `const IC = {...};` line of `"key":"value"` string pairs.
"""
import json, base64, os, re, sys

EXT  = {"image/png":"png","image/svg+xml":"svg","image/jpeg":"jpg","image/jpg":"jpg","image/webp":"webp","image/gif":"gif"}
MIME = {v:k for k,v in EXT.items()} | {"jpg":"image/jpeg","svg":"image/svg+xml"}

def find_ic(lines):
    for i, ln in enumerate(lines):
        if ln.lstrip().startswith("const IC"):
            return i
    sys.exit("could not find a `const IC` line")

def parse_ic(line):
    body = re.sub(r'^\s*const\s+IC\s*=\s*', '', line.strip()).rstrip()
    if body.endswith(";"): body = body[:-1].rstrip()
    return json.loads(body)

def write_ic(ic):
    return "const IC = " + json.dumps(ic, ensure_ascii=False) + ";\n"

def extract(deck):
    icondir_name = os.path.splitext(os.path.basename(deck))[0] + "-icons"
    # keep the established ybr-icons name if the deck is the YBR one
    icondir_name = "ybr-icons" if "Yellow Brick Road" in deck else icondir_name
    icondir = os.path.join(os.path.dirname(deck), icondir_name)
    os.makedirs(icondir, exist_ok=True)
    lines = open(deck, encoding="utf-8").readlines()
    idx = find_ic(lines); ic = parse_ic(lines[idx])
    out, n = {}, 0
    for k, v in ic.items():
        m = re.match(r'data:([^;]+);base64,(.*)$', v, re.DOTALL) if isinstance(v, str) else None
        if m:
            ext = EXT.get(m.group(1).strip().lower(), "bin")
            fn = f"{k}.{ext}"
            open(os.path.join(icondir, fn), "wb").write(base64.b64decode(m.group(2)))
            out[k] = f"{icondir_name}/{fn}"; n += 1
        else:
            out[k] = v
    lines[idx] = write_ic(out); open(deck, "w", encoding="utf-8").writelines(lines)
    print(f"extracted {n} icons -> {icondir}; deck now {os.path.getsize(deck)/1024:.1f} KB")

def inline(deck):
    base = os.path.dirname(deck)
    lines = open(deck, encoding="utf-8").readlines()
    idx = find_ic(lines); ic = parse_ic(lines[idx])
    out, n = {}, 0
    for k, v in ic.items():
        if isinstance(v, str) and not v.startswith("data:") and re.search(r'\.(png|svg|jpe?g|webp|gif)$', v, re.I):
            p = os.path.join(base, v)
            ext = v.rsplit(".", 1)[-1].lower()
            mime = MIME.get(ext, "application/octet-stream")
            b64 = base64.b64encode(open(p, "rb").read()).decode()
            out[k] = f"data:{mime};base64,{b64}"; n += 1
        else:
            out[k] = v
    lines[idx] = write_ic(out); open(deck, "w", encoding="utf-8").writelines(lines)
    print(f"inlined {n} icons; deck now {os.path.getsize(deck)/1024/1024:.1f} MB (portable single file)")

if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("extract", "inline"):
        sys.exit(__doc__)
    (extract if sys.argv[1] == "extract" else inline)(sys.argv[2])
