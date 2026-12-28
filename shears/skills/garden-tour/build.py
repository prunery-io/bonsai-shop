#!/usr/bin/env python3
"""Build a garden tour page.

  build.py spec.json out.html        one HTML file with everything inside it
  build.py --text spec.json folder   the text version, a file for each place it gets posted
  build.py --pack spec.json folder   everything a page needs, for another machine to build
  build.py --render pack.json out.json --media address --title words
                                     a page from a pack, with its files at that address
  build.py --screens [word]          the screens this project's brand already has
  build.py --devices                 the frames a picture can go in

Paths in a spec are relative to the spec. SKILL.md describes the spec and the brand file.
Recordings and sounds need ffmpeg.
"""
import hashlib
import json
import os
import re
import sys
import tempfile
from html import escape

from brand import ANY_THEME, BRAND_FILE, Brand, find_brand_file, swatch
from files import SpecError, asset, asset_json, read_json, script_json, slug, speak_utf8, write_text
from media import MEGABYTE, Workspace, address, content_key, is_packed, is_video, picture_size, video_seconds, video_size
from notes import PICTURE_KEYS, PLATFORMS, app_name, for_claude, notes_for, platform_list, search_entries, text_choices, write_outlets

DEVICES = asset_json("devices.json")
PLATFORM_ICONS = asset_json("platform-icons.json")
LINE_ICONS = {**PLATFORM_ICONS, **asset_json("line-icons.json")}
NO_FRAME = "none"
MAX_PAGE_BYTES = 15 * MEGABYTE
MAX_WORDS = {"title": 8, "lead": 20, "text": 32, "name": 6}
MAX_LINES, MAX_BARS, MAX_NUMBERS, MAX_FIGURES = 12, 6, 3, 3
SPEEDS = (0.5, 1, 2)
SAME_SHAPE = 0.02
TALLEST_WITH_ISLAND = 0.5
LONG_DASH = re.compile("[\u2013\u2014]")
TEAM_TALK = re.compile(
    r"what.?s next|next steps?|coming soon|roadmap|known issues?|where it stands|under the hood|how it was built|lines of code"
    r"|heads.?up|your turn|waiting on|hold off|\bon main\b|pull request|untested|\bnot (yet )?tested|\bnot yet\b"
    r"|(hasn.?t|haven.?t) been (tested|tried|released|deployed|merged|checked)"
    r"|needs? (a |an |to be )?(\w+ )?(release|deploy|merge|code review)",
    re.I)
STEP_PICTURE_KEYS = (*PICTURE_KEYS, "packed", "dark", "device", "alt", "theme", "mode", "save", "app")
RECORDING_KEYS = ("img", "packed", "video", "url", "device", "alt", "start", "end")
CAPTION = '<div class="caption"><p class="count"></p><div aria-live="polite"><p class="now"></p><p class="sub"></p></div></div>'
LINK = re.compile(r"https://[^\s<&]+[\w/]")


def button(label, classes="pill"):
    return f'<button type="button" class="{classes}">{label}</button>'


def same_shape(one, other):
    return abs(one["ratio"] / other["ratio"] - 1) <= SAME_SHAPE


class Tour:
    """One product's update: its header and its blocks, as HTML plus the media the HTML points at."""

    def __init__(self, spec, base, brand, workspace):
        self.notes = notes_for(spec)
        self.spec, self.base, self.brand, self.workspace = spec, base, brand, workspace
        self.id = slug(f"{spec.get('app') or 'tour'}-{spec.get('id') or spec['title']}")
        self.theme = spec.get("theme") or next(iter(brand.themes))
        if self.theme not in brand.themes:
            raise SpecError(f"{self.theme} is not a theme, pick from {', '.join(brand.themes)}")
        self.themes = [self.theme]
        self.offers_themes = spec.get("themeMenu", True)
        self.offers_text = spec.get("textVersion", True)
        self.pictures, self.media, self.to_save, self.problems = {}, {}, [], []

    # Copy

    def checked(self, owner, key):
        """A piece of copy, with anything wrong about it noted."""
        text = str(owner.get(key, ""))
        words = len(text.split())
        if words > MAX_WORDS[key]:
            self.problems.append(f"{words} words, {MAX_WORDS[key]} at most: {text}")
        if LONG_DASH.search(text):
            self.problems.append(f"no long dashes: {text}")
        if TEAM_TALK.search(text):
            self.problems.append(f"that is for the team, and this page is for whoever uses the product: {text}")
        return text

    def copy(self, owner, key):
        return escape(self.checked(owner, key))

    def heading(self, block):
        if not block.get("title"):
            return ""
        text = f"<p>{self.copy(block, 'text')}</p>" if block.get("text") else ""
        return f"<h2>{self.copy(block, 'title')}</h2>{text}"

    def note(self, picture):
        return f"<small>{self.copy(picture, 'text')}</small>" if picture.get("text") else ""

    # Pictures

    def file(self, given):
        if self.workspace is None:
            raise SpecError("a packed page only has what was packed")
        if "://" in given:
            return self.workspace.fetch(given)
        path = os.path.join(self.base, os.path.expanduser(given))
        if not os.path.exists(path):
            raise SpecError(f"nothing at {path}")
        return path

    def resolve(self, picture, allow_video=True):
        """Everything about one picture: its files by theme and mode, its shape and its device."""
        source = picture.get("screen") or picture.get("url") or picture.get("img") or picture.get("video")
        if not source:
            raise SpecError(f"a picture needs img, video, url or screen: {json.dumps(picture)}")
        done = dict(picture)
        packed = picture.get("packed", {})
        by_theme = packed["files"] if packed else self._screen_files(done) if picture.get("screen") else {ANY_THEME: self._own_files(done, source, allow_video)}
        done["by_theme"] = by_theme
        done["fallback"] = self.theme if self.theme in by_theme else next(iter(by_theme))
        done["files"] = by_theme[done["fallback"]]
        width, height = done["size"] = packed.get("size") or done.get("size") or picture_size(next(iter(done["files"].values())))
        done["ratio"] = width / height
        if packed.get("recording"):
            done["recording"] = packed["recording"]
        done["device"] = done.get("device") or NO_FRAME
        self._check_device(done, source)
        if not done.get("alt"):
            self.problems.append(f"{source} needs alt text")
        if done.get("save"):
            self._check_can_save(done, source)
            self.to_save.append(done)
        return done

    def _screen_files(self, picture):
        screen = self.brand.screen(picture["screen"])
        for key in ("name", "alt", "device"):
            picture.setdefault(key, screen.get(key))
        if screen.get("size"):
            picture["size"] = screen["size"]
        theme = picture.get("theme")
        if theme and theme not in screen["themes"]:
            raise SpecError(f"{picture['screen']} has no picture in {theme}")
        return {theme: screen["themes"][theme]} if theme else screen["themes"]

    def _own_files(self, picture, source, allow_video):
        path = self.file(source)
        recording = path if is_video(path) else picture.get("video") and self.file(picture["video"])
        if recording:
            if not allow_video:
                raise SpecError(f"{source} is a recording, and this spot takes a picture")
            picture["recording"], still = self.workspace.clip(recording, picture)
            path = still if path == recording else path
        files = {picture.get("mode", "light"): path}
        if picture.get("dark"):
            files["dark"] = self.file(picture["dark"])
        return files

    def _check_device(self, picture, source):
        if picture["device"] not in DEVICES:
            raise SpecError(f"{picture['device']} is not a device, pick from {', '.join(DEVICES)}")
        device = DEVICES[picture["device"]]
        least, most = device.get("ratio", (0, float("inf")))
        upright = least <= picture["ratio"] <= most
        picture["turned"] = not upright and bool(device.get("turns")) and least <= 1 / picture["ratio"] <= most
        if not upright and not picture["turned"]:
            width, height = picture["size"]
            self.problems.append(f"{source} is {width} by {height}, and {device['label']} screens are another shape")

    def _check_can_save(self, picture, source):
        own_picture = not picture.get("screen") and not picture.get("recording")
        if not (own_picture and picture.get("name") and self.app_of(picture) and self.brand.library):
            raise SpecError(f"to save {source} it needs its own picture, a name, an app, and a brand with a library")

    def app_of(self, picture):
        return picture.get("app") or self.spec.get("app")

    def img(self, picture, classes="", every_theme=False):
        """An img that page.js fills from PICTURES. It keeps the themes this page can wear.
        Another product on the page can change an icon's theme, so an icon keeps them all."""
        by_theme = {theme: files for theme, files in picture["by_theme"].items()
                    if every_theme or self.offers_themes or theme in self.themes or theme == picture["fallback"]}
        key = hashlib.sha256(json.dumps(by_theme, sort_keys=True).encode()).hexdigest()[:10]
        if key not in self.pictures:
            self.pictures[key] = {theme: {mode: address(self.small(file)) for mode, file in files.items()}
                                  for theme, files in by_theme.items()}
        picture["key"] = key
        fixed = f' data-only-theme="{escape(picture["theme"])}"' if picture.get("theme") in by_theme else ""
        class_name = f' class="{classes}"' if classes else ""
        return (f'<img{class_name} data-picture="{key}" data-fallback="{escape(picture["fallback"])}"{fixed}'
                f' alt="{escape(picture.get("alt") or "")}" draggable="false">')

    def small(self, path):
        return path if is_packed(path) else self.workspace.shrink(path)

    def add_media(self, path):
        key = content_key(path)
        self.media[key] = address(path)
        return key

    def framed(self, picture, inside):
        shape = DEVICES[picture["device"]]["shape"]
        turned = " data-turned" if picture["turned"] else ""
        no_island = " data-no-island" if picture["ratio"] > TALLEST_WITH_ISLAND else ""
        return (f'<div class="device" data-device="{picture["device"]}" data-shape="{shape}"{turned}{no_island}'
                f' style="--ar:{picture["ratio"]:.4f}">{inside}</div>')

    def figure(self, given):
        """A framed picture that opens full size. A recording plays there, or loops in place."""
        picture = self.resolve(given)
        name, alt = escape(picture.get("name") or ""), escape(picture.get("alt") or "")
        if not picture.get("recording"):
            return self.framed(picture, f'<button type="button" class="zoom" data-name="{name}" aria-label="Enlarge: {name}">{self.img(picture)}</button>')
        key, loops = self.add_media(picture["recording"]), picture.get("loop")
        inside = f'<video data-media="{key}" muted loop playsinline aria-label="{alt}"></video>' if loops else self.img(picture)
        opener = (f'<button type="button" class="zoom{" looping" if loops else ""}" data-video="{key}" data-name="{name}" data-alt="{alt}"'
                  f' aria-label="Play: {name}">{inside}</button>')
        return self.framed(picture, opener) + (button("", "pause") if loops else "")

    # Blocks

    def carousel(self, block):
        has_notes = any(picture.get("text") for picture in block["shots"])
        items = "".join(
            f'<li{" class=wide" if picture.get("wide") else ""}><div class="desk">{self.figure(picture)}</div>{self.copy(self.named(picture), "name")}{self.note(picture)}</li>'
            for picture in block["shots"])
        label = escape(block.get("title") or self.spec["title"])
        return (f'<div class="carousel{" has-notes" if has_notes else ""}"><div class="window"><ul class="row" aria-label="{label}" tabindex="0">{items}</ul></div>{CAPTION}'
                f'<div class="controls">{button("Previous")}{button("Next")}{button("", "pill quiet")}</div></div>')

    def named(self, picture):
        """A picture with the name its screen gives it, unless it has its own."""
        return picture if picture.get("name") or not picture.get("screen") else {**picture, "name": self.brand.screen(picture["screen"])["name"]}

    def feature(self, block):
        if not 1 <= len(block["figs"]) <= MAX_FIGURES:
            raise SpecError(f"one to {MAX_FIGURES} pictures beside a sentence: {block.get('title', '')}")
        figures = "".join(f'<figure><div class="desk">{self.figure(picture)}</div><figcaption>{self.copy(self.named(picture), "name")}</figcaption></figure>'
                          for picture in block["figs"])
        return f'<div class="feature" data-figures="{len(block["figs"])}"><div>{self.heading(block)}</div>{figures}</div>'

    def device_picker(self, block):
        return self.picker(block, [(self.named(device), "", "") for device in block["devices"]], 0)

    def theme_picker(self, block):
        screen = self.brand.screen(block["themes"])
        names = [name for name in self.brand.themes if name in screen["themes"]]
        choices = []
        for name in names:
            theme = self.brand.themes[name]
            picture = {"screen": block["themes"], "theme": name, "name": theme["label"], "alt": f"{screen['alt']}, in {theme['label']}"}
            dots = "".join(f'<i style="background:{escape(color)}"></i>' for color in swatch(theme))
            choices.append((picture, f' data-sets-theme="{escape(name)}"', f'<span class="swatch">{dots}</span>'))
        return self.picker(block, choices, names.index(self.theme) if self.theme in names else 0, "theme-names")

    def picker(self, block, choices, first, tabs_class=""):
        prefix = "picker-" + hashlib.sha256(json.dumps([self.id, block], sort_keys=True).encode()).hexdigest()[:8]
        panes, tabs = [], []
        for at, (picture, attributes, before_name) in enumerate(choices):
            picked, pane, tab = at == first, f"{prefix}-pane-{at}", f"{prefix}-tab-{at}"
            panes.append(f'<div class="pane{" picked" if picked else ""}" role="tabpanel" id="{pane}" aria-labelledby="{tab}"{"" if picked else " inert"}>'
                         f'{self.figure(picture)}</div>')
            tabs.append(f'<button type="button" role="tab" id="{tab}" aria-controls="{pane}" aria-selected="{str(picked).lower()}" tabindex="{0 if picked else -1}"{attributes}>'
                        f'{before_name}<span>{self.copy(picture, "name")}{self.note(picture)}</span></button>')
        return (f'<div class="picker player"><div class="desk">{"".join(panes)}</div>'
                f'<div class="tabs {tabs_class}" role="tablist" aria-label="{escape(block.get("title") or "Devices")}">{"".join(tabs)}</div></div>')

    def walkthrough(self, block):
        title, steps, speed = block.get("title", ""), block["steps"], block.get("speed", 1)
        if speed not in SPEEDS:
            raise SpecError(f"speed is one of {', '.join(map(str, SPEEDS))}: {title}")
        if len(steps) < 2:
            raise SpecError(f"a walkthrough needs two steps or more: {title}")
        recorded = block.get("video") or block.get("url") or block.get("packed")
        screen, layer, watch, moments = self._recording_steps(block) if recorded else self._screen_steps(block)
        classes = ["walkthrough", "player"]
        classes += ["touch"] if DEVICES[screen["device"]].get("touch") else []
        classes += ["has-notes"] if any(step.get("text") for step in steps) else []
        classes += ["recorded"] if recorded else []
        inside = f'<div class="screen"><div class="layer">{layer}<button type="button" class="spot" hidden></button><span class="pointer"></span></div></div>'
        controls = watch + button("Previous") + button("Next") + button("Play", "pill quiet") + button("", "pill quiet speed")
        return (f'<div class="{" ".join(classes)}" data-speed="{speed}"><div class="desk">{self.framed(screen, inside)}</div>{CAPTION}'
                f'<div class="controls">{controls}</div><script type="application/json">{script_json(moments)}</script></div>')

    def _screen_steps(self, block):
        screens, moments = [], []
        for step in block["steps"]:
            if any(key in step for key in PICTURE_KEYS):
                given = {key: step[key] for key in STEP_PICTURE_KEYS if key in step}
                if "screen" not in given:
                    given.setdefault("device", block.get("device", NO_FRAME))
                if given.get("save"):
                    given["name"] = step.get("name")
                screens.append(self.resolve(given, allow_video=False))
            if not screens:
                raise SpecError(f"the first step needs a picture: {step.get('name', '')}")
            screen = screens[-1]
            if screen["device"] != screens[0]["device"] or not same_shape(screen, screens[0]):
                raise SpecError(f"every screen in a walkthrough is the same device and shape: {step.get('name', '')}")
            moments.append({**self._moment(step, screen["size"]), "shot": len(screens) - 1})
        return screens[0], "".join(self.img(screen) for screen in screens), "", moments

    def _recording_steps(self, block):
        given = {key: block[key] for key in RECORDING_KEYS if key in block}
        screen = self.resolve(given)
        if not screen.get("recording"):
            raise SpecError(f"a walkthrough's own video or url is a recording. Give pictures to its steps: {block.get('title', '')}")
        packed = block.get("packed")
        seconds, size = (packed["seconds"], packed["clip"]) if packed else (video_seconds(screen["recording"]), video_size(self.file(block.get("url") or block["video"])))
        moments = []
        for step in block["steps"]:
            if not 0 <= step.get("at", -1) <= seconds:
                raise SpecError(f"at is a time from 0 to {seconds:.1f}: {step.get('name', '')}")
            moments.append({**self._moment(step, size), "at": step["at"]})
        key, alt = self.add_media(screen["recording"]), escape(screen.get("alt") or "")
        poster = address(next(iter(screen["files"].values())))
        layer = f'<video data-media="{key}" muted playsinline preload="auto" poster="{escape(poster)}" aria-label="{alt}"></video><i class="progress"></i>'
        name = escape(block.get("title") or "The recording")
        watch = f'<button type="button" class="pill watch" data-video="{key}" data-name="{name}" data-alt="{alt}">Watch video</button>'
        return screen, layer, watch, moments

    def _moment(self, step, size):
        moment = {"name": self.checked(step, "name"), "text": self.checked(step, "text"), "tap": step.get("tap", True), "zoom": step.get("zoom", False)}
        if step.get("box"):
            x, y, width, height = step["box"]
            full_width, full_height = size
            if min(x, y) < 0 or min(width, height) <= 0 or x + width > full_width or y + height > full_height:
                self.problems.append(f"the box for {step.get('name', '')} runs off a {full_width} by {full_height} picture")
            moment["box"] = [round(share, 5) for share in (x / full_width, y / full_height, width / full_width, height / full_height)]
        return moment

    def comparison(self, block):
        before, after = (self.resolve({"device": block.get("device"), **block[side]}, allow_video=False) for side in ("before", "after"))
        if not same_shape(before, after):
            raise SpecError(f"before and after are the same shape: {block.get('title', '')}")
        first = self.copy({"name": block["before"].get("name") or "Before"}, "name")
        second = self.copy({"name": block["after"].get("name") or "After"}, "name")
        inside = (f'<div class="pair">{self.img(before)}{self.img(after)}<i></i>'
                  f'<input type="range" min="0" max="100" value="50" aria-label="How much of {first} shows"></div>')
        return (f'<div class="comparison"><div class="desk">{self.framed(after, inside)}</div>'
                f'<div class="sides"><span>{first}</span><span>{second}</span></div></div>')

    def numbers(self, block):
        if len(block["numbers"]) > MAX_NUMBERS:
            raise SpecError(f"{MAX_NUMBERS} numbers at most")
        return '<div class="numbers">' + "".join(
            f'<div><strong>{escape(str(number["big"]))}</strong>{self.copy(number, "text")}</div>' for number in block["numbers"]) + "</div>"

    def changes(self, block):
        if len(block["lines"]) > MAX_LINES:
            raise SpecError(f"{MAX_LINES} lines at most")
        return f'<ul class="changes">{"".join(map(self.change, block["lines"]))}</ul>'

    def change(self, line):
        icon = self.line_icon(line)
        tag = self.copy({"name": line["tag"]}, "name")
        has_icon = ' class="has-icon"' if icon else ""
        return f'<li{has_icon}>{icon}<b>{tag}</b><span>{self.copy(line, "text")}{self.where(line)}</span></li>'

    def line_icon(self, line):
        """An app's own icon, or a drawn one that takes the theme's colors."""
        name = line.get("icon")
        if not name:
            return ""
        if name in self.brand.icons:
            return self.app_icon(name, "tile")
        return self.drawn_icon(name, "tile")

    @staticmethod
    def drawn_icon(name, classes):
        if name not in LINE_ICONS:
            raise SpecError(f"{name} is not an icon, pick an app or one of {', '.join(sorted(LINE_ICONS))}")
        return f'<svg class="drawn {classes}" viewBox="-9 -9 42 42" aria-hidden="true"><path d="{LINE_ICONS[name]}"/></svg>'

    def where(self, line):
        """The apps and platforms one change applies to, when it isn't all of them."""
        icons = "".join(self.app_icon(app, "line-icon") for app in line.get("apps", []))
        names = ", ".join(PLATFORMS[platform]["label"] for platform in platform_list(line.get("platforms")))
        return f'<small>{icons}{escape(names)}</small>' if icons or names else ""

    def bars(self, block):
        values = [bar["value"] for bar in block["bars"]]
        if len(values) > MAX_BARS or min(values) < 0 or not max(values):
            raise SpecError(f"up to {MAX_BARS} bars, none below zero: {block.get('title', '')}")
        rows = "".join(
            f'<li{" class=win" if bar.get("win") else ""}><span>{self.copy(bar, "name")}</span>'
            f'<i style="--share:{bar["value"] / max(values):.4f}"></i><b>{escape(str(bar.get("show", bar["value"])))}</b></li>'
            for bar in block["bars"])
        return f'<ul class="bars">{rows}</ul>'

    def session(self, block):
        rows = "".join(self._session_row(row) for row in block["session"])
        label = escape(block.get("title") or "Terminal session")
        return (f'<div class="session"><div class="terminal" role="group" tabindex="0" aria-label="{label}">{rows}</div>'
                f'{button("Replay", "pill quiet")}</div>')

    @staticmethod
    def _session_row(row):
        for kind in ("you", "run"):
            if kind in row:
                return f'<div class="{kind}">{escape(row[kind])}</div>'
        for kind in ("out", "says"):
            if kind in row:
                linked = LINK.sub(lambda link: f'<a href="{link[0]}">{link[0]}</a>', escape(row[kind]))
                return f'<div class="{kind}">{linked}</div>'
        raise SpecError(f"a session row is you, run, out or says: {json.dumps(row)}")

    def sounds(self, block):
        rows = ""
        for sound in block["sounds"]:
            audio = sound["audio"]
            key = self.add_media(audio if is_packed(audio) else self.workspace.audio(self.file(audio), sound))
            name = self.copy(sound, "name")
            rows += f'<li><span>{name}</span><audio controls preload="metadata" data-media="{key}" aria-label="{name}"></audio></li>'
        return f'<ul class="sounds">{rows}</ul>'

    BLOCKS = {
        "shots": carousel, "steps": walkthrough, "figs": feature, "before": comparison, "devices": device_picker, "themes": theme_picker,
        "session": session, "bars": bars, "sounds": sounds, "lines": changes, "numbers": numbers,
    }
    OPENERS = ("shots", "steps")

    # The whole tour

    def render(self):
        blocks = self.spec["blocks"]
        kinds = [self._kind(block) for block in blocks]
        for block, kind in zip(blocks, kinds):
            if kind == "themes":
                offered = self.brand.screen(block["themes"])["themes"]
                self.themes += [name for name in self.brand.themes if name in offered and name not in self.themes]
        rendered = [self._render_block(block, kind, at) for at, (block, kind) in enumerate(zip(blocks, kinds))]
        icon, icon_keys = self._icon()
        opener = opener_id = ""
        if kinds and self._opens(blocks[0], kinds[0], 0):
            opener, rendered = rendered[0], rendered[1:]
            opener_id = f' id="{self._block_id(0)}"'
        about = f'{icon}{self._version()}<h1>{self.copy(self.spec, "title")}</h1><p>{self.copy(self.spec, "lead")}</p>{self._platforms()}'
        buttons = self._changes_button(blocks, kinds) + self._text_button()
        header = f'<header{opener_id}><div class="top"><div>{about}</div><div class="top-buttons">{buttons}</div></div>{opener}</header>'
        brand = self._brand_line()
        if self.problems:
            raise SpecError("\n".join(dict.fromkeys(self.problems)))
        app = self.spec.get("app") or ""
        if len(self.notes["apps"]) > 1 and not self.spec.get("product"):
            raise SpecError(f"a tour about several apps needs a product, the name on its tab: {self.spec['title']}")
        return {
            "id": self.id,
            "app": app,
            "product": self.spec.get("product") or app_name(app) or self.spec["title"],
            "title": self.spec["title"],
            "lead": self.spec["lead"],
            "version": self.notes["version"],
            "brand": brand,
            "html": f'<div class="tour" id="tour-{self.id}">{header}{"".join(rendered)}</div>',
            "tabIcon": self._tab_icon(),
            "iconKeys": icon_keys,
            "pictures": self.pictures,
            "media": self.media,
            "theme": self.theme,
            "css": self.brand.css(self.themes),
            "themes": self.brand.theme_choices() if self.offers_themes else [],
            "otherThemes": self._other_themes(),
            "notes": self.notes,
            "texts": text_choices(self.notes) if self.offers_text else [],
            "search": search_entries(self.spec, self._name_and_alt),
            "claude": for_claude(self.spec, self.notes, self._name_and_alt) if self.offers_text else "",
        }

    def _other_themes(self):
        """The stylesheet of each theme the menu offers that this tour doesn't start with."""
        if not self.offers_themes:
            return {}
        return {name: self.brand.theme_css(name) for name in self.brand.themes if name not in self.themes}

    def _kind(self, block):
        kind = next((key for key in block if key in self.BLOCKS), None)
        if not kind:
            raise SpecError(f"a block needs one of {', '.join(self.BLOCKS)}: {json.dumps(block)[:90]}")
        return kind

    def _render_block(self, block, kind, at):
        try:
            body = self.BLOCKS[kind](self, block)
        except SpecError as error:
            self.problems.append(str(error))
            return ""
        except KeyError as error:
            self.problems.append(f"{kind} is missing {error}: {json.dumps(block)[:90]}")
            return ""
        heading = "" if kind == "figs" else self.heading(block)
        if self._opens(block, kind, at):
            return body
        return f'<section id="{self._block_id(at)}"{" data-changes" if kind == "lines" else ""}>{heading}{body}</section>'

    def _opens(self, block, kind, at):
        """Pictures with no title of their own go at the top, under the tour's title."""
        return at == 0 and kind in self.OPENERS and not block.get("title")

    def _block_id(self, at):
        return f"tour-{self.id}-{at}"

    @staticmethod
    def _changes_button(blocks, kinds):
        """The small changes sit under the pictures. This says they exist and jumps to them."""
        if "lines" not in kinds or kinds[0] == "lines":
            return ""
        count = sum(len(block["lines"]) for block, kind in zip(blocks, kinds) if kind == "lines")
        return button(f"{count} more change{'' if count == 1 else 's'}", "pill jump")

    def _name_and_alt(self, picture):
        screen = self.brand.screen(picture["screen"]) if picture.get("screen") else {}
        return tuple(picture.get(key) or screen.get(key) or "" for key in ("name", "alt"))

    def _version(self):
        number, name = self.notes["version"], self.notes["versionName"]
        if not number and not name:
            return ""
        return f'<p class="version">{f"<b>{escape(number)}</b>" if number else ""}{f"<span>{escape(name)}</span>" if name else ""}</p>'

    def _platforms(self):
        """Where the tour applies. A platform shows its own version when it isn't the tour's."""
        items = ""
        for platform, version in self.notes["platforms"].items():
            icon = PLATFORM_ICONS[PLATFORMS[platform]["icon"]]
            own_version = f"<b>{escape(version)}</b>" if version and version != self.notes["version"] else ""
            items += f'<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="{icon}"/></svg>{escape(PLATFORMS[platform]["label"])}{own_version}</li>'
        return f'<ul class="platforms" aria-label="Platforms">{items}</ul>' if items else ""

    def _text_button(self):
        return f'<button type="button" class="pill quiet text-button" data-tour="{self.id}">Text</button>' if self.offers_text else ""

    def app_icon(self, app, classes):
        return self._app_picture(app, classes)[0]

    def _app_picture(self, app, classes):
        by_theme = self.brand.by_theme(self.brand.icon(app), self.workspace)
        picture = {"by_theme": by_theme, "fallback": next(iter(by_theme)), "alt": app_name(app)}
        return self.img(picture, classes, every_theme=True), picture["key"]

    def _tab_icon(self):
        """The icon on the product's tab. No one icon fits a tour about several apps."""
        if self.spec.get("icon"):
            return self.drawn_icon(self.spec["icon"], "small-icon")
        apps = self.notes["apps"]
        return self.app_icon(apps[0], "small-icon") if len(apps) == 1 and self.brand.icons else ""

    def _icon(self):
        """The icon of each app the tour is about, and their keys in the tour's pictures."""
        if self.spec.get("icon") and not self.notes["apps"]:
            return f'<div class="icons">{self.drawn_icon(self.spec["icon"], "icon")}</div>', []
        if not self.notes["apps"] or not self.brand.icons:
            return "", []
        pictures = [self._app_picture(app, "icon") for app in self.notes["apps"]]
        return f'<div class="icons">{"".join(html for html, _ in pictures)}</div>', [key for _, key in pictures]

    def _brand_line(self):
        if not self.brand.name or not self.spec.get("showBrand", True):
            return None
        logo = self.brand.by_theme(self.brand.logo, self.workspace) if self.brand.logo else {}
        return {"name": self.brand.name, "font": self.brand.font_css(), "logo": {theme: {mode: address(file) for mode, file in files.items()} for theme, files in logo.items()}}

    def save_pictures(self):
        for picture in self.to_save:
            theme = picture.get("theme") or self.theme
            print(f"saved {self.brand.save_screen(picture, self.app_of(picture), theme, self.workspace)}")


def make_tours(spec_path):
    """The spec, and every tour in it. Each tour can bring its own brand."""
    spec, base = read_json(spec_path), os.path.dirname(os.path.abspath(spec_path))
    shared = {key: spec[key] for key in ("brand", "theme", "showBrand", "themeMenu") if key in spec}
    tours, problems = [], []
    for given in spec.get("tours") or [spec]:
        with tempfile.TemporaryDirectory() as folder:
            try:
                settings = {**shared, **given}
                tour = Tour(settings, base, Brand.load(settings.get("brand"), base), Workspace(folder))
                tours.append(tour.render())
                tour.save_pictures()
            except SpecError as error:
                problems.append(str(error))
    if problems:
        raise SpecError("\n".join(problems))
    return spec, tours


def product_key(tour):
    """The id of a tour's product tab."""
    return tour["app"] or tour["id"]


def merged(tours, key):
    return {name: value for tour in tours for name, value in tour[key].items()}


def page_html(tours, title, lang="en", theme_files=None):
    """One document for any number of tours. Tours for the same product share a tab.
    theme_files are stylesheets for the themes no tour starts in. Without them, those go inside."""
    products = {}
    for tour in tours:
        products.setdefault(product_key(tour), []).append(tour)
    tabs, articles = [], []
    several = len(products) > 1
    for at, (key, group) in enumerate(products.items()):
        first = at == 0
        icon = group[0]["tabIcon"]
        tabs.append(f'<button type="button" role="tab" id="tab-{key}" aria-controls="{key}" aria-selected="{str(first).lower()}" tabindex="{0 if first else -1}">'
                    f'{icon}<span>{escape(group[0]["product"])}</span></button>')
        panel = f' role="tabpanel" aria-labelledby="tab-{key}"{"" if first else " hidden"}' if several else ""
        articles.append(f'<article class="product" id="{key}" data-theme-name="{escape(group[0]["theme"])}"{panel}>{"".join(tour["html"] for tour in group)}</article>')
    pictures, brand_line = merged(tours, "pictures"), ""
    brand = tours[0]["brand"]
    if brand:
        logo = ""
        if brand["logo"]:
            pictures["logo"] = brand["logo"]
            logo = f'<img data-picture="logo" data-fallback="{escape(next(iter(brand["logo"])))}" alt="">'
        brand_line = f'<div class="brand">{logo}<span>{escape(brand["name"])}</span></div>'
    themes = {theme["id"]: theme for tour in tours for theme in tour["themes"]}
    other_themes = [] if theme_files is not None else merged(tours, "otherThemes").values()
    own_css = dict.fromkeys(rule for tour in tours for rule in tour["css"])
    parts = {
        "LANG": escape(lang),
        "THEME": escape(tours[0]["theme"]),
        "TITLE": escape(title),
        "BRAND": brand_line,
        "CSS": "\n".join([asset("page.css"), asset("devices.css"), asset("theme-menu.css"), *other_themes, *own_css]),
        "PRODUCTS": f'<div class="products"><div class="product-tabs" role="tablist" aria-label="Products">{"".join(tabs)}</div>'
                    '<button type="button" class="more-products" aria-expanded="false" aria-label="More products" hidden>More</button></div>' if several else "",
        "TOURS": "".join(articles),
        "PICTURES": script_json(pictures),
        "MEDIA": script_json(merged(tours, "media")),
        "TEXTS": script_json({tour["id"]: {"choices": tour["texts"], "claude": tour["claude"]} for tour in tours}),
        "THEMES": script_json(list(themes.values())),
        "THEME_FILES": script_json(theme_files or []),
        "SCRIPT": asset("copy-text.js") + asset("theme-menu.js") + asset("page.js"),
    }
    return fill(asset("page.html"), parts)


def fill(template, parts):
    """Every {{NAME}} in one pass, so text that lands in the page is never filled again."""
    return re.sub(r"\{\{(\w+)\}\}", lambda match: parts[match[1]], template)


def write_page(path, page, most=MAX_PAGE_BYTES):
    if len(page) > most:
        raise SpecError(f"{len(page) // MEGABYTE} MB, and a page holds {most // MEGABYTE}. Cut a recording shorter or use fewer themes")
    write_text(path, page)


def build(spec_path, out):
    spec, tours = make_tours(spec_path)
    page = page_html(tours, spec.get("title") or tours[0]["title"], spec.get("lang", "en"))
    write_page(out, page)
    print(f"{out}, {len(page) // 1024} kB")


def write_text_version(spec_path, folder):
    spec = read_json(spec_path)
    print("\n".join(write_outlets([notes_for(given) for given in spec.get("tours") or [spec]], folder)))


def write_pack(spec_path, folder):
    import pack  # it builds on this file
    with tempfile.TemporaryDirectory() as temporary:
        packed = pack.pack(spec_path, folder, Workspace(temporary))
    print(f"{folder}, {len(packed['tours'])} tours, {len(pack.media_in(packed))} files")


def render_pack(path, out, media_base, title):
    import pack
    write_text(out, json.dumps(pack.render(read_json(path), title, media_base), ensure_ascii=False))


def list_devices():
    for name, device in DEVICES.items():
        print(f"{name:16}{device['label']}")


def list_screens(word=""):
    path = find_brand_file(os.getcwd())
    if not path:
        raise SpecError(f"no {BRAND_FILE} here or above")
    for name, screen in Brand.load(path, "").screens.items():
        if word.lower() in f"{name} {screen['name']} {screen['alt']}".lower():
            themes = list(screen["themes"])
            print(f"{name}  [{', '.join(themes) if len(themes) < 4 else f'{len(themes)} themes'}]  {screen['alt']}")


def main(args):
    if args == ["--devices"]:
        list_devices()
    elif args[:1] == ["--screens"] and len(args) < 3:
        list_screens(*args[1:])
    elif args[:1] == ["--text"] and len(args) == 3:
        write_text_version(*args[1:])
    elif args[:1] == ["--pack"] and len(args) == 3:
        write_pack(*args[1:])
    elif args[:1] == ["--render"] and len(args) == 7 and args[3] == "--media" and args[5] == "--title":
        render_pack(args[1], args[2], args[4], args[6])
    elif len(args) == 2:
        build(*args)
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    speak_utf8()
    try:
        main(sys.argv[1:])
    except SpecError as error:
        raise SystemExit(str(error))
