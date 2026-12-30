#!/usr/bin/env python3
"""Renders the shop docs: every .md under docs/ becomes a styled .html beside it.

The Markdown is the source. A few HTML comments steer the styled page and stay invisible on GitHub:

  <!-- kicker: text -->   a note about the next ## heading. It isn't shown
  <!-- demo: name -->     an animated Claude session from demos/<name>.json. The fenced block that
                          follows it is rewritten from the same JSON, so the Markdown shows the
                          session as a transcript and the two can't drift
  <!-- qa -->             until the next ## heading, a **bold** line is a question and the
                          paragraph after it is the answer

It also writes assets/search.json, every section of every page, for the search box, and what the theme
menu needs: assets/theme-list.js, and Garden Tour's own theme-menu.js and theme-menu.css.

Run: python3 docs/build.py
"""
import html
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
THEMES = json.loads((ROOT / "assets/themes.json").read_text(encoding="utf-8"))

NAV = {
    None: [
        ("Docs", [("index", "Shop"), ("cartridge/index", "Cartridge"), ("shears/index", "Shears"), ("trellis/index", "Trellis"), ("quota/index", "Quota"), ("patterns/index", "Patterns")]),
    ],
    "patterns": [
        ("Start Here", [("index", "Overview")]),
        ("Patterns", [("bento", "Bento"), ("answer-styles", "Answer Styles")]),
    ],
    "shears": [
        ("Start Here", [("index", "Overview")]),
        ("The Kit", [
            ("writing", "Writing"),
            ("reviewers", "Reviewers"),
            ("memory", "Memory"),
            ("doc-builders", "Doc Builders"),
        ]),
    ],
    "trellis": [
        ("Start Here", [("index", "Overview"), ("why", "Why It Works This Way")]),
        ("Use It", [
            ("checks", "Work, Moves and Checks"),
            ("adding", "Adding Steps"),
            ("pieces", "Pieces"),
            ("pergola", "The Pergola"),
            ("montages", "Montages"),
        ]),
        ("Make It Yours", [
            ("toolkits", "Toolkits"),
            ("passes", "Passes and Steps"),
            ("tones", "Tones"),
        ]),
        ("Reference", [
            ("tokens", "What It Costs"),
            ("reference", "Commands and Files"),
        ]),
    ],
    "quota": [
        ("Start Here", [("index", "Overview")]),
    ],
    "cartridge": [
        ("Start Here", [("index", "Overview")]),
        ("Use It", [
            ("making", "Making Games"),
            ("modding", "Modding Games"),
            ("memory", "Memory and Cheats"),
            ("handheld", "Handheld"),
        ]),
        ("Reference", [
            ("commands", "Commands"),
            ("how-it-works", "How It Works"),
        ]),
    ],
}
MARKS = {"cartridge": "assets/cartridge/mark.png", "shears": "assets/shears/mark.png", "trellis": "assets/trellis/mark.png", "quota": "assets/prunery-mark.png"}
FOOTER = "Bonsai Shop &middot; by Prunery"

SVG = {
    "window": '<svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="3" width="12" height="10" rx="2"/><path d="M2 6h12"/></svg>',
    "term": '<svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 5l3 3-3 3M8 11h5"/></svg>',
    "ret": '<svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M13 4v4H4M6 6L4 8l2 2"/></svg>',
}


def inline(s, links=True):
    out, last = [], 0
    for m in re.finditer(r"`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)|\*([^*]+)\*", s):
        out.append(html.escape(s[last:m.start()], quote=False))
        if m.group(1) is not None:
            out.append(f"<code>{html.escape(m.group(1), quote=False)}</code>")
        elif m.group(2) is not None:
            out.append(f"<b>{inline(m.group(2))}</b>")
        elif m.group(5) is not None:
            out.append(f"<em>{inline(m.group(5))}</em>")
        else:
            href = m.group(4)
            if not re.match(r"[a-z]+:", href):
                m_md = re.match(r"(.*)\.md(#.*)?$", href)
                if m_md:
                    href = pretty(m_md.group(1)) + (m_md.group(2) or "")
            out.append(f'<a href="{html.escape(href)}">{inline(m.group(3))}</a>')
        last = m.end()
    out.append(html.escape(s[last:], quote=False))
    return "".join(out)


def pretty(page):
    """A page's clean URL, the way GitHub Pages serves it: a folder for an index, no .html otherwise."""
    if page == "index" or page.endswith("/index"):
        return page[:-5] or "./"
    return page


def retina(path):
    """An @2x PNG shows at half its pixel width, so a screenshot reads at the size it had on screen."""
    if "@2x" not in path.name or path.suffix != ".png" or not path.exists():
        return ""
    with open(path, "rb") as f:
        head = f.read(24)
    return f' width="{int.from_bytes(head[16:20], "big") // 2}"'


def shot(md_path, src, alt):
    """A picture on its own line. One with a -light twin beside it shows the one that matches the page."""
    def img(src, cls=""):
        return f'<img src="{html.escape(src)}"{retina(md_path.parent / src)} alt="{html.escape(alt)}"{cls} loading="lazy">'

    light = src.replace("@2x", "-light@2x")
    if light != src and (md_path.parent / light).exists():
        return f'<figure class="shot">{img(src, ' class="in-dark"')}{img(light, ' class="in-light"')}</figure>'
    return f'<figure class="shot">{img(src)}</figure>'


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def transcript(demo):
    lines = []
    for st in demo["seq"]:
        if st["t"] == "user":
            lines += [f"> {st['s']}", ""]
        elif st["t"] == "tool":
            if len(lines) > 1 and lines[-2].startswith("  "):
                lines.pop()
            lines += [f"  {st['label']}", ""]
        elif st["t"] == "claude":
            lines += [re.sub(r"\*\*|`", "", st["s"]), ""]
    return "\n".join(lines).rstrip()


def demo_html(demo):
    data = json.dumps({"chapters": demo["chapters"], "seq": demo["seq"]}, ensure_ascii=False).replace("</", "<\\/")
    title = html.escape(demo["title"])
    return f"""<div class="cs" data-wpm="110" data-claude-wpm="420" role="figure" aria-label="Animated Claude session: {title}">
  <div class="cs-window">
    <div class="cs-bar">{SVG['window']}<span class="cs-title">{title}</span>{SVG['term']}</div>
    <div class="cs-steps"></div>
    <div class="cs-thread" style="height:{demo['height']}px"></div>
    <div class="cs-note"></div>
    <div class="cs-cmd">
      <div class="cs-input empty" data-ph="Reply to Claude"><span class="cs-typed"></span><span class="cs-caret" hidden></span></div>
      {SVG['ret']}
    </div>
  </div>
  <div class="cs-ctl"><button type="button" class="cs-replay">Replay</button></div>
  <script type="application/json" data-cs-steps>{data}</script>
</div>"""


def render(md_path):
    src = md_path.read_text(encoding="utf-8")
    lines = src.split("\n")
    out, i, title, sub, has_demo, in_qa = [], 0, "", "", False, False
    toc = []
    new_md = []

    def para(start):
        j, buf = start, []
        while j < len(lines) and lines[j].strip() and not re.match(r"(#|- |\d+\. |```|\||<!--|> )", lines[j]):
            buf.append(lines[j].strip())
            j += 1
        return " ".join(buf), j

    while i < len(lines):
        ln = lines[i]
        m_demo = re.match(r"<!-- demo: ([\w-]+) -->", ln)
        if m_demo:
            demo = json.loads((md_path.parent / "demos" / f"{m_demo.group(1)}.json").read_text(encoding="utf-8"))
            out.append(demo_html(demo))
            has_demo = True
            new_md.append(ln)
            i += 1
            if i < len(lines) and lines[i].startswith("```"):
                i += 1
                while i < len(lines) and not lines[i].startswith("```"):
                    i += 1
                i += 1
            new_md += ["```text", transcript(demo), "```"]
            continue
        new_md.append(ln)
        if not ln.strip():
            i += 1
            continue
        if ln.startswith("# ") and not title:
            title = ln[2:].strip()
            i += 1
            while i < len(lines) and not lines[i].strip():
                new_md.append(lines[i]); i += 1
            sub, j = para(i)
            new_md += lines[i:j]
            i = j
            continue
        m = re.match(r"<!-- kicker: (.+?) -->", ln)
        if m:
            i += 1
            continue
        if ln.strip() == "<!-- qa -->":
            out.append('<div class="qa">')
            in_qa = True
            i += 1
            continue
        if ln.startswith("## ") or ln.startswith("### "):
            if in_qa:
                out.append("</div>")
                in_qa = False
            h = ln.lstrip("#").strip()
            if ln.startswith("## "):
                toc.append((slug(h), h))
                out.append(f'<h2 class="head" id="{slug(h)}">{inline(h)}</h2>')
            else:
                out.append(f'<h3 class="sub2" id="{slug(h)}">{inline(h)}</h3>')
            i += 1
            continue
        if ln.startswith("```"):
            lang = ln[3:].strip()
            j, buf = i + 1, []
            while j < len(lines) and not lines[j].startswith("```"):
                buf.append(lines[j]); j += 1
            new_md += lines[i + 1:j + 1]
            code = html.escape("\n".join(buf), quote=False)
            out.append(f'<pre><code class="lang-{lang or "text"}">{code}</code></pre>')
            i = j + 1
            continue
        if ln.startswith("|"):
            j, rows = i, []
            while j < len(lines) and lines[j].startswith("|"):
                rows.append([c.strip().replace("\\|", "|") for c in re.split(r"(?<!\\)\|", lines[j].strip()[1:-1])]); j += 1
            new_md += lines[i + 1:j]
            head, body = rows[0], rows[2:]
            t = ['<div class="tablewrap"><table><thead><tr>']
            t += [f"<th>{inline(c)}</th>" for c in head]
            t.append("</tr></thead><tbody>")
            for r in body:
                t.append("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>")
            t.append("</tbody></table></div>")
            out.append("".join(t))
            i = j
            continue
        if re.match(r"(- |\d+\. )", ln):
            tag = "ol" if ln[0].isdigit() else "ul"
            j, items = i, []
            while j < len(lines) and (re.match(r"(- |\d+\. )", lines[j]) or lines[j].startswith("  ")):
                if lines[j].startswith("  ") and items:
                    items[-1] += " " + lines[j].strip()
                else:
                    items.append(re.sub(r"^(- |\d+\. )", "", lines[j]))
                j += 1
            new_md += lines[i + 1:j]
            lis = []
            for it in items:
                pm = re.match(r"\*\*(.+?)\*\* (.*)", it)
                if pm and tag == "ul":
                    lis.append(f'<li class="named"><b>{inline(pm.group(1))}</b> {inline(pm.group(2))}</li>')
                else:
                    lis.append(f"<li>{inline(it)}</li>")
            out.append(f"<{tag}>" + "".join(lis) + f"</{tag}>")
            i = j
            continue
        m = re.fullmatch(r"!\[([^\]]*)\]\(([^)]+)\)", ln.strip())
        if m:
            out.append(shot(md_path, m.group(2), m.group(1)))
            i += 1
            continue
        if ln.startswith("> "):
            j, buf = i, []
            while j < len(lines) and lines[j].startswith("> "):
                buf.append(lines[j][2:].strip()); j += 1
            new_md += lines[i + 1:j]
            out.append(f'<div class="callout">{inline(" ".join(buf))}</div>')
            i = j
            continue
        text, j = para(i)
        new_md += lines[i + 1:j]
        if in_qa and re.fullmatch(r"\*\*(.+)\*\*", text):
            out.append(f'<div class="q">{inline(text[2:-2])}</div>')
        elif in_qa:
            out.append(f'<p class="a">{inline(text)}</p>')
        else:
            out.append(f'<p class="body">{inline(text)}</p>')
        i = j
    if in_qa:
        out.append("</div>")

    md_new = "\n".join(new_md)
    if md_new != src:
        md_path.write_text(md_new, encoding="utf-8")
    return title, sub, "\n".join(out), has_demo, toc


def theme_choices():
    """What the theme menu shows for each theme: three of its colors, on its own background."""
    css = (ROOT / "assets/prunery-theme.css").read_text(encoding="utf-8") + (ROOT / "assets/themes.css").read_text(encoding="utf-8")
    blocks = {}
    for selector, rules in re.findall(r":root([^{,]*)\s*\{([^}]*)\}", css):
        look = re.search(r"data-look=([\w-]+)", selector)
        dark = "[data-theme=dark]" in selector or ("[data-theme" not in selector and bool(re.search(r"color-scheme:\s*dark|--bg:\s*#120d07", rules)))
        if "data-theme]" not in selector and ":not(" not in selector:
            blocks.setdefault((look[1] if look else "prunery", "dark" if dark else "light"), {}).update(re.findall(r"--(bg|green|teal|amber):\s*(#[0-9a-fA-F]+)", rules))
    choices = []
    for theme in THEMES:
        # A theme spells out one mode in full, and the other only where it differs
        light, dark = (blocks.get((theme["id"], mode), {}) for mode in ("light", "dark"))
        both = {"light": {**dark, **light}, "dark": {**light, **dark}}
        colors = {mode: both[mode] for mode in theme["modes"]}
        first = colors[theme["modes"][0]]
        choices.append({**theme, "swatch": [first[name] for name in ("green", "teal", "amber")], "ground": {mode: found["bg"] for mode, found in colors.items()}})
    return choices


def write_theme_menu():
    """The menu is Garden Tour's own, so there is one to look after. Its files are copied in as they are."""
    for name in ("theme-menu.js", "theme-menu.css"):
        shutil.copyfile(ROOT.parent / "shears/skills/garden-tour/assets" / name, ROOT / "assets" / name)
    (ROOT / "assets/theme-list.js").write_text(f"window.SHOP_THEMES = {json.dumps(theme_choices())};\n", encoding="utf-8")


SEARCH = ('<div class="search" hidden><input type="search" placeholder="Search" aria-label="Search the docs" role="combobox" aria-autocomplete="list" aria-keyshortcuts="Meta+K Control+K" '
          'aria-expanded="false" aria-controls="results" autocomplete="off" spellcheck="false">'
          '<div class="results" hidden><div id="results" role="listbox" aria-label="Results"></div><p role="status"></p></div></div>')


def plain(markup):
    """The words in some HTML, without the data that runs a demo."""
    markup = re.sub(r"<(script|svg|button).*?</\1>", " ", markup, flags=re.S)
    markup = re.sub(r'(<li class="named"><b>.*?)</b>', r"\1:</b>", markup)
    words = re.sub(r"<[^>]+>", " ", markup)
    return re.sub(r"\s+([.,;:!?])", r"\1", re.sub(r"\s+", " ", html.unescape(words))).strip()


def sections(url, plugin, title, sub, body):
    """What the search box looks through: the top of the page, then one entry for each heading."""
    parts = re.split(r'<h[23] class="[^"]+" id="([^"]+)">(.*?)</h[23]>', body)
    found = [{"url": url, "plugin": plugin, "page": title, "heading": title, "text": plain(f"{inline(sub)} {parts[0]}")}]
    for anchor, heading, text in zip(parts[1::3], parts[2::3], parts[3::3]):
        found.append({"url": f"{url}#{anchor}", "plugin": plugin, "page": title, "heading": plain(heading), "text": plain(text)})
    return found


def page(md_path):
    rel = md_path.relative_to(ROOT)
    depth = len(rel.parts) - 1
    up = "../" * depth
    section = rel.parts[0] if depth else None
    name = md_path.stem
    title, sub, body, has_demo, toc = render(md_path)
    mark = f"{up}{MARKS.get(section, 'assets/prunery-mark.png')}"
    docmark = f'<img class="docmark" src="{mark}" alt="">\n      ' if section in MARKS and name == "index" else ""

    nav = ['<aside class="sidenav">',
           f'<div class="top"><a class="brand" href="{pretty(up + 'index')}"><img src="{up}assets/prunery-mark.png" alt=""><span>Bonsai Shop<span class="by">by Prunery</span></span></a>'
           '<button type="button" class="theme-button" hidden></button></div>', SEARCH]
    if section in NAV:
        nav.append('<nav aria-label="Docs">')
    for label, items in NAV.get(section, []):
        nav.append(f'<div class="lab">{label}</div>')
        for target, text in items:
            here = target == name
            active = ' active" aria-current="page' if here else ""
            nav.append(f'<a class="item{active}" href="{pretty(target)}">{text}</a>')
    if section in NAV:
        nav.append("</nav>")
    nav.append("</aside>")
    on_page = ""
    if len(toc) > 1:
        links = "".join(f'<a href="#{anchor}">{inline(text)}</a>' for anchor, text in toc)
        on_page = f'<nav class="toc" aria-label="On this page"><div class="lab">On This Page</div>{links}</nav>'
    if not section:
        page_title = title
    elif name == "index":
        page_title = f"{title} · Bonsai Shop"
    else:
        page_title = f"{title} · {section.capitalize()}"
    scripts = (f'<script src="{up}assets/anchors.js" defer></script>\n'
               f'  <script src="{up}assets/search.js" data-base="{up or "./"}" defer></script>')
    if has_demo:
        scripts = f'<script src="{up}assets/session.js" defer></script>\n  ' + scripts
    doc = f"""<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{inline(page_title)}</title>
<link rel="icon" href="{mark}">
<script src="{up}assets/theme-list.js"></script>
<script src="{up}assets/theme.js"></script>
<script src="{up}assets/theme-menu.js" defer></script>
<link rel="stylesheet" href="{up}assets/prunery-theme.css">
<link rel="stylesheet" href="{up}assets/themes.css">
<link rel="stylesheet" href="{up}assets/theme-menu.css">
<link rel="stylesheet" href="{up}assets/docs.css">
</head>
<body class="withnav{' withtoc' if on_page else ''}">
  <a class="skip" href="#main">Skip to the page</a>
  {chr(10).join(nav)}
  {on_page}
  <main class="wrap" id="main" tabindex="-1">
    <div class="dochead">
      {docmark}<h1>{inline(title)}</h1>
      <p class="sub">{inline(sub)}</p>
    </div>
{body}
    <footer>{FOOTER}</footer>
  </main>
  {scripts}
</body>
</html>
"""
    out = md_path.with_suffix(".html")
    out.write_text(doc, encoding="utf-8")
    url = pretty(str(rel.with_suffix("")))
    return out, sections("" if url == "./" else url, section.capitalize() if section else "", title, sub, body)


def main():
    mds = [p for p in ROOT.rglob("*.md") if "demos" not in p.parts]
    write_theme_menu()
    index = []
    for p in sorted(mds):
        out, found = page(p)
        index += found
        print(out.relative_to(ROOT))
    (ROOT / "assets/search.json").write_text(json.dumps(index, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
