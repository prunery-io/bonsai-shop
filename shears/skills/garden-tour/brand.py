"""A brand: its colors, font, art, logo, icons and screens, read from garden-tour.brand.json."""
import json
import os
import re
import shutil
import subprocess

from files import SpecError, locked, read_json, read_text, slug, write_json, write_text
from media import address, is_packed

BRAND_FILE = "garden-tour.brand.json"
LIBRARY_LIST = "screens.json"
ANY_THEME = "any"
DEFAULT_COLORS = {
    "light": {"bg": "#f4f5f7", "ink": "#14171b", "mute": "#545d66", "primary": "#0f766e"},
    "dark": {"bg": "#0d0f12", "ink": "#e6e9ec", "mute": "#9ba4ac", "primary": "#4fd1c5"},
}
INK_SHARE = {"surface": 5, "raised": 11, "edge": 55}
SWATCH = ("primary", "link", "ink")


def full_colors(theme, mode):
    """A theme's colors, with the ones it leaves out mixed from the ones it gives."""
    colors = {**DEFAULT_COLORS[mode], **theme["colors"][mode]}
    for name, share in INK_SHARE.items():
        colors.setdefault(name, f"color-mix(in srgb,{colors['ink']} {share}%,{colors['bg']})")
    colors.setdefault("link", colors["primary"])
    return colors


def swatch(theme):
    mode = next(iter(theme["colors"]))
    colors = full_colors(theme, mode)
    return theme.get("swatch") or [colors[name] for name in SWATCH]


def find_brand_file(start):
    """The nearest brand file in this folder or above it."""
    while True:
        path = os.path.join(start, BRAND_FILE)
        if os.path.exists(path):
            return path
        parent = os.path.dirname(start)
        if parent == start:
            return None
        start = parent


def named_brand_file(name, base):
    path = os.path.normpath(os.path.join(base, os.path.expanduser(name)))
    if os.path.isdir(path):
        path = os.path.join(path, BRAND_FILE)
    if not os.path.exists(path):
        raise SpecError(f"no brand at {path}")
    return path


class Brand:
    def __init__(self, settings=None, home=""):
        settings = settings or {}
        self.home = home
        self.name = settings.get("name")
        self.radius = settings.get("radius")
        self.themes = {theme["id"]: self._theme(theme) for theme in settings.get("themes") or [self._only_theme(settings)]}
        self.font = self._full_paths(settings.get("font", {}), only="files")
        self.logo = self._full_paths(settings["logo"]) if settings.get("logo") else None
        self.icons = self._full_paths(settings.get("icons", {}))
        self.library = self._full_paths(settings["library"]) if settings.get("library") else None
        self.screens = {**self._library_screens(), **self._screens(settings.get("screens", {}), home)}  # the brand's own list wins

    @classmethod
    def load(cls, name, base):
        """The brand a spec names, or the nearest one. False means none."""
        if name is False:
            return cls()
        path = named_brand_file(name, base) if name else find_brand_file(base) or find_brand_file(os.getcwd())
        if not path:
            return cls()
        home = os.path.dirname(os.path.abspath(path))
        settings = read_json(path)
        if settings.get("command"):
            settings.update(cls._ask_command(settings["command"], home, path))
        return cls(settings, home)

    @staticmethod
    def _ask_command(command, home, path):
        program = shutil.which(command[0]) or command[0]  # finds npm.cmd and the like on Windows
        done = subprocess.run([program, *command[1:]], cwd=home, capture_output=True, encoding="utf-8")
        if done.returncode:
            raise SpecError(f"the command in {path} failed\n{done.stderr.strip()[-600:]}")
        try:
            return json.loads(done.stdout)
        except json.JSONDecodeError as error:
            raise SpecError(f"the command in {path} didn't print JSON: {error}")

    @staticmethod
    def _only_theme(settings):
        return {"id": "default", "label": "Default", "colors": settings.get("colors") or DEFAULT_COLORS, "art": settings.get("art", {})}

    def _theme(self, theme):
        if not theme.get("colors"):
            raise SpecError(f"theme {theme['id']} has no colors")
        return {"label": theme["id"], **theme, "art": self._full_paths(theme.get("art", {}))}

    def _full_paths(self, value, only=None):
        if isinstance(value, dict):
            return {key: self._full_paths(inner) if only in (None, key) else inner for key, inner in value.items()}
        return value if is_packed(value) else os.path.join(self.home, os.path.expanduser(value))

    @staticmethod
    def _screens(listed, home):
        screens = {}
        for name, screen in listed.items():
            themes = {theme: {mode: file if is_packed(file) else os.path.join(home, file) for mode, file in modes.items()} for theme, modes in screen["themes"].items()}
            screens[name] = {"device": name.split("/")[0], **screen, "themes": themes}
        return screens

    def _library_screens(self):
        path = self.library and os.path.join(self.library, LIBRARY_LIST)
        return self._screens(read_json(path), self.library) if path and os.path.exists(path) else {}

    def screen(self, name):
        if name not in self.screens:
            raise SpecError(f"no screen called {name}, see build.py --screens")
        return self.screens[name]

    def icon(self, app):
        if app not in self.icons:
            raise SpecError(f"no icon for {app}, there is {', '.join(self.icons) or 'none'}")
        return self.icons[app]

    def by_theme(self, art, workspace):
        """A logo or icon as files by theme and mode. It is one SVG that names colors,
        like fill="var(--primary)", a light and dark pair, or a pair for each theme."""
        if isinstance(art, dict):
            return art if any(isinstance(modes, dict) for modes in art.values()) else {ANY_THEME: art}
        if not art.endswith(".svg"):
            return {ANY_THEME: {"light": art}}
        drawing = read_text(art)
        return {name: {mode: self._painted(art, drawing, theme, mode, workspace) for mode in theme["colors"]} for name, theme in self.themes.items()}

    @staticmethod
    def _painted(art, drawing, theme, mode, workspace):
        colors = full_colors(theme, mode)

        def color(match):
            if match[1] not in colors:
                raise SpecError(f"{art} asks for --{match[1]}, and theme {theme['id']} has {', '.join(colors)}")
            return colors[match[1]]

        path = workspace.new_file(".svg")
        write_text(path, re.sub(r"var\(\s*--([\w-]+)\s*\)", color, drawing))
        return path

    def css(self, theme_names):
        """Rules in separate pieces, so tours that share a brand don't repeat them."""
        return [*self._font_faces(), *(rule for name in theme_names for rule in self._theme_rules(self.themes[name]))]

    def font_css(self):
        family = self.font.get("family")
        return "\n".join([*self._font_faces(), f":root{{--gt-font:'{family}'}}"]) if family else ""

    def theme_css(self, theme_name):
        return "\n".join(self._theme_rules(self.themes[theme_name]))

    def theme_choices(self):
        """What the theme menu needs to know about each theme."""
        return [
            {"id": name, "label": theme["label"], "swatch": swatch(theme), "modes": list(theme["colors"]),
             "ground": {mode: full_colors(theme, mode)["bg"] for mode in theme["colors"]}}
            for name, theme in self.themes.items()
        ]

    def _font_faces(self):
        return [
            f"@font-face{{font-family:'{self.font['family']}';font-weight:{weight};font-display:swap;src:url({address(file)})}}"
            for weight, file in self.font.get("files", {}).items()
        ]

    def _theme_rules(self, theme):
        root, modes = f":root[data-theme-name={theme['id']}]", theme["colors"]
        shared = []
        if self.font.get("family"):
            shared.append(f"--gt-font:'{self.font['family']}',system-ui,sans-serif")
        if self.radius:
            shared.append(f"--gt-radius:{self.radius}")
        first = "light" if "light" in modes else "dark"
        rules = [f"{root}{{{';'.join([*shared, self._mode_rule(theme, first)])}}}"]
        if len(modes) > 1:
            dark = self._mode_rule(theme, "dark")
            rules.append(f"@media(prefers-color-scheme:dark){{{root}:not([data-theme=light]){{{dark}}}}}")
            rules.append(f"{root}[data-theme=dark]{{{dark}}}")
        return rules

    @staticmethod
    def _mode_rule(theme, mode):
        declarations = [f"--gt-{name}:{value}" for name, value in full_colors(theme, mode).items()]
        if theme["art"].get(mode):
            declarations.append(f"--gt-art:url({address(theme['art'][mode])})")
        return ";".join([*declarations, f"color-scheme:{mode}"])

    def save_screen(self, picture, app, theme, workspace):
        """Put a picture in the library, where the next page finds it by name."""
        name = f"{picture['device']}/{slug(app)}/{slug(picture['name'])}"
        with locked(self.library):
            path = os.path.join(self.library, LIBRARY_LIST)
            listed = read_json(path) if os.path.exists(path) else {}
            entry = listed.setdefault(name, {"themes": {}})
            entry.update(name=picture["name"], alt=picture["alt"])
            os.makedirs(os.path.join(self.library, name), exist_ok=True)
            for mode, file in picture["files"].items():
                smaller = workspace.shrink(file)
                saved = f"{name}/{theme}-{mode}{os.path.splitext(smaller)[1]}"
                shutil.copyfile(smaller, os.path.join(self.library, saved))
                entry["themes"].setdefault(theme, {})[mode] = saved
            write_json(path, listed)
        return name
