"""Check response types on the public site with read-only, cookie-free HEAD requests."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPSConnection
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import __version__
from xml.etree import ElementTree

from fixtures import public_paths


def cases():
    sitemap = Path(__file__).resolve().parents[1] / "sitemap.xml"
    for loc in ElementTree.parse(sitemap).iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc"):
        yield urlsplit(loc.text).path, "*/*", "text/html"
    for path in sorted(public_paths()):
        if path.endswith(".txt"):
            yield path, "*/*", "text/plain"
        elif path.endswith(".md"):
            yield path, "*/*", "text/markdown"
            if path not in ("/auth.md", "/agents.md"):
                page = "/" if path == "/index.md" else path[:-3]
                if page in ("/yolo", "/fellowship") or page.startswith("/careers/"):
                    page += "/"
                yield page, "text/markdown", "text/markdown"


def check(case):
    path, accept, expected = case
    conn = HTTPSConnection("www.millenniumresearch.ai", timeout=15)
    try:
        conn.request("HEAD", path, headers={"Accept": accept, "User-Agent": "Python-urllib/" + __version__})
        response = conn.getresponse()
        actual = response.getheader("Content-Type", "").lower()
        if response.status != 200 or actual.split(";")[0] != expected:
            return f"{path} ({accept}) expected {expected}, got {response.status} {actual!r}"
        if expected == "text/markdown" and "charset=utf-8" not in actual:
            return f"{path} missing Markdown charset"
        if response.getheader("Set-Cookie") is not None:
            return f"{path} unexpected response cookie"
        if accept == "text/markdown" and "accept" not in response.getheader("Vary", "").lower():
            return f"{path} missing Vary: Accept"
    except OSError as error:
        return f"{path} {error}"
    finally:
        conn.close()


if __name__ == "__main__":
    requests = list(cases())
    with ThreadPoolExecutor(max_workers=3) as pool:
        failures = [failure for failure in pool.map(check, requests) if failure]
    for failure in failures:
        print(failure)
    print(f"{len(requests)-len(failures)}/{len(requests)} public HEAD responses passed")
    raise SystemExit(bool(failures))
