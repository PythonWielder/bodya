"""Fail the build if a page is missing or points to a local file that does not exist."""
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
errors = []


def check(site, source, ref):
    url = urlsplit(ref.strip())
    if url.scheme or url.netloc or not url.path:
        return
    path = unquote(url.path)
    target = site / path.lstrip("/") if path.startswith("/") else source.parent / path
    if target.is_dir():
        target = target / "index.html"
    if not target.is_file():
        errors.append(f"{source.relative_to(ROOT)}: missing {ref}")


class Refs(HTMLParser):
    def __init__(self):
        super().__init__()
        self.found = []

    def handle_starttag(self, tag, attrs):
        self.found += [v for k, v in attrs if k in ("src", "href", "poster") and v]


for name in ("site",):
    site = ROOT / name
    for required in ("index.html", "404.html"):
        if not (site / required).is_file():
            errors.append(f"{name}/{required} is missing")
    for page in site.rglob("*.html"):
        parser = Refs()
        parser.feed(page.read_text(encoding="utf-8"))
        for ref in parser.found:
            check(site, page, ref)
    for css in site.rglob("*.css"):
        for ref in re.findall(r"url\(\s*(?:\"([^\"]*)\"|'([^']*)'|([^)'\"]*))\s*\)", css.read_text(encoding="utf-8")):
            check(site, css, "".join(ref))

print("\n".join(errors) or "All pages and local links are fine.")
sys.exit(bool(errors))
