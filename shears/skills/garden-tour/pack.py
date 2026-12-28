"""Pack a tour so another machine can change its words and build the page again.

A packed tour is its spec with every picture, recording, sound, icon and font already found, shrunk
and measured. Each file is named by its own hash and mentioned as media:<hash>.<type>, so the words
can change without the files, and a page can load them from anywhere.
"""
import hashlib
import json
import os
import re

from brand import Brand
from build import Tour, page_html
from files import SpecError, read_json, write_json
from media import MEDIA, clean, data_uri, media_type, read_bytes, video_seconds, video_size
from notes import PICTURE_KEYS, PLATFORMS

FORMAT = 1
PACK_FILE = "pack.json"
MEDIA_FOLDER = "media"
NAMED = re.compile(re.escape(MEDIA) + r"([0-9a-f]{64}\.[a-z0-9]+)")
PACKED_FILE = re.escape(MEDIA) + r"[0-9a-f]{64}\.(png|jpe?g|webp|gif|mp4|webm|mp3|woff2)|data:image/svg\+xml;base64,[A-Za-z0-9+/=]+"
IDENTIFIER = r"[A-Za-z0-9][\w-]*"
COLOR = r"(?!.*url)[#\w\s.,%()+/*-]{1,300}"
PICTURE_LISTS = ("shots", "figs", "devices")
FOUND = {*PICTURE_KEYS, "video", "dark", "mode", "save", "start", "end", "sound"}  # used up once the files are found
SETTINGS = ("theme", "themeMenu", "showBrand")


class Store:
    """The folder a pack's files go in, each one once."""

    def __init__(self, folder):
        self.folder = os.path.join(folder, MEDIA_FOLDER)
        os.makedirs(self.folder, exist_ok=True)

    def add(self, path):
        """A drawing stays in the spec, since a browser would run one that's opened on its own."""
        if path.endswith(".svg"):
            return data_uri(path)
        data = clean(read_bytes(path))
        extension = os.path.splitext(path)[1].lower()
        if not media_type(path).startswith(("image/", "video/", "audio/", "font/")):
            raise SpecError(f"{path} is not a picture, recording, sound or font")
        name = f"{hashlib.sha256(data).hexdigest()}{extension}"
        kept = os.path.join(self.folder, name)
        if not os.path.exists(kept):
            with open(kept, "wb") as f:
                f.write(data)
        return MEDIA + name

    def add_all(self, files, prepare=lambda path: path):
        """The same shape as files, with each path packed."""
        if isinstance(files, dict):
            return {key: self.add_all(inner, prepare) for key, inner in files.items()}
        return self.add(prepare(files))


class PackingTour(Tour):
    """Finds everything a tour shows, and writes it down in place of drawing it."""

    def __init__(self, spec, base, brand, workspace, store):
        super().__init__(spec, base, brand, workspace)
        self.store, self.screens = store, {}

    def packed(self):
        spec = {key: value for key, value in self.spec.items() if key != "brand"}
        spec["blocks"] = [self.packed_block(block) for block in self.spec["blocks"]]
        if self.problems:
            raise SpecError("\n".join(dict.fromkeys(self.problems)))
        return {"spec": spec, "brand": self.packed_brand()}

    def packed_block(self, block):
        done = dict(block)
        for key in PICTURE_LISTS:
            if key in block:
                done[key] = [self.packed_picture(picture) for picture in block[key]]
        for side in ("before", "after"):
            if side in block:
                done[side] = self.packed_picture({"device": block.get("device"), **block[side]})
        if "sounds" in block:
            done["sounds"] = [{"name": sound["name"], "audio": self.store.add(self.workspace.audio(self.file(sound["audio"]), sound))} for sound in block["sounds"]]
        if "themes" in block:
            screen = self.brand.screen(block["themes"])
            self.screens[block["themes"]] = {**screen, "themes": self.store.add_all(screen["themes"], self.workspace.shrink), "size": self.size_of(block["themes"])}
        if "steps" in block:
            recorded = block.get("video") or block.get("url")
            if recorded:
                done = self.packed_picture(block)
                done["packed"]["clip"] = video_size(self.file(recorded))  # boxes are measured on the original
            done["steps"] = [self.packed_step(step, block) for step in block["steps"]]
        return done

    def size_of(self, screen):
        return self.resolve({"screen": screen})["size"]

    def packed_step(self, step, block):
        if not any(key in step for key in PICTURE_KEYS):
            return step
        given = step if "screen" in step or "device" in step else {**step, "device": block.get("device")}
        return self.packed_picture(given)

    def packed_picture(self, picture):
        found = self.resolve(self.named(picture))
        files = {"files": self.store.add_all(found["by_theme"], self.workspace.shrink), "size": found["size"]}
        if found.get("recording"):
            files.update(recording=self.store.add(found["recording"]), seconds=video_seconds(found["recording"]))
        kept = {key: value for key, value in picture.items() if key not in FOUND}
        said = {key: found[key] for key in ("name", "alt", "device") if found.get(key)}
        # A step takes its name from what it does, and never from the screen it's on.
        if "name" not in picture and "box" in picture:
            said.pop("name", None)
        return {**kept, **said, "img": PACK_FILE, "packed": files}

    def packed_brand(self):
        brand, add_all = self.brand, self.store.add_all
        apps = {*self.notes["apps"], *(line["icon"] for block in self.spec["blocks"] for line in block.get("lines", []) if line.get("icon") in brand.icons)}
        apps.update(app for block in self.spec["blocks"] for tagged in (block, *block.get("lines", [])) for app in tagged.get("apps", []))
        return {
            "name": brand.name,
            "radius": brand.radius,
            "font": {**brand.font, "files": add_all(brand.font.get("files", {}))} if brand.font else {},
            "logo": add_all(brand.by_theme(brand.logo, self.workspace)) if brand.logo else None,
            "themes": [{**theme, "art": add_all(theme["art"])} for theme in brand.themes.values()],
            "icons": {app: add_all(brand.by_theme(brand.icon(app), self.workspace), self.workspace.shrink) for app in sorted(apps) if brand.icons},
            "screens": self.screens,
        }


def pack(spec_path, folder, workspace):
    """Write a spec's tours and their files into a folder."""
    spec, base = read_json(spec_path), os.path.dirname(os.path.abspath(spec_path))
    shared = {key: spec[key] for key in ("brand", *SETTINGS) if key in spec}
    store, tours, brands = Store(folder), [], {}
    for given in spec.get("tours") or [spec]:
        settings = {**shared, **given}
        named = settings.get("brand")
        if named not in brands:
            brands[named] = Brand.load(named, base)
        tour = PackingTour(settings, base, brands[named], workspace, store)
        tours.append({"id": tour.id, **tour.packed()})
    packed = {"format": FORMAT, "lang": spec.get("lang", "en"), "tours": tours}
    write_json(os.path.join(folder, PACK_FILE), packed)
    return packed


def matching(pattern, value, what):
    """The value, when it's text of the right shape. A pack comes from another machine, and these end up in the page as they are."""
    if not isinstance(value, str) or not re.fullmatch(pattern, value):
        raise SpecError(f"this pack has a {what} that isn't one: {str(value)[:60]}")
    return value


def safe_name(value):
    return "" if value is None else matching(r"[^\x00]*", value, "name")


def safe_size(value):
    if not (isinstance(value, (list, tuple)) and len(value) == 2 and all(type(side) in (int, float) and side > 0 for side in value)):
        raise SpecError("this pack has a picture with no size")
    return value


def safe_files(files, depth):
    """Files by mode, or by theme and mode, and nothing that names a file on this machine."""
    if depth == 0:
        return matching(PACKED_FILE, files, "file")
    if not isinstance(files, dict) or not files:
        raise SpecError("this pack is missing files")
    return {matching(IDENTIFIER, key, "theme"): safe_files(inner, depth - 1) for key, inner in files.items()}


def safe_colors(colors):
    return {matching(IDENTIFIER, name, "color name"): matching(COLOR, value, "color") for name, value in colors.items()}


def safe_theme(theme):
    return {
        "id": matching(IDENTIFIER, theme["id"], "theme"),
        "label": safe_name(theme.get("label")),
        "colors": {matching("light|dark", mode, "mode"): safe_colors(colors) for mode, colors in theme["colors"].items()},
        "art": safe_files(theme["art"], 1) if theme.get("art") else {},
        **({"swatch": [matching(COLOR, color, "color") for color in theme["swatch"]]} if theme.get("swatch") else {}),
    }


def safe_brand(brand):
    font = brand.get("font") or {}
    return {
        "name": safe_name(brand.get("name")),
        "radius": matching(r"[\w.% ]+", str(brand["radius"]), "corner") if brand.get("radius") else None,
        "font": {"family": matching(r"[\w -]+", font["family"], "font"),
                 "files": {matching(r"\d+", weight, "weight"): safe_files(file, 0) for weight, file in font.get("files", {}).items()}} if font.get("family") else {},
        "logo": safe_files(brand["logo"], 2) if brand.get("logo") else None,
        "themes": [safe_theme(theme) for theme in brand["themes"]],
        "icons": {matching(IDENTIFIER, app, "app"): safe_files(files, 2) for app, files in brand.get("icons", {}).items()},
        "screens": {safe_name(name): {**{key: safe_name(screen.get(key)) for key in ("name", "alt", "device")}, "size": safe_size(screen["size"]), "themes": safe_files(screen["themes"], 2)}
                    for name, screen in brand.get("screens", {}).items()},
    }


def check_spec(value):
    """Every picture and sound in a spec is one that was packed."""
    if isinstance(value, list):
        for inner in value:
            check_spec(inner)
        return
    if not isinstance(value, dict):
        return
    packed = value.get("packed")
    if packed is not None:
        safe_files(packed["files"], 2)
        safe_size(packed["size"])
        if "recording" in packed:
            safe_files(packed["recording"], 0)
            if type(packed["seconds"]) not in (int, float):
                raise SpecError("this pack has a recording with no length")
        if "clip" in packed:
            safe_size(packed["clip"])
    elif any(key in value for key in (*PICTURE_KEYS, *FOUND)):
        raise SpecError("this pack has a picture that was never packed")
    if "audio" in value:
        safe_files(value["audio"], 0)
    if value.get("app"):
        matching(IDENTIFIER, value["app"], "app")
    for key, inner in value.items():
        if key != "packed":
            check_spec(inner)


def media_in(value):
    """The name of every packed file something mentions."""
    return sorted(set(NAMED.findall(value if isinstance(value, str) else json.dumps(value))))


def render(packed, title, media_base):
    """A packed page, built from the words it has now. Nothing is read from disk but the page's own code."""
    if packed.get("format") != FORMAT:
        raise SpecError(f"this reads pack format {FORMAT}, and that is {packed.get('format')}")
    tours, problems = [], []
    for given in packed["tours"]:
        try:
            check_spec(given["spec"])
            tour = Tour(given["spec"], "", Brand(safe_brand(given["brand"])), None).render()
            if tour["id"] != given["id"] or tour["id"] in {other["id"] for other in tours}:
                raise SpecError("its id is not its own")
            tours.append(tour)
        except (KeyError, TypeError, AttributeError, ValueError) as error:
            problems.append(f"{str(given.get('id'))[:60]}: this pack is broken ({type(error).__name__} {str(error)[:60]})")
        except SpecError as error:
            problems += [f"{given['id']}: {line}" for line in str(error).split("\n")]
    if problems:
        raise SpecError("\n".join(problems))
    page = page_html(tours, title, packed["lang"])
    return {
        "page": NAMED.sub(lambda name: f"{media_base}{name[1]}", page),
        "media": media_in(page),
        "tours": [{**{key: tour[key] for key in ("id", "app", "product", "title", "lead", "version", "search")},
                   "apps": tour["notes"]["apps"], "platforms": [{"id": platform, "label": PLATFORMS[platform]["label"]} for platform in tour["notes"]["platforms"]], "items": tour["notes"]["items"]} for tour in tours],
    }
