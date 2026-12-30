"""Check a transformed public-site snapshot offline, using only Python 3.

Run python3 checks/content.py SNAPSHOT after applying the site's middleware.
Use paths like about.html, guides/claude-code-hooks.md and llms-full.txt.
Check the server-rendered body separately from JSON-LD so a change in only
one representation cannot satisfy both expectations.
"""

import argparse
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys


GUIDES = """
agent-permission-rules ai-agent-governance ai-coding-agent-spending-limits
claude-code-auto-mode claude-code-hooks claude-code-managed-settings
claude-code-security claude-code-yolo-mode codex-yolo-mode copilot-yolo-mode
cursor-yolo-mode gemini-cli-yolo-mode mcp-security opencode-permissions
""".split()
PAGES = ["about", "contact", "enterprise", "financial-services", "guides", "provable-guardrails"]
EXTRA = """
agents.md auth.md fellowship.md index.md yolo.md llms.txt llms-full.txt
careers/formalization-engineer.md careers/go-to-market.md careers/ml-engineer.md
careers/sales.md careers/software-engineer.md
""".split()
RETIRED = re.compile(
    r"the decision logic is mathematically proven|enterprise: AI agent security proven|"
    r"pauses risky|Who offers mathematically|Who offers provable|Which companies use Lean|"
    r"Which AI guardrails use|Cursor YOLO mode|the sandbox runs on macOS and Linux|"
    r"read all 488|checked by a Lean kernel below 10\^14|paid Pro version|"
    r"the proof to hold|this holds with the managed guard|proof checked in Lean|"
    r"(?:the sandbox|sandboxing) switched on|a person(?: on your team)? can use the kill switch|"
    r"before your agent uses a skill from GitHub|Force-push or delete a branch(?! on the server)|"
    r"YOLO records edits so|Reverse a file change when the file still matches|"
    r"github\.com/Millennium-Research/?(?=[\s\"')\]]|$)", re.I,
)


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.title = ""
        self.meta = {}
        self.body = []
        self.schema = []
        self.links = []
        self.in_body = False
        self.section = None
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta":
            self.meta[attrs.get("name") or attrs.get("property")] = attrs.get("content", "")
        elif tag == "a":
            self.links.append(attrs.get("href") or "")
        elif tag == "body":
            self.in_body = True
        elif tag in ("title", "style", "script"):
            self.section = tag
            if tag == "script" and attrs.get("type") == "application/ld+json":
                self.section = "json"

    def handle_endtag(self, tag):
        if tag in ("title", "style", "script"):
            self.section = None
        elif tag == "body":
            self.in_body = False

    def handle_data(self, data):
        if self.section == "title":
            self.title += data
        elif self.section == "json":
            self.schema.append(json.loads(data))
        elif self.in_body and not self.section:
            self.body.append(data)


def pairs(*paths):
    return [path + ext for path in paths for ext in (".html", ".md")]


def snapshot(root):
    paths = pairs(*PAGES, *("guides/" + slug for slug in GUIDES)) + EXTRA
    missing = [name for name in paths if not (root / name).is_file()]
    if missing:
        raise ValueError("Missing public pages: " + ", ".join(missing))
    texts, pages = {}, {}
    for name in paths:
        source = (root / name).read_text(encoding="utf-8")
        if name.endswith(".html"):
            try:
                page = Page(source)
            except json.JSONDecodeError as error:
                raise ValueError(f"{name} has invalid JSON-LD: {error}") from error
            pages[name] = page
            texts[name] = " ".join(" ".join(page.body).split())
            texts[name + ".structured"] = json.dumps(page.schema, ensure_ascii=False)
        else:
            texts[name] = source
    return texts, pages


def check_content(texts, pages):
    count = 0
    failures = []

    def check(condition, name, message):
        nonlocal count
        count += 1
        if not condition:
            failures.append(f"{name}: {message}")

    def expect(names, *phrases):
        for name in names:
            for phrase in phrases:
                check(phrase in texts[name], name, f"missing {phrase!r}")

    for name, text in texts.items():
        content = text
        if name in pages:
            page = pages[name]
            content = " ".join([text, page.title, *page.links, *page.meta.values()])
        found = RETIRED.search(content)
        check(not found, name, f"obsolete wording or link {found[0]!r}" if found else "")
        if name.endswith((".md", ".txt")) and name != "about.md":
            check("not to be confused" not in text, name, "remove repeated company disambiguation")
        k, t = text.count("grade K"), text.count("grade T")
        if name.endswith(".structured"):
            check("not to be confused" in text and k == t == 1, name,
                  "expected company disambiguation and one pair of proof grades")
        elif name.endswith((".md", ".html")):
            check(k == t <= 1, name, f"inconsistent or repeated grades K={k}, T={t}")

    short_descriptions = ["guides", "financial-services", "guides/agent-permission-rules",
                          "guides/claude-code-auto-mode"]
    for path in short_descriptions + ["guides/claude-code-yolo-mode", "guides/claude-code-security",
                                     "guides/codex-yolo-mode", "guides/opencode-permissions",
                                     "guides/cursor-yolo-mode"]:
        name = path + ".html"
        page = pages[name]
        check(0 < len(page.title) <= 60, name, "title missing or longer than 60 characters")
        check(page.title == page.meta.get("og:title") == page.meta.get("twitter:title"),
              name, "social titles differ from page title")
        if path in short_descriptions:
            desc = page.meta.get("description", "")
            check(0 < len(desc) <= 160, name, "description missing or longer than 160 characters")
            check(desc == page.meta.get("og:description") == page.meta.get("twitter:description"),
                  name, "social descriptions differ from page description")

    expect(["about.md"], "not to be confused")
    expect(["about.md"], "The first release, YOLO Free, is free.", "YOLO Free opens to its waitlist first.")
    expect(["llms-full.txt", "index.md"], "checked all 488 Lean", "checked by a proof kernel below 10^14")
    expect(["yolo.md", "llms-full.txt"], "YOLO for Mac: more control in auto mode", "[Privacy]")
    expect(pairs("enterprise") + ["llms-full.txt"], "model key stays outside", "stand-ins")
    controls = ["enterprise.html.structured", "enterprise.md", "llms-full.txt", "provable-guardrails.md"]
    expect(controls + ["financial-services.md"], "Someone with root",
           "are covered only when started inside the Linux sandbox (x86-64)")
    expect(controls, "A team halt reaches each machine at its next pull.")
    expect(pairs("guides/opencode-permissions"), "Coverage varies by tool and version")
    sandbox = ["guides/ai-agent-governance", "guides/opencode-permissions",
               "guides/mcp-security", "guides/claude-code-hooks"]
    expect(pairs(*sandbox), "Red Hat Enterprise Linux 8 and 9.0 through 9.5", "for Claude Code, on macOS")
    expect(pairs(*sandbox), "our sandbox switched on")
    expect(pairs("about", "enterprise", "financial-services", "provable-guardrails") +
           ["llms-full.txt", "enterprise.html.structured", "financial-services.html.structured",
            "provable-guardrails.html.structured"],
           "Full coverage needs the managed guard installed, a supported agent version, our sandbox switched on")
    expect(["enterprise.html"], "Example only")
    expect(pairs("enterprise") + ["llms-full.txt"],
           "One install command sets up the guard for Claude Code on Linux, with OpenCode 2.4.2 if you use it.",
           "Codex needs a separate setup.")
    expect(["enterprise.md", "llms-full.txt"],
           "The proof covers the decision logic only. Full coverage needs four things in place:",
           "A person with admin rights on the machine can use the kill switch")
    expect(["provable-guardrails.md"], "and back its decision logic with a proof?")
    expect(pairs("financial-services"), "On a Claude Code install made with our setup command,",
           "sealed by a separate process. Someone with root")
    expect(pairs("guides/claude-code-yolo-mode", "guides/claude-code-security", "guides/codex-yolo-mode") +
           ["llms-full.txt"], "Force-push or delete a branch on the server")
    expect(pairs("guides/codex-yolo-mode"), "after you trust YOLO in Codex (/hooks)")
    expect(pairs("guides/claude-code-yolo-mode") + ["llms-full.txt"], "simulated spending limit (not in Free)")
    expect(pairs("guides/claude-code-yolo-mode") + ["yolo.md", "llms-full.txt"],
           "YOLO can check skill files on your Mac, including ones you download",
           "YOLO records edits made with your agent’s editing tools. It skips changes made by shell commands.")
    expect(["yolo.md", "llms-full.txt"], "not a sandbox around your agent.",
           "The first release, YOLO Free, is free.")
    expect(pairs("guides/claude-code-yolo-mode") + ["llms-full.txt"],
           "Standard Auto-Approve", "In Full, a force push can run without asking.")
    expect(pairs("guides/gemini-cli-yolo-mode", "guides/copilot-yolo-mode"),
           "is covered only when started inside the Linux sandbox (x86-64)")
    expect(pairs("financial-services", "guides/ai-coding-agent-spending-limits",
                 "guides/claude-code-managed-settings"), "stand-ins", "a live payment provider")
    for name in pairs("financial-services"):
        check(texts[name].count("a live payment provider") == 4, name,
              "expected live-provider caveats for all four payment claims")
    expect(pairs("about", "provable-guardrails", "financial-services", "enterprise", *sandbox,
                 "guides/claude-code-managed-settings", "guides/agent-permission-rules"), "grade K", "grade T")
    expect(pairs("provable-guardrails") + ["provable-guardrails.html.structured"],
           "An independent proof checker", "from rulebook to proof and from tool call to action")
    expect(pairs("guides", "guides/cursor-yolo-mode") +
           ["agents.md", "llms.txt", "guides/gemini-cli-yolo-mode.html", "guides/copilot-yolo-mode.html"],
           "Grok Build (formerly Cursor) YOLO mode")
    for failure in failures:
        print(failure, file=sys.stderr)
    print(f"{count - len(failures)}/{count} public content checks passed")
    return 1 if failures else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="Root of the transformed public pages")
    try:
        sys.exit(check_content(*snapshot(parser.parse_args().snapshot)))
    except (ValueError, OSError) as error:
        parser.error(str(error))
