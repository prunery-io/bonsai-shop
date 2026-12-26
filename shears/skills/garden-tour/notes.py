"""The text version of a tour: what changed, where, in plain text or Markdown."""
import os

from files import SpecError, asset_json, write_text

PLATFORMS = asset_json("platforms.json")
OUTLETS = asset_json("outlets.json")
EVERYWHERE = "everywhere"
PICTURE_KEYS = ("screen", "img", "url")
SESSION_PROMPTS = {"you": "> ", "run": "$ "}
REQUIRED = ("title", "lead", "blocks")


def platform_list(given):
    """Platforms as {"id": version}, from a list of ids or a map that gives each its version."""
    platforms = given if isinstance(given, dict) else dict.fromkeys(given or [], "")
    for platform in platforms:
        if platform not in PLATFORMS:
            raise SpecError(f"{platform} is not a platform, pick from {', '.join(PLATFORMS)}")
    return {platform: str(version or "") for platform, version in platforms.items()}


def notes_for(spec):
    """Everything a tour says in words, with where each piece applies."""
    for key in REQUIRED:
        if not spec.get(key):
            raise SpecError(f"a tour needs {key}")
    apps = platforms_by_app(spec)
    platforms = platform_list(spec.get("platforms")) or {platform: "" for own in apps.values() for platform in own}
    return {
        "title": spec["title"],
        "lead": spec["lead"],
        "version": str(spec.get("version", "")),
        "versionName": spec.get("versionName", ""),
        "platforms": platforms,
        "apps": list(apps),
        "platformsByApp": {app: own or list(platforms) for app, own in apps.items()},
        "items": [item for block in spec["blocks"] for item in block_items(block)],
    }


def block_items(block):
    platforms, apps = list(platform_list(block.get("platforms"))), block.get("apps", [])
    if "lines" not in block:
        return [{"tag": "", "text": sentences(block["title"], block.get("text", "")), "platforms": platforms, "apps": apps}] if block.get("title") else []
    items = []
    for line in block["lines"]:
        for key in ("tag", "text"):
            if key not in line:
                raise SpecError(f"lines is missing '{key}': {line}")
        items.append({
            "tag": line["tag"],
            "text": line["text"],
            "platforms": list(platform_list(line.get("platforms"))) or platforms,
            "apps": line.get("apps") or apps,
        })
    return items


def platforms_by_app(spec):
    """Each app a tour is about, with the platforms that app has the change on. An app with
    none listed has it everywhere the tour applies."""
    apps = spec.get("apps") or ([spec["app"]] if spec.get("app") else [])
    if not isinstance(apps, dict):
        return {app: [] for app in apps}
    return {app: list(platform_list(platforms)) for app, platforms in apps.items()}


def sentences(title, text):
    end = "" if title.endswith((".", "!", "?")) else "."
    return f"{title}{end} {text}".strip()


def applies(tags, wanted):
    """Something with no tags applies everywhere."""
    return not tags or not wanted or bool(set(tags) & set(wanted))


def render(notes, platforms=(), app="", markdown=False, limit=None):
    """The notes as text, for some platforms or one app. Over the limit, whole items go
    from the end, and the count of what was left out comes back with the text."""
    items = [item for item in notes["items"] if applies(item["platforms"], platforms) and applies(item["apps"], [app] if app else [])]
    opening = f"{heading(notes, platforms, markdown)}\n\n{notes['lead']}\n"
    for kept in range(len(items), -1, -1):
        text = "\n".join([opening, *(bullet(item, markdown) for item in items[:kept])]) + "\n" if kept else opening
        if not limit or len(text) <= limit:
            break
    return text, len(items) - kept


def heading(notes, platforms, markdown):
    versions = {notes["platforms"].get(platform) for platform in platforms} - {None, ""}
    version = versions.pop() if len(versions) == 1 else notes["version"]
    name = " ".join(part for part in (version, notes["versionName"]) if part)
    title = f"{name}: {notes['title']}" if name else notes["title"]
    return f"## {title}" if markdown else title


def bullet(item, markdown):
    if not item["tag"]:
        return f"- {item['text']}" if markdown else f"• {item['text']}"
    return f"- **{item['tag']}** {item['text']}" if markdown else f"• {item['tag']}: {item['text']}"


def text_choices(notes):
    """The text the page offers to copy: everything, then each platform the tour names."""
    choices = {EVERYWHERE: ("Everywhere", ())}
    if len(notes["platforms"]) > 1:
        choices.update({platform: (PLATFORMS[platform]["label"], (platform,)) for platform in notes["platforms"]})
    return [
        {"id": key, "label": label, "plain": render(notes, platforms)[0], "markdown": render(notes, platforms, markdown=True)[0]}
        for key, (label, platforms) in choices.items()
    ]


def for_claude(spec, notes, picture_of):
    """The whole tour as Markdown for somebody's Claude, pictures described in words.
    picture_of gives a picture its name and alt text."""
    facts = {
        "Product": spec.get("product"),
        "Apps": apps_and_places(notes),
        "Version": f"{notes['version']} {notes['versionName']}".strip(),
        "Applies to": ", ".join(place(platform, version) for platform, version in notes["platforms"].items()),
    }
    parts = [f"# {notes['title']}", notes["lead"], "\n".join(f"- {name}: {value}" for name, value in facts.items() if value)]
    parts += [block_for_claude(block, picture_of) for block in spec["blocks"]]
    return "\n\n".join(part for part in parts if part) + "\n"


def apps_and_places(notes):
    """The apps by name. When there are several, each says where it has the change."""
    if len(notes["apps"]) < 2:
        return "".join(map(app_name, notes["apps"]))
    return ", ".join(f"{app_name(app)} ({', '.join(map(place, own))})" for app, own in notes["platformsByApp"].items())


def app_name(app):
    return app.replace("-", " ").capitalize()


def place(platform, version=""):
    return f"{PLATFORMS[platform]['label']} {version}".strip()


def block_for_claude(block, picture_of):
    heading = f"## {block['title']}" if block.get("title") else ""
    rows = [picture_row(picture, picture_of) for key in ("shots", "figs", "devices") for picture in block.get(key, [])]
    if block.get("url") or block.get("video"):
        rows.append(f"- Recording: {block.get('alt', '')}")
    rows += [f"{number}. {step_for_claude(step, picture_of)}" for number, step in enumerate(block.get("steps", []), 1)]
    rows += [f"- {side.capitalize()}: {picture_of(block[side])[1]}" for side in ("before", "after") if side in block]
    rows += [f"- {line['tag']}: {line['text']}{scope(line)}" for line in block.get("lines", [])]
    rows += [f"- {bar['name']}: {bar.get('show', bar['value'])}" for bar in block.get("bars", [])]
    rows += [f"- {number['big']} {number['text']}" for number in block.get("numbers", [])]
    rows += [f"- Sound: {sound['name']}" for sound in block.get("sounds", [])]
    if block.get("session"):
        rows += ["```", *map(session_row, block["session"]), "```"]
    if block.get("themes"):
        rows.append(f"- The same screen in every theme: {picture_of({'screen': block['themes']})[1]}")
    return "\n".join(part for part in (f"{heading}{scope(block)}", block.get("text", ""), *rows) if part)


def search_entries(spec, picture_of):
    """Every heading, caption and line somebody can search for. at is the block it's in."""
    entries = []
    for at, block in enumerate(spec["blocks"]):
        said = [sentences(block["title"], block.get("text", ""))] if block.get("title") else []
        for key in ("shots", "figs", "devices", "steps"):
            said += [caption(piece, picture_of) for piece in block.get(key, [])]
        said += [line["text"] for line in block.get("lines", [])]
        said += [bar["name"] for bar in block.get("bars", [])]
        said += [f"{number['big']} {number['text']}" for number in block.get("numbers", [])]
        said += [sound["name"] for sound in block.get("sounds", [])]
        said += [words for row in block.get("session", []) for words in row.values()]
        entries += [{"at": at, "text": words} for words in said if words]
    return entries


def caption(piece, picture_of):
    has_picture = any(key in piece for key in PICTURE_KEYS)
    name = picture_of(piece)[0] if has_picture else piece.get("name", "")
    return sentences(name, piece["text"]) if piece.get("text") else name


def step_for_claude(step, picture_of):
    said = sentences(step.get("name", ""), step.get("text", ""))
    shows_new_screen = any(key in step for key in PICTURE_KEYS)
    return f"{said} (on screen: {picture_of(step)[1]})" if shows_new_screen else said


def session_row(row):
    kind, words = next(iter(row.items()))
    return SESSION_PROMPTS.get(kind, "") + words


def picture_row(picture, picture_of):
    name, alt = picture_of(picture)
    return f"- {name}: {alt}{scope(picture)}"


def scope(tagged):
    """Where one piece applies, when it says so."""
    places = [*map(app_name, tagged.get("apps", [])), *(place(platform, version) for platform, version in platform_list(tagged.get("platforms")).items())]
    return f" [{', '.join(places)}]" if places else ""


def platforms_of(notes, app):
    return notes["platformsByApp"].get(app, list(notes["platforms"]))


def write_outlets(all_notes, folder):
    """One file for each app and each place its notes get posted. Returns a line about each."""
    apps = list(dict.fromkeys(app for notes in all_notes for app in notes["apps"])) or [""]
    report = []
    for app in apps:
        own = [notes for notes in all_notes if app in notes["apps"] or not app]
        home = os.path.join(folder, app)
        os.makedirs(home, exist_ok=True)
        for name, markdown in (("everything.md", True), ("everything.txt", False)):
            path = os.path.join(home, name)
            write_text(path, "\n".join(render(notes, app=app, markdown=markdown)[0] for notes in own))
            report.append(path)
        for outlet, rules in OUTLETS.items():
            posted = [notes for notes in own if set(platforms_of(notes, app)) & set(rules["platforms"])]
            if posted:
                report.append(write_outlet(os.path.join(home, f"{outlet}.txt"), posted, app, rules))
    return report


def write_outlet(path, posted, app, rules):
    """The notes that fit under one store's limit, newest first."""
    texts, left_out, room = [], 0, rules["limit"]
    for notes in posted:
        platforms = [platform for platform in platforms_of(notes, app) if platform in rules["platforms"]]
        text, dropped = render(notes, platforms, app, limit=room)
        left_out += dropped
        if len(text) > room:
            left_out += 1
            continue
        texts.append(text)
        room -= len(text) + 1
    joined = "\n".join(texts)
    write_text(path, joined)
    warning = f", {left_out} left out to fit" if left_out else ""
    return f"{path}  {len(joined)} of {rules['limit']}{warning}"
