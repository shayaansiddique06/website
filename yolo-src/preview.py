"""Serve the inline waitlist forms on localhost. Test submissions are never stored or mailed."""
import argparse
import io
import json
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from build import page


SITE = Path(__file__).resolve().parent.parent / "yolo"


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

        html, _ = page(preview=True)
        content = html.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        return io.BytesIO(content)

    def do_POST(self):
        if self.path != "/yolo/preview-signup":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "-1"))
        except ValueError:
            length = -1
        if not 0 <= length <= 4096:
            self.send_error(413)
            return
        content_type = self.headers.get_content_type()
        if content_type not in {"application/json", "application/x-www-form-urlencoded"}:
            self.send_error(415)
            return
        try:
            raw = self.rfile.read(length).decode("utf-8")
            if content_type == "application/json":
                data = json.loads(raw)
                email = data.get("email", "") if isinstance(data, dict) else ""
            else:
                email = parse_qs(raw).get("email", [""])[0]
        except (UnicodeError, ValueError):
            self.send_error(400)
            return
        email = email.strip() if isinstance(email, str) else ""
        # the optional question after joining: accepted here, stored nowhere
        answer = content_type == "application/json" and isinstance(data, dict) and data.get("action") == "answer"
        valid = answer or len(email) <= 254 and re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]{2,}", email) is not None
        if content_type == "application/x-www-form-urlencoded":
            self.send_response(303)
            self.send_header("Location", "/yolo/#" + ("joined" if valid else "check-email"))
            content = b""
        else:
            self.send_response(200 if valid else 422)
            self.send_header("Content-Type", "application/json")
            content = json.dumps({"ok": valid}).encode()
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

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
