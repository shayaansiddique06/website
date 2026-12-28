# Every word on the page, the remove page and the share image.
# Each product claim here is taken from the owner's description of the app (work/yolo-facts.md).
PRODUCT_NAME = "YOLO"
TAGLINE = "You only live once. Don’t spend it blindly clicking “Approve.”"
VALUE = "With supported sessions, YOLO can approve tests, block recognized credential reads and hold a force push for you."
REQUIREMENTS = "Apple silicon · macOS 14 or later"
# The line under the name in the hero (the owner, 2026-12-11), the same words as the link preview's title.
HERO_LINE = "More control in auto mode"
# Under it, the thing the ads promise, so the first screen of a phone says it too. The same claim, with the
# same limits, as SESSION_LEAD and the key protection step below.
HERO_PROMISE = "With protection on, YOLO for Mac blocks Claude Code from reading recognized key files in supported sessions."
# One plain sentence on what YOLO does. It opens the section below the hero (the owner, 2026-12-21).
SESSION_LEAD = "With protection on, YOLO blocks recognized credential files, such as keys and SSH files, in supported sessions. You can set a limit based on reported usage."
# Two quiet ways from this page to Enterprise (the owner, 2026-12-25): one under the demo, one once an
# address is saved. YOLO stays a product for one developer, so neither line offers YOLO for teams.
TEAM_NOTE = "Running coding agents across a team? <a class=\"ulink\" href=\"/enterprise\">See how a shared rulebook works.</a>"
JOINED_TEAM_NOTE = "Use coding agents at work? <a class=\"ulink\" href=\"/enterprise\">See Enterprise.</a>"
# The price model: no Pro price or opening date yet, so state neither.
PRICE_NOTE = "Free, with a paid Pro version"
SUCCESS_HEADING = "You’re on the list."
SUCCESS_BODY = "We’ll send you one more email when YOLO opens up."
SUCCESS_MORE = "<a class=\"ulink\" href=\"{again}\" data-add-another>Add another address</a><span class=\"js-only\"><button class=\"ulink\" type=\"button\" data-copy=\"https://www.millenniumresearch.ai/yolo/?utm_source=share\" data-copied=\"Link copied\">Copy the link for a friend</button></span>"
ERROR_INVALID = "Check your email address for typos, including the part after @, and try again."
ERROR_RATE = "Too many attempts right now. Try again later."
ERROR_FAILED = "Something went wrong. Try again in a moment."
STAGE_LABEL = "An illustration of one session while the developer is away. A coding agent asks to run npm test and YOLO approves it. The agent asks to read .env and YOLO blocks it. The task finishes, YOLO sends the result to a planning chat and brings the next prompt back to the same Claude chat. The agent then asks to force-push, and YOLO leaves that for the developer. Two hours later the developer is back: YOLO lists the two files the agent edited, each with an Undo button."
DEMO_OVERVIEW = "Whole session"
STEPS = [
  # (label, bold line, sentence, radio aria-label)
  ("Approvals", "Run the project tests.", "With routine approvals on, YOLO lets Claude run npm test in this project.", "Approvals: show a routine command being approved"),
  ("Key protection", "Block the credential read.", "Claude asks to open .env. YOLO blocks it and records the request. YOLO blocks access to recognized credential files in supported sessions while protection is active.", "Key protection: show a blocked credential read"),
  ("Chat handoff", "Keep the work in one chat.", "The planner suggests a retry test. YOLO returns that prompt to the Claude chat you paired. You choose which chats can exchange replies.", "Chat handoff: follow a result out and the next prompt back"),
  ("Review and Undo", "See the edits YOLO recorded", "Inspect the two files Claude edited. Undo an edit if the file still matches the version YOLO recorded.", "Review and Undo: show the two edited files"),
]
SPENDING_TITLE = "Set a spending limit for your agent"
SCANNER_TITLE = "Spot hidden instructions in a skill"
UNDO_TITLE = "Reverse file edits"
CLOSING_HEADING = "Keep control of your code."
CLOSING_LINE = "Join the YOLO for Mac waitlist."
META_TITLE = "YOLO · More control in auto mode"
META_DESCRIPTION = "YOLO for Mac gives you more control over supported coding agents in auto mode. It blocks reads of recognized credential files, approves routine project work and pauses risky requests for you. Free, with a paid Pro version. Join the waitlist."
OG_ALT = "YOLO. More control in auto mode. In an agent's session, reads of a private SSH key, an .env file and cloud credentials are blocked, the tests and a commit are approved, and a force push waits for you."

# ---- the remove-me page
# The one optional question, shown only once the address is saved. The agents are in alphabetical
# order; the short names are what is stored (AGENT_ANSWERS in supabase/functions/waitlist/index.ts).
ASK_QUESTION = "Which coding agent do you use most?"
ASK_NOTE = "Optional. It tells us what people use, not what YOLO supports."
ASK_CHOICES = [("claude-code", "Claude Code"), ("codex", "Codex"), ("gemini-cli", "Gemini CLI"),
               ("github-copilot", "GitHub Copilot"), ("grok-build", "Grok Build (was Cursor)"),
               ("opencode", "OpenCode"), ("other", "Another agent"), ("none", "None yet")]
ASK_SKIP = "Skip"
ASK_THANKS = "Thanks for telling us."
ASK_FAILED = "That didn’t save. You’re still on the list."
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
