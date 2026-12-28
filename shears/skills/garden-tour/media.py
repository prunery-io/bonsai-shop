"""Pictures, recordings and sounds: fetching, measuring, shrinking and inlining them."""
import base64
import hashlib
import html
import mimetypes
import os
import re
import shutil
import struct
import subprocess
import urllib.parse
import urllib.request

from files import SpecError

LONGEST_SIDE = 1600
SHRINK_ABOVE_BYTES = 400_000
MEGABYTE = 1024 * 1024
MAX_DOWNLOAD_BYTES = 200 * MEGABYTE
DOWNLOAD_TIMEOUT_SECONDS = 60
VIDEO_FPS = 30
KEYFRAME_EVERY = 15  # half a second, so a walkthrough can jump around in it
FIT = f"scale='min({LONGEST_SIDE},iw)':'min({LONGEST_SIDE},ih)':force_original_aspect_ratio=decrease"
MEDIA_META = ("og:video:secure_url", "og:video:url", "og:video", "og:image")
EXTRA_TYPES = {".webp": "image/webp", ".woff2": "font/woff2"}


def run(*command):
    try:
        done = subprocess.run(command, capture_output=True, encoding="utf-8", errors="replace")
    except FileNotFoundError:
        raise SpecError(f"{command[0]} is not installed")
    if done.returncode:
        raise SpecError(f"{command[0]}: {done.stderr.strip()[-400:]}")
    return done.stdout


def ffmpeg(*args):
    return run("ffmpeg", "-v", "error", "-y", *args)


def probe(path, entries):
    """The first video stream's entries, in the order ffprobe gives them."""
    out = run("ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", entries, "-of", "csv=p=0", path)
    return out.strip().split(",")


def read_bytes(path):
    with open(path, "rb") as f:
        return f.read()


def media_type(path):
    return mimetypes.guess_type(path)[0] or EXTRA_TYPES.get(os.path.splitext(path)[1], "application/octet-stream")


def is_video(path):
    return media_type(path).startswith("video/")


def data_uri(path):
    return f"data:{media_type(path)};base64,{base64.b64encode(read_bytes(path)).decode()}"


def content_key(path):
    """A short name for a file's content, usable as an id."""
    return "m" + hashlib.sha256(read_bytes(path)).hexdigest()[:10]


def webp_size(data):
    chunk = data[12:16]
    if chunk == b"VP8X":
        return 1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little")
    if chunk == b"VP8L":
        bits = int.from_bytes(data[21:25], "little")
        return (bits & 0x3FFF) + 1, (bits >> 14 & 0x3FFF) + 1
    width, height = struct.unpack("<HH", data[26:30])
    return width & 0x3FFF, height & 0x3FFF


def jpeg_size(data):
    at = 2
    while at < len(data) - 9:
        marker, length = data[at + 1], int.from_bytes(data[at + 2:at + 4], "big")
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack(">HH", data[at + 5:at + 9])
            return width, height
        at += 2 + length
    return None


def picture_size(path):
    data = read_bytes(path)
    size = None
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        size = struct.unpack(">II", data[16:24])
    elif data.startswith(b"GIF"):
        size = struct.unpack("<HH", data[6:10])
    elif data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        size = webp_size(data)
    elif data.startswith(b"\xff\xd8"):
        size = jpeg_size(data)
    if not size:
        raise SpecError(f"{path} is not a PNG, JPEG, WebP or GIF")
    return size


def video_size(path):
    return tuple(int(n) for n in probe(path, "stream=width,height")[:2])


def video_seconds(path):
    return float(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path))


class HttpsOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, url):
        if not url.startswith("https://"):
            raise SpecError(f"{req.full_url} redirects somewhere that isn't https")
        return super().redirect_request(req, fp, code, msg, headers, url)


def linked_media(page):
    """The video or picture a page names in its Open Graph tags."""
    named = {}
    for tag in re.findall(r"<meta\b[^>]*>", page, re.I):
        attributes = {key.lower(): html.unescape(value) for key, value in re.findall(r'([\w:-]+)\s*=\s*"([^"]*)"', tag)}
        named[attributes.get("property") or attributes.get("name")] = attributes.get("content")
    return next((named[key] for key in MEDIA_META if named.get(key)), None)


class Workspace:
    """A temporary folder for one page's media. Each link is downloaded once."""

    def __init__(self, folder):
        self.folder, self.downloads, self.made = folder, {}, 0

    def new_file(self, extension):
        self.made += 1
        return os.path.join(self.folder, f"{self.made}{extension}")

    def fetch(self, url, follow_page=True):
        if url not in self.downloads:
            self.downloads[url] = self._download(url, follow_page)
        return self.downloads[url]

    def _download(self, url, follow_page):
        if not url.startswith("https://"):
            raise SpecError(f"only https links work: {url}")
        request = urllib.request.Request(url, headers={"User-Agent": "garden-tour"})
        try:
            with urllib.request.build_opener(HttpsOnly).open(request, timeout=DOWNLOAD_TIMEOUT_SECONDS) as response:
                kind = response.headers.get_content_type()
                body = response.read(MAX_DOWNLOAD_BYTES + 1)
        except OSError as error:
            raise SpecError(f"{url}: {error}")
        if len(body) > MAX_DOWNLOAD_BYTES:
            raise SpecError(f"{url} is over {MAX_DOWNLOAD_BYTES // MEGABYTE} MB")
        if kind == "text/html" and follow_page:
            media = linked_media(body.decode("utf-8", "replace"))
            if media:
                return self.fetch(urllib.parse.urljoin(url, media), follow_page=False)
        if not kind.startswith(("video/", "image/", "audio/")):
            raise SpecError(f"no video, picture or audio at {url}. It may be private")
        path = self.new_file(mimetypes.guess_extension(kind) or ".bin")
        with open(path, "wb") as f:
            f.write(body)
        return path

    def shrink(self, path):
        """A smaller copy of a big picture, when ffmpeg is installed and it helps."""
        if os.path.getsize(path) < SHRINK_ABOVE_BYTES or path.endswith((".gif", ".svg")) or not shutil.which("ffmpeg"):
            return path
        smaller = self.new_file(".png" if self._is_see_through(path) else ".jpg")
        ffmpeg("-i", path, "-vf", FIT, "-q:v", "3", "-frames:v", "1", smaller)
        return smaller if os.path.getsize(smaller) < os.path.getsize(path) else path

    def _is_see_through(self, path):
        pixel_format = probe(path, "stream=pix_fmt")[0]
        if not re.match(r"(yuva|rgba|bgra|argb|abgr|ya|gbra|pal8)", pixel_format):
            return False
        alpha = self.new_file(".gray")
        ffmpeg("-i", path, "-vf", "format=rgba,alphaextract,scale=64:64", "-pix_fmt", "gray", "-frames:v", "1", "-f", "rawvideo", alpha)
        return min(read_bytes(alpha)) < 255

    def clip(self, path, options):
        """A short H.264 copy of a recording, and its first frame."""
        video, still = self.new_file(".mp4"), self.new_file(".jpg")
        sound = ("-c:a", "aac", "-b:a", "96k") if options.get("sound") else ("-an",)
        # A walkthrough jumps around in its recording, so that needs frequent keyframes. A loop never does.
        seekable = [] if options.get("loop") else ["-g", str(KEYFRAME_EVERY)]
        ffmpeg(*trim(options), "-i", path, "-vf", f"{FIT}:force_divisible_by=2,fps={VIDEO_FPS}", "-c:v", "libx264", "-pix_fmt", "yuv420p",
               "-crf", "26", *seekable, *sound, "-map_metadata", "-1", "-movflags", "+faststart", video)
        ffmpeg("-i", video, "-frames:v", "1", "-q:v", "3", still)
        return video, still

    def audio(self, path, options):
        out = self.new_file(".mp3")
        ffmpeg(*trim(options), "-i", path, "-vn", "-b:a", "128k", "-map_metadata", "-1", out)
        return out


def trim(options):
    args = []
    for option, flag in (("start", "-ss"), ("end", "-to")):
        if options.get(option):
            args += [flag, str(options[option])]
    return args
