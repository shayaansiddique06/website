"""Serve the rebuilt waitlist on localhost, with signups opening the authorized live site.

Run python3 yolo-src/build.py first, then python3 yolo-src/preview.py.
Edits to built pages and assets appear on refresh.
"""
import argparse
import io
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


SITE = Path(__file__).resolve().parent.parent / "yolo"
LIVE_SIGNUP = "https://www.millenniumresearch.ai/yolo/#join"


def signup_link(match):
    button = re.search(r'<button class="([^"]+)"[^>]*>([^<]+)</button>', match[0])
    if button is None:
        raise ValueError("Missing signup button in built page")
    return f"""<div class="join">
              <a class="{button[1]}" href="{LIVE_SIGNUP}" target="_blank" rel="noopener noreferrer"
                 aria-label="{button[2]} on the live site (opens in a new tab)">{button[2]} ↗</a>
              <small style="display:block;margin-top:6px;color:var(--ink-3)">Opens the live signup form.</small>
            </div>"""


class PreviewHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        return super().translate_path(path.removeprefix("/yolo"))

    def send_head(self):
        path = urlsplit(self.path).path
        if path in {"/", "/yolo"}:
            self.send_response(302)
            self.send_header("Location", "/yolo/")
            self.end_headers()
            return None
        if not path.startswith("/yolo/"):
            self.send_error(404)
            return None
        if path not in {"/yolo/", "/yolo/index.html"}:
            return super().send_head()

        html = (SITE / "index.html").read_text(encoding="utf-8")
        preview, count = re.subn(r'<form class="join"[^>]*>.*?</form>', signup_link, html, flags=re.S)
        if count != 2:
            self.send_error(500, "Expected two signup forms in the built page")
            return None
        content = preview.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        return io.BytesIO(content)

    def list_directory(self, path):
        self.send_error(404)
        return None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=4317, type=int)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), partial(PreviewHandler, directory=SITE)) as server:
        print(f"Serving http://localhost:{server.server_port}/yolo/", flush=True)
        server.serve_forever()
