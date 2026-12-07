# Every word on the page, the remove page and the share image.
# Each product claim here is taken from the owner's description of the app (work/yolo-facts.md).
HOOK = "YOLO, with Undo."
VALUE = "A Mac menu-bar app that approves your coding agent’s eligible routine actions while you’re away, then shows what it touched, with Undo for edits."
FORM_NOTE = "One confirmation, one email when YOLO opens up. Nothing else."
FACTS = ["Apple silicon Macs, macOS 14 or later", "Private build today", "Free plan"]
SUCCESS_HEADING = "You’re on the list."
SUCCESS_BODY = "We’ll send one email to <span data-email>your address</span> when YOLO opens up. A short confirmation goes out once per address and can take a while to arrive."
SUCCESS_MORE = "<a class=\"ulink\" href=\"/yolo/\">Add another address</a><span class=\"js-only\"><button class=\"ulink\" type=\"button\" data-copy=\"https://www.millenniumresearch.ai/yolo/?utm_source=share\" data-copied=\"Link copied\">Copy the link for a friend</button></span>"
ERROR_INVALID = "That doesn’t look like an email address. Check it and try again."
ERROR_RATE = "Too many attempts right now. Try again later."
ERROR_FAILED = "Something went wrong. Try again in a moment."
STAGE_LABEL = "An illustration of one session while the developer is away. A coding agent asks to run npm test and YOLO approves it. The agent asks to read .env and YOLO blocks it. The turn finishes, YOLO sends the result to a planning chat and delivers the next prompt it writes. The agent then asks to force-push, and YOLO leaves that for the developer. Two hours later the developer is back: YOLO lists the two files the agent edited, each with an Undo button."
DEMO_NOTE = "An illustration with example data, not a screen recording."
# the small control under the illustration: (visible word, name read by screen readers)
DEMO_PAUSE = ("Pause", "Pause the illustration")
DEMO_PLAY = ("Play", "Play the whole illustration")
STEPS = [
  # (label, bold line, sentence, radio aria-label)
  ("Approvals", "Stop babysitting every approval.", "YOLO approves Claude Code’s eligible project edits, commands and pushes. Force pushes, deploys, sudo and more can still need you.", "Approvals: hold the illustration on an approval"),
  ("Credential files", "A leak has no Undo.", "In supported sessions, YOLO blocks access to recognized .env files, SSH private keys, cloud credentials and <span class='nb'>API-key</span> files.", "Credential files: hold the illustration on a blocked credential read"),
  ("Hand-off", "Keep a longer loop moving.", "YOLO sends the result to your planning chat and brings back the next prompt. It pauses when the decision is yours.", "Hand-off: hold the illustration on the hand-off to a planning chat"),
  ("Review and Undo", "See what it did without you.", "YOLO lists the files it saw the agent read or edit. Undo covers edits unchanged since YOLO verified them.", "Review and Undo: hold the illustration on the list of files touched"),
]
SPECS = [
  ("Coding agents", "Claude Code, Codex, Google Antigravity and GitHub Copilot. Coverage varies by agent."),
  ("Free plan", "Routine approvals, credential blocking, activity reports and Undo. No YOLO account needed."),
]
CLOSING_HEADING = "You only live once."
CLOSING_LINE = "Spend less of it clicking Allow."
FAQ = [
  ("Is this YOLO mode?", ["No. YOLO approves only eligible routine actions: for Claude Code, that includes project reads, edits, commands and ordinary Git pushes. Force pushes, deployment, publishing, sudo and work outside the project can still require you."]),
  ("My agent already <span class='nb'>auto-approves.</span> Why this?", ["In supported sessions YOLO blocks recognized credential files and reports the files it saw your agent read or edit, with Undo for edits. It can also carry results to a planning chat (ChatGPT, Claude, Grok or GitHub Copilot Ask, in Chrome or Safari) and bring back the next prompt. And it is one app across Claude Code, Codex, Google Antigravity and GitHub Copilot, though coverage varies by agent."]),
  ("What won’t YOLO do?", ["It won’t approve everything or stop every leak: existing Codex chats, GitHub Copilot, and Antigravity’s terminal commands and extensions keep their own permissions. Undo covers edits unchanged since YOLO verified them, and in Codex only tasks started from YOLO. Claude automation shuts off after 12 hours or when YOLO quits."]),
  ("What leaves my Mac?", ["Activity records and review snapshots stay on your Mac, and today’s private build has no external reporting destination. A <span class='nb'>hand-off</span> sends context to the planning chat you chose, under your own account. YOLO needs no separate model API key."]),
  ("Why a waitlist, and what happens to my email?", ["YOLO is a private build from Millennium Research, with no public download and no date yet. We store your address and the site or link that brought you here. You get one confirmation and one email when YOLO opens up, each with a link to remove your address."]),
]
FOOTER_NOTE = "Private build"
META_TITLE = "YOLO, with Undo. A Mac menu-bar app for coding agents"
META_DESCRIPTION = "A Mac menu-bar app that approves your coding agent’s eligible routine actions and shows what it touched, with Undo for edits. Join the waitlist."
OG_ALT = "YOLO, with Undo. A Mac menu-bar app that approves your coding agent’s eligible routine actions, then shows what it touched. Beside the words, an illustration of the YOLO menu with example data."

# ---- the remove-me page
LEAVE_TITLE = "Leave the YOLO waitlist"
LEAVE_HEADING = "Leave the YOLO waitlist?"
LEAVE_BODY = "Remove this address and you won’t get the email when YOLO opens up, or anything else from this list."
LEAVE_BUTTON = "Remove this address"
LEAVE_FAILED = "That didn’t go through. Try again, or reply to the confirmation email and we’ll remove you by hand."
LEAVE_DONE_HEADING = "You’re off the list."
LEAVE_DONE = "This address is off the YOLO waitlist.<span data-once> You only had to ask once.</span>"
LEAVE_MISSING_HEADING = "This link is incomplete."
LEAVE_MISSING = "Open the link from your confirmation email again, or reply to that email and we’ll remove you by hand."
LEAVE_PLAIN = "Removing your address on this page needs JavaScript. You can also reply to the confirmation email and we’ll remove you by hand."

# ---- the share image: the hook, then this line
OG_LINE = "A Mac menu-bar app that approves your coding agent’s eligible routine actions, then shows what it touched."
