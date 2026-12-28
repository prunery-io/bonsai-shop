#!/usr/bin/env python3
"""Keep one link that always has your latest garden tours, a page a day.

  feed.py add <feed> spec.json [--day day]   put a tour on today's page, or on another day's
  feed.py text <feed> [day]                  write the text version, a file for each place it gets posted
  feed.py list <feed>                        the days in it, and what's on each
  feed.py drop <feed> <day> [tour]           take a tour or a whole day off
  feed.py pin <feed> <day>                   keep a day on the link
  feed.py unpin <feed> <day>
  feed.py files <feed>                       what to publish and what to remove, as JSON
  feed.py published <feed> <url> <receipt>   record a publish, with the receipt from files
  feed.py set <feed> [--title text] [--keep number|all]

A day is 2026-12-26. A page can also cover several, like 2026-12-19..2026-12-26, beside a page for each.

A feed is a folder in ~/.garden-tour, or in GARDEN_TOUR_HOME. Every session on the machine shares it.
The menu lists the newest days, and More lists every day that --keep leaves on the link. Days that
leave the link stay in the folder.
"""
import argparse
import contextlib
import datetime
import hashlib
import json
import os
import shutil
from html import escape

from build import fill, make_tours, page_html, product_key, write_page
from files import ASSETS, SpecError, asset, locked, read_json, read_text, script_json, slug, speak_utf8, write_json, write_text
from media import MEGABYTE
from notes import PLATFORMS, write_outlets

HOME = os.path.expanduser(os.environ.get("GARDEN_TOUR_HOME", "~/.garden-tour"))
DAYS_KEPT = 5
DAYS_IN_MENU = 5
MAX_PINS = 3
MAX_TOURS_PER_PRODUCT = 4
RECEIPTS_KEPT = 20
MAX_DAY_BYTES = 28 * MEGABYTE  # a day is published as a file, which can be bigger than a page sent as text
SPAN = "-to-"


def fingerprint(text):
    return hashlib.sha256(text.encode()).hexdigest()[:12]


def dates_of(day):
    """The first and last date a page covers, which are the same for a single day."""
    first, _, last = day.partition(SPAN)
    return first, last or first


def newest_first(day):
    """Sorts by the last date. A page that covers several comes before the single day it ends on."""
    first, last = dates_of(day)
    return last, first != last, first


class Feed:
    def __init__(self, name):
        self.name = name
        self.home = feed_folder(name)
        self.site = os.path.join(self.home, "site")
        self.pages = os.path.join(self.site, "days")
        self.published_themes = os.path.join(self.site, "themes")
        self.all_themes = os.path.join(self.home, "themes")
        self.settings_file = os.path.join(self.home, "feed.json")
        self.settings = {"title": name.replace("-", " ").capitalize(), "keep": DAYS_KEPT, "pinned": [], "url": None, "published": {}, "receipts": {}}
        if os.path.exists(self.settings_file):
            self.settings.update(read_json(self.settings_file))

    def save(self):
        write_json(self.settings_file, self.settings)

    def day_folder(self, day):
        return os.path.join(self.home, "days", day)

    def day_page(self, day):
        return os.path.join(self.pages, f"{day}.html")

    def all_days(self):
        root = os.path.join(self.home, "days")
        if not os.path.isdir(root):
            return []
        return sorted((day for day in os.listdir(root) if os.listdir(self.day_folder(day))), key=newest_first, reverse=True)

    def require_day(self, day):
        if day not in self.all_days():
            raise SpecError(f"no {day} in {self.name}, there is {', '.join(self.all_days()) or 'nothing'}")

    def linked_days(self):
        """The newest days, plus the pinned ones."""
        days, pinned = self.all_days(), self.settings["pinned"]
        newest = [day for day in days if day not in pinned][:self.settings["keep"]]  # None keeps them all
        return [day for day in days if day in newest or day in pinned]

    def tours(self, day):
        """The newest batch first, each batch in the order it was written."""
        folder = self.day_folder(day)
        tours = [read_json(os.path.join(folder, file)) for file in os.listdir(folder) if file.endswith(".json")]
        tours.sort(key=lambda tour: tour["order"])
        tours.sort(key=lambda tour: tour["added"], reverse=True)
        return tours

    @staticmethod
    def summary(tour):
        """What the menu and the list of every day say about a tour."""
        return {
            "tab": product_key(tour),
            "icons": tour["iconKeys"],
            "apps": tour["notes"]["apps"],
            "platforms": [PLATFORMS[platform]["label"] for platform in tour["notes"]["platforms"]],
            "id": tour["id"],
            "drawnIcon": "" if tour["iconKeys"] else tour["tabIcon"],
            "search": tour.get("search", []),  # a tour added before search has none
            **{key: tour[key] for key in ("product", "version", "title", "lead", "claude")},
        }

    def add(self, tours, day):
        folder = self.day_folder(day)
        os.makedirs(folder, exist_ok=True)
        for tour in tours:
            others = [other["id"] for other in self.tours(day) if other["app"] == tour["app"] and other["id"] != tour["id"]]
            if tour["app"] and len(others) >= MAX_TOURS_PER_PRODUCT:
                raise SpecError(f"{tour['product']} already has {len(others)} tours that day: {', '.join(others)}. Give this one the same \"id\" to replace one, or drop one")
        for tour in tours:
            tour["themeFiles"] = self.store_themes(tour.pop("otherThemes"))
        now = datetime.datetime.now().isoformat()
        for order, tour in enumerate(tours):
            write_json(os.path.join(folder, f"{tour['id']}.json"), {**tour, "added": now, "order": order})
        self.render_day(day)

    def store_themes(self, themes):
        """Keep each theme's stylesheet once, however many days offer it."""
        os.makedirs(self.all_themes, exist_ok=True)
        files = {}
        for name, css in themes.items():
            files[name] = f"{fingerprint(css)}.css"
            path = os.path.join(self.all_themes, files[name])
            if not os.path.exists(path):
                write_text(path, css)
        return files

    @staticmethod
    def theme_files(tours):
        return sorted({file for tour in tours for file in tour["themeFiles"].values()})

    def drop(self, day, tour=None):
        self.require_day(day)
        if tour:
            path = os.path.join(self.day_folder(day), f"{slug(tour)}.json")
            if not os.path.exists(path):
                raise SpecError(f"no {tour} on {day}")
            os.remove(path)
        else:
            shutil.rmtree(self.day_folder(day))
        self.render_day(day)

    def pin(self, day):
        self.require_day(day)
        pinned = {*self.settings["pinned"], day}
        if len(pinned) > MAX_PINS:
            raise SpecError(f"{MAX_PINS} pins at most, {', '.join(self.settings['pinned'])} have them")
        self.settings["pinned"] = sorted(pinned)

    def unpin(self, day):
        self.settings["pinned"] = [pinned for pinned in self.settings["pinned"] if pinned != day]

    def render_day(self, day):
        os.makedirs(self.pages, exist_ok=True)
        if day in self.all_days():
            tours = self.tours(day)
            write_page(self.day_page(day), page_html(tours, day, theme_files=[f"../themes/{file}" for file in self.theme_files(tours)]), MAX_DAY_BYTES)
        else:
            with contextlib.suppress(FileNotFoundError):
                os.remove(self.day_page(day))

    def is_stale(self, day):
        """True when a day's page is missing, or older than the styles and scripts every page carries."""
        page = self.day_page(day)
        return not os.path.exists(page) or os.path.getmtime(page) < max(entry.stat().st_mtime for entry in os.scandir(ASSETS))

    def render_index(self):
        """Write the page that holds the days, and return a fingerprint for every linked file."""
        days, icons, themes, brand = [], {}, set(), None
        for day in self.linked_days():
            if self.is_stale(day):
                self.render_day(day)
            tours = self.tours(day)
            brand = brand or next((tour["brand"] for tour in tours if tour["brand"]), None)
            first, last = dates_of(day)
            days.append({"id": day, "first": first, "last": last, "file": f"days/{day}.html", "version": fingerprint(read_text(self.day_page(day))),
                         "pinned": day in self.settings["pinned"], "tours": [self.summary(tour) for tour in tours]})
            themes.update(self.theme_files(tours))
            icons.update({key: tour["pictures"][key] for tour in tours for key in tour["iconKeys"]})
        if not days:
            raise SpecError(f"{self.name} is empty")
        logo = brand["logo"] if brand else {}
        index = fill(asset("feed.html"), {
            "TITLE": escape(self.settings["title"]),
            "NAME": escape(brand["name"] if brand else self.settings["title"]),
            "LOGO": '<img alt="">' if logo else "",
            "CSS": "\n".join([brand["font"] if brand else "", asset("theme-menu.css"), asset("feed.css")]),
            "DAYS": script_json(days),
            "DAYS_IN_MENU": str(DAYS_IN_MENU),
            "ICONS": script_json(icons),
            "LOGOS": script_json(logo),
            "SCRIPT": asset("copy-text.js") + asset("theme-menu.js") + asset("feed.js"),
        })
        write_page(os.path.join(self.site, "index.html"), index)
        self.publish_themes(themes)
        linked = {**{day["file"]: day["version"] for day in days}, **{f"themes/{file}": file for file in themes}}
        self.remove_unlinked(linked)
        return {"index.html": fingerprint(index), **linked}

    def publish_themes(self, files):
        os.makedirs(self.published_themes, exist_ok=True)
        for file in files:
            shutil.copyfile(os.path.join(self.all_themes, file), os.path.join(self.published_themes, file))

    def remove_unlinked(self, linked):
        for folder in (self.pages, self.published_themes):
            for file in os.listdir(folder):
                if f"{os.path.basename(folder)}/{file}" not in linked:
                    os.remove(os.path.join(folder, file))

    def files_to_publish(self):
        """What changed since the last publish. The receipt records this exact set, so a tour
        another session adds while this one publishes still counts as unpublished."""
        current, published = self.render_index(), self.settings["published"]
        receipt = fingerprint(json.dumps(current))
        receipts = {**self.settings["receipts"], receipt: current}
        self.settings["receipts"] = dict(list(receipts.items())[-RECEIPTS_KEPT:])
        return {
            "receipt": receipt, "title": self.settings["title"], "url": self.settings["url"],
            "files": [{"as": name, "path": os.path.join(self.site, name)} for name in current if published.get(name) != current[name]],
            "remove": [name for name in published if name not in current],
        }

    def record_publish(self, url, receipt):
        if receipt not in self.settings["receipts"]:
            raise SpecError(f"no receipt {receipt}, run files again")
        self.settings.update(url=url, published=self.settings["receipts"][receipt])

    def write_text_version(self, day=None):
        day = day or next(iter(self.all_days()), "")
        self.require_day(day)
        return write_outlets([tour["notes"] for tour in self.tours(day)], os.path.join(self.home, "text", day))

    def describe(self):
        linked = self.linked_days()
        lines = [f"{self.settings['title']}  {self.settings['url'] or 'unpublished'}"]
        for day in self.all_days():
            marks = [mark for mark, applies in (("pinned", day in self.settings["pinned"]), ("off the link", day not in linked)) if applies]
            lines.append("  ".join([day, *marks]))
            lines += [f"  {tour['id']}  {tour['title']}" for tour in self.tours(day)]
        return "\n".join(lines)


def feed_folder(name):
    if not name or slug(name) != name:
        raise SpecError(f"a feed name is lowercase letters, numbers and dashes: {name}")
    return os.path.join(HOME, name)


@contextlib.contextmanager
def open_feed(name):
    with locked(feed_folder(name)):
        feed = Feed(name)
        yield feed
        feed.save()


def a_day(text):
    """The id of a page, from a date or from two with .. between them."""
    try:
        dates = [datetime.date.fromisoformat(date).isoformat() for date in text.replace(SPAN, "..").split("..")]
    except ValueError:
        dates = []
    if len(dates) not in (1, 2) or dates != sorted(set(dates)):
        raise argparse.ArgumentTypeError(f"a day like 2026-12-26, or several like 2026-12-19..2026-12-26: {text}")
    return SPAN.join(dates)


def day_count(text):
    """A number of days, or None for all of them."""
    if text == "all":
        return None
    if not text.isdigit() or text == "0":
        raise argparse.ArgumentTypeError("a number above zero, or all")
    return int(text)


def read_args():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    arguments = {
        "add": ["spec"],
        "text": ["day?"],
        "list": [],
        "drop": ["day", "tour?"],
        "pin": ["day"],
        "unpin": ["day"],
        "files": [],
        "published": ["url", "receipt"],
        "set": [],
    }
    for name, positionals in arguments.items():
        command = commands.add_parser(name)
        command.add_argument("feed")
        for positional in positionals:
            name = positional.rstrip("?")
            command.add_argument(name, nargs="?" if positional.endswith("?") else None, type=a_day if name == "day" else str)
    commands.choices["add"].add_argument("--day", type=a_day, default=datetime.date.today().isoformat())
    commands.choices["set"].add_argument("--title")
    commands.choices["set"].add_argument("--keep", type=day_count, default=argparse.SUPPRESS)
    return parser.parse_args()


def main():
    args = read_args()
    if args.command == "add":
        _, tours = make_tours(args.spec)  # slow, so it happens before the lock
    with open_feed(args.feed) as feed:
        if args.command == "add":
            feed.add(tours, args.day)
            feed.render_index()
            print("\n".join(f"{tour['product']}: {tour['title']}" for tour in tours))
            print(os.path.join(feed.site, "index.html"))
        elif args.command == "text":
            print("\n".join(feed.write_text_version(args.day)))
        elif args.command == "list":
            print(feed.describe())
        elif args.command == "drop":
            feed.drop(args.day, args.tour)
        elif args.command == "pin":
            feed.pin(args.day)
        elif args.command == "unpin":
            feed.unpin(args.day)
        elif args.command == "files":
            print(json.dumps(feed.files_to_publish(), indent=2))
        elif args.command == "published":
            feed.record_publish(args.url, args.receipt)
        elif args.command == "set":
            feed.settings["title"] = args.title or feed.settings["title"]
            feed.settings["keep"] = getattr(args, "keep", feed.settings["keep"])


if __name__ == "__main__":
    speak_utf8()
    try:
        main()
    except SpecError as error:
        raise SystemExit(str(error))
