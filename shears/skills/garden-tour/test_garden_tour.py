"""python3 -m unittest test_garden_tour, from this folder."""
import json, os, re, shutil, subprocess, sys, tempfile, unittest
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
SCREENS = os.path.join(HERE, "example/screens")
PHONE = {"img": f"{SCREENS}/phone-home.webp", "device": "iphone", "name": "Home", "alt": "Home"}


class GardenTour(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)

    def run_it(self, tool, *args):
        env = {**os.environ, "GARDEN_TOUR_HOME": f"{self.dir}/home"}
        return subprocess.run([sys.executable, f"{HERE}/{tool}", *args], capture_output=True, encoding="utf-8", cwd=self.dir, env=env)

    def spec(self, name="spec.json", **spec):
        path = f"{self.dir}/{name}"
        with open(path, "w") as f:
            json.dump({"title": "A thing", "lead": "What it is.", **spec}, f)
        return path

    def build(self, **spec):
        done = self.run_it("build.py", self.spec(**spec), f"{self.dir}/out.html")
        if done.returncode:
            return done, done.stderr
        with open(f"{self.dir}/out.html") as f:
            return done, f.read()

    def refused(self, why, **spec):
        done, said = self.build(**spec)
        self.assertNotEqual(done.returncode, 0)
        self.assertIn(why, said)

    def pictures(self, page):
        return json.loads(re.search(r"const PICTURES = (.*);\n", page)[1])

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_example_uses_every_block(self):
        done = self.run_it("build.py", f"{HERE}/example/spec.json", f"{self.dir}/out.html")
        self.assertEqual(done.returncode, 0, done.stderr)
        with open(f"{self.dir}/out.html") as f:
            page = f.read()
        for name in ("walkthrough", "picker", "feature", "carousel", "comparison", "session", "bars", "sounds", "numbers", "changes"):
            self.assertRegex(page, rf'class="{name}\b')
        self.assertNotRegex(page, r'(src|href)="(https?:|/)')
        self.assertNotIn("{{", page)

    def test_no_brand_still_builds(self):
        done, page = self.build(blocks=[{"shots": [PHONE]}])
        self.assertEqual(done.returncode, 0, page)
        self.assertIn('data-theme-name="default"', page)

    def test_refusals(self):
        self.refused("screens are another shape", blocks=[{"shots": [{**PHONE, "device": "apple-tv"}]}])
        self.refused("is not a device", blocks=[{"shots": [{**PHONE, "device": "toaster"}]}])
        self.refused("needs alt text", blocks=[{"shots": [{**PHONE, "alt": ""}]}])
        self.refused("nothing at", blocks=[{"shots": [{**PHONE, "img": "gone.png"}]}])
        self.refused("runs off", blocks=[{"steps": [{**PHONE, "box": [0, 0, 9999, 10]}, {"name": "Two"}]}])
        self.refused("the first step needs a picture", blocks=[{"steps": [{"name": "One"}, {"name": "Two"}]}])
        self.refused("only https", blocks=[{"shots": [{**PHONE, "url": "http://example.com/a.png"}]}])
        self.refused("lines is missing 'tag'", blocks=[{"lines": [{"text": "No tag."}]}])
        self.refused("a tour needs lead", lead="", blocks=[{"shots": [PHONE]}])
        self.refused("a tour needs blocks")

    def test_bad_json_is_a_plain_message(self):
        with open(f"{self.dir}/bad.json", "w") as f:
            f.write("{")
        done = self.run_it("build.py", f"{self.dir}/bad.json", f"{self.dir}/out.html")
        self.assertIn("is not valid JSON", done.stderr)
        self.assertNotIn("Traceback", done.stderr)

    def test_team_talk_is_refused_and_customer_copy_is_not(self):
        def line(text):
            return [{"shots": [PHONE]}, {"lines": [{"tag": "New", "text": text}]}]
        for ours in ("Coming soon.", "The phones need a release.", "Heads up, it moved.", "It is on main.", "This hasn't been tested."):
            self.refused("for the team", blocks=line(ours))
        for theirs in ("Songs you haven't heard come first.", "See what to do when a kid is blocked.", "Prune a branch.", "Follow up with a reminder."):
            done, said = self.build(blocks=line(theirs))
            self.assertEqual(done.returncode, 0, said)

    def test_a_line_can_have_an_icon(self):
        done, page = self.build(blocks=[{"lines": [{"tag": "Docs", "text": "A page for each app.", "icon": "book"}]}])
        self.assertEqual(done.returncode, 0, page)
        self.assertIn('<svg class="drawn tile"', page)
        self.refused("is not an icon", blocks=[{"lines": [{"tag": "Docs", "text": "A page for each app.", "icon": "toaster"}]}])

    def test_words_are_escaped(self):
        done, page = self.build(blocks=[{"steps": [{**PHONE, "name": "</script><b>"}, {"name": "{{MEDIA}}"}]}], title="<i>hi</i>")
        self.assertEqual(done.returncode, 0, page)
        self.assertNotIn("<i>hi", page)
        self.assertNotIn("</script><b>", page)
        self.assertIn("{{MEDIA}}", page)

    def test_a_product_each_gets_a_tab(self):
        done, page = self.build(tours=[{"title": title, "lead": "What it is.", "blocks": [{"shots": [PHONE]}]} for title in ("One", "Two")])
        self.assertEqual(done.returncode, 0, page)
        self.assertEqual(re.findall(r'<article class="product" id="([\w-]+)"', page), ["tour-one", "tour-two"])

    def test_a_feed_keeps_each_theme_once(self):
        brand = f"{HERE}/example"
        self.run_it("feed.py", "add", "me", self.spec(brand=brand, blocks=[{"shots": [PHONE]}]))
        self.run_it("feed.py", "add", "me", self.spec("b.json", brand=brand, title="Another", blocks=[{"shots": [PHONE]}]))
        files = [file["as"] for file in json.loads(self.run_it("feed.py", "files", "me").stdout)["files"]]
        themes = [file for file in files if file.startswith("themes/")]
        self.assertEqual(len(themes), 1)
        with open(f"{self.dir}/home/me/site/{files[1]}") as f:
            self.assertIn(f'"../{themes[0]}"', f.read())

    def test_theme_menu_is_an_option(self):
        for wanted, count in ((True, 2), (False, 0)):
            _, page = self.build(brand=f"{HERE}/example", themeMenu=wanted, blocks=[{"shots": [PHONE]}])
            self.assertEqual(len(json.loads(re.search(r"const THEMES = (.*);\n", page)[1])), count)

    def test_brand_name_is_an_option(self):
        brand = f"{HERE}/example"
        _, page = self.build(brand=brand, blocks=[{"shots": [PHONE]}])
        self.assertIn('class="brand"', page)
        _, page = self.build(brand=brand, showBrand=False, blocks=[{"shots": [PHONE]}])
        self.assertNotIn('class="brand"', page)
        self.run_it("feed.py", "add", "me", self.spec(brand=brand, blocks=[{"shots": [PHONE]}]))
        with open(f"{self.dir}/home/me/site/index.html") as f:
            self.assertIn("<span>Kiln</span>", f.read())

    def test_one_svg_is_painted_for_every_theme(self):
        _, page = self.build(brand=f"{HERE}/example", app="kiln", blocks=[{"shots": [PHONE]}])
        logo = self.pictures(page)["logo"]
        self.assertEqual({theme: sorted(modes) for theme, modes in logo.items()}, {"clay": ["dark", "light"], "celadon": ["dark", "light"]})
        self.assertEqual(len({uri for modes in logo.values() for uri in modes.values()}), 4)
        with open(f"{self.dir}/logo.svg", "w") as f:
            f.write('<svg><path fill="var(--glitter)"/></svg>')
        with open(f"{self.dir}/garden-tour.brand.json", "w") as f:
            json.dump({"name": "X", "logo": "logo.svg", "colors": {"light": {"bg": "#fff", "ink": "#000"}}}, f)
        self.refused("asks for --glitter", blocks=[{"shots": [PHONE]}])

    def test_a_saved_picture_can_be_used_by_name(self):
        with open(f"{self.dir}/garden-tour.brand.json", "w") as f:
            json.dump({"library": "library", "colors": {"light": {"bg": "#fff", "ink": "#000"}}}, f)
        done, said = self.build(app="kiln", blocks=[{"shots": [{**PHONE, "save": True}]}])
        self.assertEqual(done.returncode, 0, said)
        self.assertIn("saved iphone/kiln/home", done.stdout)
        done, said = self.build(blocks=[{"shots": [{"screen": "iphone/kiln/home"}]}])
        self.assertEqual(done.returncode, 0, said)

    RELEASE = {
        "app": "kiln", "version": "2.4", "platforms": {"iphone": "2.4", "android": "2.3"},
        "blocks": [{"shots": [PHONE]}, {"lines": [
            {"tag": "New", "text": "Everywhere."}, {"tag": "Fixed", "text": "Only Android.", "platforms": ["android"]},
            {"tag": "Fixed", "text": "Only iPhone.", "platforms": ["iphone"]}]}],
    }

    def texts(self, page):
        return next(iter(json.loads(re.search(r"const TEXTS = (.*);\n", page)[1]).values()))

    def test_text_version_only_says_what_applies(self):
        _, page = self.build(**self.RELEASE)
        texts = {choice["id"]: choice["plain"] for choice in self.texts(page)["choices"]}
        self.assertIn("Only Android.", texts["everywhere"])
        self.assertIn("2.3: A thing", texts["android"])
        self.assertIn("Everywhere.", texts["android"])
        self.assertNotIn("Only iPhone.", texts["android"])
        self.refused("is not a platform", platforms=["fridge"], blocks=[{"shots": [PHONE]}])

    def test_copy_for_claude_has_everything(self):
        _, page = self.build(**self.RELEASE)
        claude = self.texts(page)["claude"]
        for piece in ("# A thing", "Version: 2.4", "Applies to: iPhone 2.4, Android 2.3", "Home: Home", "Only Android. [Android]"):
            self.assertIn(piece, claude)

    def test_text_version_can_be_left_out_entirely(self):
        done, page = self.build(**{**self.RELEASE, "textVersion": False})
        self.assertEqual(done.returncode, 0, page)
        self.assertEqual(self.texts(page), {"choices": [], "claude": ""})
        self.assertNotIn("text-button\"", page)

    def test_text_command_says_what_is_missing(self):
        with open(f"{self.dir}/half.json", "w") as f:
            json.dump({"title": "Half"}, f)
        done = self.run_it("build.py", "--text", f"{self.dir}/half.json", f"{self.dir}/text")
        self.assertEqual(done.stderr.strip(), "a tour needs lead")

    def test_text_goes_out_to_each_place_and_fits(self):
        lines = [{"tag": "New", "text": f"Change number {n} is a sentence of about this length."} for n in range(12)]
        spec = self.spec(app=None, apps={"kiln": ["iphone", "android"], "wheel": ["android"]}, product="Everywhere", blocks=[{"lines": [*lines[:11], {**lines[11], "apps": ["wheel"]}]}])
        done = self.run_it("build.py", "--text", spec, f"{self.dir}/text")
        self.assertEqual(done.returncode, 0, done.stderr)
        both = ["everything.md", "everything.txt", "google-play.txt"]
        for app, files in (("kiln", ["app-store-ios.txt", *both]), ("wheel", both)):
            self.assertEqual(sorted(os.listdir(f"{self.dir}/text/{app}")), files)
            self.assertLessEqual(os.path.getsize(f"{self.dir}/text/{app}/google-play.txt"), 500 + 24)
        self.assertIn("left out to fit", done.stdout)
        with open(f"{self.dir}/text/kiln/everything.txt") as f:
            self.assertNotIn("number 11 ", f.read())

    def test_small_changes_get_a_way_down(self):
        changes = {"lines": [{"tag": "New", "text": "One."}, {"tag": "Fixed", "text": "Two."}]}
        _, page = self.build(blocks=[{"shots": [PHONE]}, changes])
        self.assertRegex(page, r'class="pill jump">2 more changes')
        _, page = self.build(blocks=[changes])
        self.assertNotIn('class="pill jump', page)

    def test_feed_replaces_and_only_sends_what_changed(self):
        spec = self.spec(blocks=[{"shots": [PHONE]}])
        for _ in range(2):
            self.assertEqual(self.run_it("feed.py", "add", "me", spec).returncode, 0)
        first = json.loads(self.run_it("feed.py", "files", "me").stdout)
        self.assertEqual(len(first["files"]), 2)
        # somebody else adds while this one is still publishing
        self.run_it("feed.py", "add", "me", self.spec("b.json", title="Another", blocks=[{"shots": [PHONE]}]))
        self.run_it("feed.py", "published", "me", "https://example.com/a", first["receipt"])
        after = json.loads(self.run_it("feed.py", "files", "me").stdout)
        self.assertEqual(after["url"], "https://example.com/a")
        self.assertEqual(len(after["files"]), 2)
        self.run_it("feed.py", "published", "me", after["url"], after["receipt"])
        self.assertEqual(json.loads(self.run_it("feed.py", "files", "me").stdout)["files"], [])

    def test_feed_rebuilds_a_day_older_than_the_page_code(self):
        self.run_it("feed.py", "add", "me", self.spec(blocks=[{"shots": [PHONE]}]))
        pages = f"{self.dir}/home/me/site/days"
        page = os.path.join(pages, os.listdir(pages)[0])
        with open(page, "w") as file:
            file.write("old")
        os.utime(page, (0, 0))
        self.run_it("feed.py", "files", "me")
        with open(page) as file:
            self.assertIn("data-picture", file.read())

    def test_pictures_stay_hidden_until_they_have_a_source(self):
        _, page = self.build(blocks=[{"shots": [PHONE]}])
        self.assertIn("img[data-picture]:not([src]) { opacity: 0; }", page)
        self.assertIn("root.dataset.ready = ''", page)

    def test_feed_drops_old_days_and_keeps_pins(self):
        self.run_it("feed.py", "add", "me", self.spec(blocks=[{"shots": [PHONE]}]))
        days = f"{self.dir}/home/me/days"
        today = os.listdir(days)[0]
        for n in range(1, 8):
            shutil.copytree(f"{days}/{today}", f"{days}/2020-01-0{n}")
        self.run_it("feed.py", "pin", "me", "2020-01-01")
        listed = [f["as"] for f in json.loads(self.run_it("feed.py", "files", "me").stdout)["files"]]
        self.assertEqual(len(listed), 7)
        self.assertIn("days/2020-01-01.html", listed)
        with open(f"{self.dir}/home/me/site/index.html") as f:
            linked = json.loads(re.search(r"const DAYS = (.*);\n", f.read())[1])
        self.assertEqual([day["id"] for day in linked if day["pinned"]], ["2020-01-01"])
        self.assertNotIn("days/2020-01-02.html", listed)
        self.assertTrue(os.path.isdir(f"{days}/2020-01-02"))

    def test_a_feed_can_be_searched_down_to_the_block(self):
        blocks = [{"title": "Smaller things", "lines": [{"tag": "New", "text": "Search forgives typos."}]}]
        done = self.run_it("feed.py", "add", "me", self.spec(id="kiln-day", blocks=blocks))
        self.assertEqual(done.returncode, 0, done.stderr)
        with open(f"{self.dir}/home/me/site/index.html") as f:
            day = json.loads(re.search(r"const DAYS = (.*);\n", f.read())[1])[0]
        tour = day["tours"][0]
        self.assertIn({"at": 0, "text": "Search forgives typos."}, tour["search"])
        with open(f"{self.dir}/home/me/site/{day['file']}") as f:
            self.assertIn(f'<section id="tour-{tour["id"]}-0"', f.read())

    def test_a_search_result_for_the_opening_pictures_has_somewhere_to_land(self):
        done, page = self.build(id="opens", blocks=[{"shots": [PHONE]}, {"shots": [PHONE]}])
        self.assertEqual(done.returncode, 0, page)
        self.assertRegex(page, r'<header id="tour-[^"]*opens-0"')
        self.assertRegex(page, r'<section id="tour-[^"]*opens-1"')

    def test_a_tour_can_go_on_another_day_or_on_several(self):
        spec = self.spec(blocks=[{"lines": [{"tag": "New", "text": "A thing you can do."}]}])
        for day in ("2020-01-01", "2020-01-02", "2020-01-01..2020-01-02"):
            done = self.run_it("feed.py", "add", "me", spec, "--day", day)
            self.assertEqual(done.returncode, 0, done.stderr)
        with open(f"{self.dir}/home/me/site/index.html") as f:
            days = json.loads(re.search(r"const DAYS = (.*);\n", f.read())[1])
        self.assertEqual([day["id"] for day in days], ["2020-01-01-to-2020-01-02", "2020-01-02", "2020-01-01"])
        self.assertEqual((days[0]["first"], days[0]["last"]), ("2020-01-01", "2020-01-02"))
        self.assertEqual(self.run_it("feed.py", "drop", "me", "2020-01-01..2020-01-02").returncode, 0)
        for wrong in ("yesterday", "2020-01-02..2020-01-01"):
            self.assertIn("a day like", self.run_it("feed.py", "add", "me", spec, "--day", wrong).stderr)

    def test_release_notes_keep_every_version(self):
        self.run_it("feed.py", "add", "kiln", self.spec(app="kiln", version="2.4", blocks=[{"shots": [PHONE]}]))
        days = f"{self.dir}/home/kiln/days"
        today = os.listdir(days)[0]
        for n in range(1, 9):
            shutil.copytree(f"{days}/{today}", f"{days}/2020-01-0{n}")
        self.assertEqual(self.run_it("feed.py", "set", "kiln", "--keep", "all").returncode, 0)
        self.assertEqual(len(json.loads(self.run_it("feed.py", "files", "kiln").stdout)["files"]), 10)
        with open(f"{self.dir}/home/kiln/site/index.html") as f:
            days = json.loads(re.search(r"const DAYS = (.*);\n", f.read())[1])
        self.assertEqual(len(days), 9)
        self.assertEqual(days[0]["tours"][0]["version"], "2.4")
        self.assertNotIn("Traceback", self.run_it("feed.py", "set", "kiln", "--keep", "none").stderr)

    def packed(self, spec):
        done = self.run_it("build.py", "--pack", spec, f"{self.dir}/pack")
        self.assertEqual(done.returncode, 0, done.stderr)
        with open(f"{self.dir}/pack/pack.json") as f:
            return json.load(f)

    def rendered(self, pack):
        with open(f"{self.dir}/changed.json", "w") as f:
            json.dump(pack, f)
        done = self.run_it("build.py", "--render", f"{self.dir}/changed.json", f"{self.dir}/out.json", "--media", "/m/", "--title", "Day")
        if done.returncode:
            return done.stderr
        with open(f"{self.dir}/out.json") as f:
            return json.load(f)

    @unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
    def test_a_packed_page_says_and_points_at_the_same_things(self):
        out = self.rendered(self.packed(f"{HERE}/example/spec.json"))
        self.assertLessEqual(set(out["media"]), set(os.listdir(f"{self.dir}/pack/media")))
        self.run_it("build.py", f"{HERE}/example/spec.json", f"{self.dir}/direct.html")
        with open(f"{self.dir}/direct.html") as f:
            direct = f.read()
        steps = r'<script type="application/json">(.*?)</script>'
        self.assertEqual(re.findall(steps, out["page"]), re.findall(steps, direct))
        self.assertNotIn("media:", out["page"])
        self.assertNotRegex(out["page"], r"data:(image/(png|webp|jpeg)|video|audio|font)")

    def test_words_change_after_packing(self):
        pack = self.packed(self.spec(brand=f"{HERE}/example", app="kiln", blocks=[{"shots": [PHONE]}, {"lines": [{"tag": "New", "text": "Old words."}]}]))
        pack["tours"][0]["spec"]["blocks"][1]["lines"][0]["text"] = "Better <b>words</b>."
        out = self.rendered(pack)
        self.assertNotIn("Old words", json.dumps(out))
        self.assertNotIn("<b>words", out["page"])
        self.assertIn("Better <b>words</b>.", [entry["text"] for entry in out["tours"][0]["search"]])
        pack["tours"][0]["spec"]["title"] = "One two three four five six seven eight nine"
        self.assertIn("8 at most", self.rendered(pack))

    def test_a_pack_cannot_reach_past_itself(self):
        pack = self.packed(self.spec(brand=f"{HERE}/example", app="kiln", blocks=[{"shots": [PHONE]}]))
        self.assertIn("page", self.rendered(pack))
        def with_change(change):
            changed = json.loads(json.dumps(pack))
            change(changed["tours"][0])
            return self.rendered(changed)
        secret = f"{self.dir}/changed.json"
        bad = [
            lambda tour: tour["brand"]["themes"][0]["art"].update(light=secret),
            lambda tour: tour["brand"]["font"].update(files={"400": secret}),
            lambda tour: tour["brand"]["icons"]["kiln"]["clay"].update(light=secret),
            lambda tour: tour["brand"]["themes"][0]["colors"]["light"].update(ink="#fff</style><script>"),
            lambda tour: tour["brand"]["themes"][0]["colors"]["light"].update(ink="url(//x.example)"),
            lambda tour: tour["brand"]["themes"][0].update(id="x]{}"),
            lambda tour: tour["spec"].update(app='x" onload="'),
            lambda tour: tour["spec"]["blocks"][0]["shots"].__setitem__(0, {"img": secret, "alt": "x", "name": "x"}),
            lambda tour: tour["spec"]["blocks"].append({"sounds": [{"name": "x", "audio": secret}]}),
            lambda tour: tour.update(id="another"),
        ]
        for change in bad:
            said = with_change(change)
            self.assertIsInstance(said, str)
            self.assertNotIn("Traceback", said)
        pack["tours"].append(pack["tours"][0])
        self.assertIn("not its own", self.rendered(pack))

    def test_packed_pictures_lose_their_notes(self):
        sys.path.insert(0, HERE)
        from media import clean
        note = b"\x00\x00\x00\x04tEXtHome\x00\x00\x00\x00"
        end = b"\x00\x00\x00\x00IEND\xaeB`\x82"
        self.assertEqual(clean(b"\x89PNG\r\n\x1a\n" + note + end), b"\x89PNG\r\n\x1a\n" + end)
        with open(PHONE["img"], "rb") as f:
            picture = f.read()
        exif = b"EXIF\x04\x00\x00\x00Home"
        size = int.from_bytes(picture[4:8], "little") + len(exif)
        self.assertNotIn(b"Home", clean(picture[:4] + size.to_bytes(4, "little") + picture[8:] + exif))

    @unittest.skipIf(os.name == "nt", "this stands in for Windows")
    def test_the_windows_lock_holds(self):
        with open(f"{self.dir}/msvcrt.py", "w") as f:
            f.write("import _real_fcntl as real\nLK_NBLCK, LK_UNLCK = 2, 0\n"
                    "def locking(fd, mode, size):\n    real.flock(fd, real.LOCK_UN if mode == LK_UNLCK else real.LOCK_EX | real.LOCK_NB)\n")
        with open(f"{self.dir}/windows.py", "w") as f:
            f.write("import sys, fcntl\nsys.modules['_real_fcntl'] = fcntl\nsys.modules['fcntl'] = None\n"
                    f"sys.path[:0] = [{HERE!r}, {self.dir!r}]\nimport files, time\nassert files.fcntl is None\n"
                    f"path = {self.dir + '/count'!r}\n"
                    f"with files.locked({self.dir + '/shared'!r}):\n    n = int(files.read_text(path))\n    time.sleep(.02)\n    files.write_text(path, str(n + 1))\n")
        with open(f"{self.dir}/count", "w") as f:
            f.write("0")
        with ThreadPoolExecutor(12) as pool:
            done = list(pool.map(lambda _: subprocess.run([sys.executable, f"{self.dir}/windows.py"], capture_output=True, encoding="utf-8"), range(12)))
        self.assertEqual([d.stderr for d in done if d.returncode], [])
        with open(f"{self.dir}/count") as f:
            self.assertEqual(f.read(), "12")

    def test_sixteen_sessions_at_once(self):
        specs = [self.spec(f"{n}.json", title=f"Thing {n}", blocks=[{"shots": [PHONE]}]) for n in range(16)]
        with ThreadPoolExecutor(16) as pool:
            done = list(pool.map(lambda s: self.run_it("feed.py", "add", "busy", s), specs))
        self.assertEqual([d.stderr for d in done if d.returncode], [])
        self.assertEqual(self.run_it("feed.py", "list", "busy").stdout.count("Thing"), 16)
        self.assertEqual(len(json.loads(self.run_it("feed.py", "files", "busy").stdout)["files"]), 2)


if __name__ == "__main__":
    unittest.main()
