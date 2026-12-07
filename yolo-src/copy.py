# Every word on the page, the remove page and the share image.
# Each product claim here is taken from the owner's description of the app (work/yolo-facts.md).
HOOK = "YOLO, with Undo."
VALUE = "<strong>Spend less time clicking Allow.</strong> Step away while your coding agent works. Come back to the edits it made, the requests YOLO blocked, and the decisions that need you."
REQUIREMENTS = "Apple silicon · macOS 14 or later"
SUCCESS_HEADING = "You’re on the list."
SUCCESS_BODY = "We’ll send one email to <span data-email>your address</span> when YOLO opens up."
SUCCESS_MORE = "<a class=\"ulink\" href=\"/yolo/\">Add another address</a><span class=\"js-only\"><button class=\"ulink\" type=\"button\" data-copy=\"https://www.millenniumresearch.ai/yolo/?utm_source=share\" data-copied=\"Link copied\">Copy the link for a friend</button></span>"
ERROR_INVALID = "That doesn’t look like an email address. Check it and try again."
ERROR_RATE = "Too many attempts right now. Try again later."
ERROR_FAILED = "Something went wrong. Try again in a moment."
STAGE_LABEL = "An illustration of one session while the developer is away. A coding agent asks to run npm test and YOLO approves it. The agent asks to read .env and YOLO blocks it. The turn finishes, YOLO sends the result to a planning chat and brings the next prompt back to the same Claude chat. The agent then asks to force-push, and YOLO leaves that for the developer. Two hours later the developer is back: YOLO lists the two files the agent edited, each with an Undo button."
DEMO_NOTE = "An illustration with example data, not a screen recording."
# the small control under the illustration: (visible word, name read by screen readers)
DEMO_PAUSE = ("Pause", "Pause the illustration")
DEMO_PLAY = ("Play", "Play the whole illustration")
STEPS = [
  # (label, bold line, sentence, radio aria-label)
  ("Approvals", "Let routine work through.", "Connect Claude Code to approve project reads, edits, tests and ordinary pushes for up to 12 hours. A force push still needs you. No YOLO account needed.", "Approvals: show a routine command being approved"),
  ("Key protection", "Keep your keys out of the chat.", "YOLO blocks recognized .env files, SSH keys and cloud credentials in supported sessions. See how often it stepped in and which task made the request.", "Key protection: show a blocked credential read"),
  ("Chat handoff", "Send the next prompt back to the same chat.", "Claude finishes the fix. ChatGPT suggests a test. YOLO brings it back to the same Claude chat. Pick ChatGPT, Claude, Grok or Copilot as your planner, or give YOLO your own steps.", "Chat handoff: follow a result out and the next prompt back"),
  ("Review and Undo", "See what changed while you were away.", "Review the files YOLO saw your agent read or edit. Undo a verified edit while the file still matches what the agent left behind.", "Review and Undo: show the two edited files"),
]
SPENDING_TITLE = "Set a budget before you step away."
SPENDING_BODY = "See monthly spend for the accounts you connect, including OpenAI, Anthropic and Runpod. Choose when to get a warning and when YOLO should pause new agent turns."
SCANNER_TITLE = "Catch a risky skill before you install it."
SCANNER_BODY = "Browse a public repo on GitHub with Skill Check on. If a supported skill file contains a suspicious instruction, YOLO flags the line. Clean scans stay quiet. Installed skills are checked again when they change."
CLOSING_HEADING = "You only live once."
CLOSING_LINE = "Spend less of it clicking Allow."
META_TITLE = "YOLO, with Undo. A Mac menu-bar app for coding agents"
META_DESCRIPTION = "Let your coding agent work while you’re away. Review its edits, protect your keys, check GitHub skills and set a budget in YOLO for Mac. Join the waitlist."
OG_ALT = "YOLO, with Undo. Spend less time clicking Allow. Come back to a record of what your coding agent changed. Beside the words, an example session in the YOLO menu."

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
OG_LINE = "Spend less time clicking Allow. Come back to a record of what your coding agent changed."
