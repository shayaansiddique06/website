"""Collect public Ploy inputs for the offline website checks.

Run python3 checks/fixtures.py SNAPSHOT with a new or empty destination.
Use --offline to verify an existing snapshot without fetching or writing files.
The browser preview reads these raw inputs. Run content.py on the separate
output of the middleware, after it has transformed the pages.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException, HTTPSConnection
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from xml.etree import ElementTree


HOST = "my-site-ad5ba772.ploy.build"
CLIENT = "MillenniumResearch-Site/1.0 (+https://www.millenniumresearch.ai/)"
ASTRO = "/_ploy_static/_astro/"
ASSETS = re.compile(r"""['"](/_ploy_static/_astro/|\./)([a-zA-Z0-9_.-]+\.(?:js|css))['"]""")
TYPES = {
    ".html": ("text/html",),
    ".md": ("text/markdown", "text/plain"),
    ".txt": ("text/plain",),
    ".js": ("text/javascript", "application/javascript"),
    ".css": ("text/css",),
}


def public_paths():
    paths = {"/llms.txt", "/llms-full.txt", "/agents.md", "/auth.md", "/index.md"}
    sitemap = Path(__file__).resolve().parents[1] / "sitemap.xml"
    for entry in ElementTree.parse(sitemap).iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc"):
        path = urlsplit(entry.text).path.rstrip("/")
        if re.fullmatch(r"/(about|contact|enterprise|financial-services|provable-guardrails|guides(?:/[a-z0-9-]+)?)", path):
            paths.update((path, path + ".md"))
        elif re.fullmatch(r"/(careers/[a-z0-9-]+|yolo|fellowship)", path):
            # These have local HTML. Only the individual roles have Markdown.
            paths.add(path + ".md")
    return paths


def download(path, types):
    # A fresh direct request has no cookie jar, environment proxy or netrc.
    # Ignore response cookies and reject redirects, including other hosts.
    connection = HTTPSConnection(HOST, timeout=20)
    try:
        connection.request("GET", path, headers={"User-Agent": CLIENT, "Accept": ", ".join(types)})
        response = connection.getresponse()
        if response.status != 200 or response.headers.get_content_type() not in types:
            raise ValueError(f"{path} returned HTTP {response.status} {response.headers.get_content_type()}")
        limit = 8 * 1024 * 1024
        data = response.read(limit + 1)
        if not data or len(data) > limit:
            raise ValueError(f"{path} is empty or exceeds 8 MiB")
        return data
    finally:
        connection.close()


def collect(root, offline):
    def load(path):
        target = root / path.lstrip("/")
        if not target.suffix:
            target = target.with_suffix(".html")
        if offline:
            data = target.read_bytes()
        else:
            data = download(path, TYPES[target.suffix])
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        if not data.strip():
            raise ValueError(f"Empty fixture for {path}")
        if target.suffix not in (".html", ".js", ".css"):
            return set()
        # Only follow flat Astro filenames, including relative imports in
        # other Astro files. Ignore forms, analytics, CDNs and external links.
        return {ASTRO + name for prefix, name in ASSETS.findall(data.decode("utf-8"))
                if prefix == ASTRO or path.startswith(ASTRO)}

    documents = public_paths()
    pending, seen = documents, set()
    with ThreadPoolExecutor(max_workers=4) as pool:
        while pending:
            seen.update(pending)
            pending = set().union(*pool.map(load, sorted(pending))) - seen
            if len(seen) + len(pending) - len(documents) > 512:
                raise ValueError("More than 512 Astro assets found. Check the new page templates.")
    if seen == documents:
        raise ValueError("No Astro assets found. Check the new page templates.")
    return f"{len(documents)} public documents and {len(seen) - len(documents)} Astro assets"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="Directory for raw Ploy pages and assets")
    parser.add_argument("--offline", action="store_true", help="Only read the existing snapshot")
    args = parser.parse_args()
    root = args.snapshot
    try:
        if args.offline:
            print("Verified", collect(root, True))
            return
        if root.exists() and (not root.is_dir() or any(root.iterdir())):
            parser.error("Choose a new or empty snapshot directory, or use --offline")
        root.parent.mkdir(parents=True, exist_ok=True)
        # A failed refresh must not mix new pages with a previous snapshot.
        with TemporaryDirectory(dir=root.parent) as staging:
            summary = collect(Path(staging), False)
            Path(staging).replace(root)
        print("Downloaded", summary)
    except (OSError, HTTPException, ValueError, ElementTree.ParseError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
