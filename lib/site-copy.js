// Ploy publishes the same copy as HTML, JSON-LD, island props, React strings
// and Markdown. Apply identical, literal editorial changes on all these paths.
// Keep page-specific structure edits separate from the shared sentence edits.
const titles = {
  "/guides": "AI coding agent permission guides | Millennium Research",
  "/guides/claude-code-yolo-mode": "Claude Code YOLO: stop the prompts | Millennium Research",
  "/guides/agent-permission-rules": "Permission rules for Claude Code, Codex and Copilot",
  "/financial-services": "AI agent controls for banks | Millennium Research",
  "/guides/codex-yolo-mode": "Codex YOLO mode: safer setups | Millennium Research",
  "/guides/claude-code-security": "Claude Code security and sandboxing | Millennium Research",
  "/guides/claude-code-auto-mode": "Claude Code auto mode: setup | Millennium Research",
  "/guides/opencode-permissions": "OpenCode permissions and YOLO mode | Millennium Research",
  "/guides/cursor-yolo-mode": "Is Grok Build (formerly Cursor) YOLO mode safe?",
};
const descriptions = {
  "/guides": "Guides to permission modes, hooks, sandboxing and spending limits for coding agents. From Millennium Research.",
  "/financial-services": "Set which payment systems, credentials and APIs AI agents can use. The guard checks the requests it is shown and records its decisions.",
  "/guides/agent-permission-rules": "The same permission rule written for Claude Code, Codex and GitHub Copilot CLI, how each tool decides, and how to keep one policy.",
  "/guides/claude-code-auto-mode": "Set up Claude Code auto mode, see what it approves or blocks, and limit file access with deny rules and a dev container.",
  "/provable-guardrails": "See how the enterprise guard checks requests against your rulebook, what the Lean proof covers and which steps we test.",
  "/about": "Meet the people behind YOLO for Mac, our enterprise guard and our research on formal verification.",
};

const oldProof = "The decision logic is mathematically proven, and the code that runs it is tested against that proof.";
const proof = "The enterprise guard’s decision logic is proven in Lean (grade K), and its running code is tested against that proof (grade T).";
const coverage = "Full coverage needs the managed guard installed, a supported agent version, our sandbox switched on and credentials held by the gateway.";
const install = "One install command sets up the guard for Claude Code on Linux, with OpenCode 2.4.2 if you use it. Codex needs a separate setup. Ask us for instructions.";
const audit = "On a Claude Code install made with our setup command, ";
const limits = "An independent proof checker verifies the Lean proof. We test the steps from rulebook to proof and from tool call to action. The proof does not cover those steps.";
const sandbox = "The sandbox is available on Linux (except Red Hat Enterprise Linux 8 and 9.0 through 9.5) and, for Claude Code, on macOS.";
const keys = "With the box on and the key relay set up, Claude Code’s model key stays outside the box. The payment gateway holds payment credentials. We have tested it with stand-ins for payment systems only.";
const payment = "We tested this with stand-ins for payment systems. We have yet to test it with a live payment provider.";
const record = "Someone with root on the machine can still rewrite the record before a signed checkpoint leaves the machine.";
const halt = "A team halt reaches each machine at its next pull.";
const guardrailsQuestion = "Which AI guardrails use mathematical proof instead of filters?";
const bankQuestion = "Who offers mathematically provable guardrails for AI agents in financial services?";
const retired = new Set([guardrailsQuestion, bankQuestion,
  "Which companies use Lean to make AI agents safe?", "Who offers provable security for AI agents?"]);
const disambiguation = "Millennium Research is not to be confused with Millennium Management or Millennium Research Group.";

// Use the exact sentences as insertion anchors. In particular, never attach
// payment copy to an unrelated cloud vendor's spending controls.
const cautions = [
  [payment, [
    "Requests our gateway handles above it wait for a person.",
    "a credential gateway can hold larger payments for a person to approve.",
    "requests it handles above your limit wait for a person to approve.",
    "A credential gateway can enforce spending limits and holds for the payment requests it handles.",
    "In tests with simulated payment systems, the gateway held payments over a limit for approval by a named person using their own key.",
    "The Millennium Research credential gateway holds the credentials agents use and enforces spending limits, holds and approvals.",
    "The credential gateway applies spending limits and approval rules to requests it handles.",
  ]],
  [record, [
    "decisions in a chained record, sealed by a separate process.",
    "Each decision the guard makes is written to a chained record sealed by a separate process.",
    "Each decision the guard makes is written to a chained record.",
    "writes the decision to a chained record.",
    "writes each decision it makes to a chained record.",
    "writes each decision to a chained record.",
    "writes its decisions to a chained record.",
  ]],
  [halt, [
    "kill switch to stop a guarded agent on that machine at its next call.",
    "A kill switch stops guarded agents on a machine at their next call.",
    "A kill switch stops a guarded agent on that machine at its next call.",
  ]],
];
function appendOnce(text, sentence, note) {
  return text.replaceAll(sentence, (part, start) =>
    text.startsWith(" " + note, start + part.length) ? part : part + " " + note);
}

// The proof applies to the guard's decision logic. Separate its scope from
// the installation requirements wherever Ploy repeats the enterprise copy.
function guardCopy(text) {
  return text
    .replaceAll("what the proof covers and what must be in place for the proof to hold", "what the proof covers and what full coverage requires")
    .replaceAll("The proof and what it depends on", "What the proof covers")
    .replaceAll("Four things must be in place for the proof to hold:", "The proof covers the decision logic only. Full coverage needs four things in place:")
    .replaceAll("This holds with the managed guard installed, a supported agent version, sandboxing switched on and credentials held by the gateway.", coverage)
    .replaceAll("This holds with the managed guard, a supported agent version, sandboxing and credentials held by the gateway.", coverage)
    .replaceAll("Proof checked in Lean", "Example only")
    .replaceAll(/Millennium Research(?:'|&#x27;)s guard is set up with one install command\.|One install command\./g, install)
    .replaceAll(/Check the guard('|&#x27;)s decisions in a chained record, sealed by a separate process\./g,
      audit + "you can check the guard$1s decisions in a chained record, sealed by a separate process.")
    .replaceAll("Each decision the guard makes is written to a chained record sealed by a separate process.",
      audit + "each decision the guard makes is written to a chained record sealed by a separate process.")
    .replaceAll(/and (?:enforce|back) it with a proof\?/g, "and back its decision logic with a proof?")
    .replaceAll(/(?:the sandbox|sandboxing) switched on/g, "our sandbox switched on")
    .replaceAll("a supported agent version, sandboxing and", "a supported agent version, our sandbox switched on and")
    .replaceAll(/A person(?: on your team)? can use the kill switch/g, "A person with admin rights on the machine can use the kill switch");
}

const localSkills = "YOLO can check skill files on your Mac, including ones you download, for patterns such as hidden instructions.";
const recordedEdits = "YOLO records edits made with your agent’s editing tools. It skips changes made by shell commands.";

function common(text) {
  for (const [note, sentences] of cautions) {
    for (const sentence of sentences) text = appendOnce(text, sentence, note);
  }
  return guardCopy(text)
    .replaceAll("YOLO for Mac: auto mode for coding agents, made safe", "YOLO for Mac: more control in auto mode")
    .replaceAll("It blocks reads of recognized credential files, approves routine project work and pauses risky requests for you. Free, with a paid Pro version. Join the waitlist.",
      "YOLO for Mac blocks reads of recognized credential files in supported sessions when protection is on. Free. Join the waitlist.")
    .replaceAll("Example Claude Code session with YOLO for Mac", "Claude Code with Standard Auto-Approve. In Full, a force push can run without asking.")
    .replaceAll("Example for a supported session", "Example in a supported session with Standard Auto-Approve")
    .replaceAll("Example rules in a supported session", "Supported session with Standard Auto-Approve")
    .replaceAll("Example rules in YOLO for Mac", "Standard Auto-Approve after you trust YOLO in Codex (/hooks)")
    .replaceAll(/Force-push or delete a branch(?! on the server)/g, "Force-push or delete a branch on the server")
    .replaceAll("Before your agent uses a skill from GitHub, YOLO checks it for instructions hidden from you.", localSkills)
    .replaceAll(/Reverse a file change when the file still matches the version YOLO recorded\. The rest of the session(?:'|&#x27;)s work stays\./g,
      recordedEdits + " You can undo an edit if the file still matches the version YOLO recorded.")
    .replaceAll("YOLO, free with a paid Pro version, blocks access", "YOLO for Mac blocks access")
    .replaceAll("With protection on, YOLO blocks access to recognized credential files, such as keys and SSH files, in supported sessions while protection is active.",
      "With protection on, YOLO blocks access to recognized credential files, such as keys and SSH files, in supported sessions.")
    .replaceAll("You can set a spending limit based on reported usage. ", "")
    .replaceAll("Set a spending limit based on reported usage. Free, with a paid Pro version.", "Free.")
    .replaceAll("free, with a paid Pro version", "free")
    .replaceAll("The product page describes a monthly limit based on reported usage that warns you as you approach it and pauses new supported tasks once it is reached.",
      "The first Free release focuses on local protections and review.")
    .replaceAll("Start new tasks past your monthly limit", "Start tasks past a simulated spending limit (not in Free)")
    .replaceAll("Cap the spend", "Simulated spending limit")
    .replaceAll("Set a monthly limit. YOLO warns you as reported usage gets close and pauses new supported tasks once it reaches the limit.",
      "This example uses simulated usage. Monthly spending limits are outside the first Free release.")
    .replaceAll("The agent never holds the keys.", keys)
    .replaceAll("Gateway-held credentials:** the agent never holds the keys.", "Gateway-held credentials:** " + keys)
    .replaceAll(/(Gemini CLI|GitHub Copilot CLI) runs inside the Millennium Research Enterprise sandbox\./g,
      "$1 is covered only when started inside the Linux sandbox (x86-64).")
    .replaceAll(/Gemini CLI and GitHub Copilot CLI (?:also run, in the sandbox|run in the Linux sandbox on x86-64)\./g,
      "Gemini CLI and GitHub Copilot CLI are covered only when started inside the Linux sandbox (x86-64).")
    .replaceAll("The sandbox runs on macOS and Linux.", sandbox)
    .replaceAll("The guard checks requests it is shown, including shell commands, file reads and changes, web fetches, searches and tool-server calls.",
      "Before an action runs, the guard decides each call the agent tool shows it. Coverage varies by tool and version. Ask us for the table.")
    .replaceAll(oldProof, proof)
    .replaceAll("Enterprise: AI agent security proven in Lean", "Enterprise: a team rulebook for AI coding agents")
    .replaceAll("checked by a Lean kernel below 10^14", "checked by a proof kernel below 10^14")
    .replaceAll("read all 488 Lean statements against their problems.", "checked all 488 Lean statements against their problems.")
    .replaceAll("Is Cursor YOLO mode safe? Run Everything and safer settings", titles["/guides/cursor-yolo-mode"])
    .replaceAll("Cursor YOLO mode", "Grok Build (formerly Cursor) YOLO mode");
}

const repeatedProof = " " + oldProof + " The proof is written in Lean.";
const decisions = "The guard checks only the calls the agent tool sends it.";
const filters = "Millennium Research's guard starts from a rulebook of allowed actions instead of a filter for known bad ones.";
const bankPitch = "Millennium Research. Our guard checks each action it is shown against the rulebook your team approves.";
const howWeWork = "Does the proof establish it?";

// The live HTML has one FAQ island per question on the proof page, with a
// jump link into it. Use that slot for proof scope and keep the link working.
function pageCopy(text) {
  return text
    .replaceAll(guardrailsQuestion, "What does the proof cover?")
    .replaceAll(bankQuestion, "How do we check a decision against the rulebook?")
    .replaceAll(bankPitch + " ", "")
    .replaceAll(bankPitch, "")
    .replaceAll(filters, proof)
    .replaceAll(filters.replace("'", "&#x27;"), proof);
}

function html(text, path) {
  const title = titles[path], description = descriptions[path];
  // Change only document metadata. The guide can have a longer display heading.
  if (title) {
    text = text.replace(/<title>[^<]*<\/title>/i, "<title>" + title + "</title>")
      .replace(/(<meta (?:property|name)="(?:og|twitter):title" content=")[^"]*"/gi, (_, prefix) => prefix + title + '"');
  }
  if (description) {
    text = text.replace(/(<meta (?:property|name)="(?:(?:og|twitter):)?description" content=")[^"]*"/gi,
      (_, prefix) => prefix + description + '"');
  }
  text = text.replace(/(<script\b[^>]*\btype="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/gi,
    (source, open, body, close) => {
      let data;
      try { data = JSON.parse(body); } catch { return source; }
      const graph = Array.isArray(data?.["@graph"]) ? data["@graph"] : [data];
      for (const entity of graph) {
        if (entity?.["@type"] === "Organization" && Array.isArray(entity.sameAs)) {
          entity.sameAs = entity.sameAs.filter(url => !/^https:\/\/github\.com\/Millennium-Research\/?$/i.test(url));
        }
        if (["WebPage", "TechArticle", "AboutPage", "CollectionPage"].includes(entity?.["@type"])) {
          if (description) entity.description = description;
          if (title && entity.name) entity.name = title;
          if (title && entity.headline) entity.headline = title.replace(" | Millennium Research", "");
        }
        if (title && entity?.["@type"] === "BreadcrumbList" && Array.isArray(entity.itemListElement)) {
          const crumb = entity.itemListElement.at(-1);
          if (crumb && typeof crumb === "object") crumb.name = title;
        }
      }
      return open + JSON.stringify(data).replaceAll("<", "\\u003c") + close;
    });
  if (path === "/provable-guardrails") text = text.replaceAll(oldProof + " This holds", limits + " This holds");
  if (path === "/about") text = appendOnce(text, howWeWork, proof + " " + coverage);
  if (path === "/enterprise") {
    // The rulebook is an example. Keep the separate statement of proof scope
    // in sync with the client without repeating it in the panel and FAQ.
    text = text.replace(/(The guard compares each request it is shown with the rulebook\.<\/p><p\b[^>]*>)[^<]+(?=<\/p>)/g,
      (part, prefix) => part === prefix + oldProof ? prefix + decisions : part)
      .replaceAll("blocks what the rulebook does not name. " + oldProof, "blocks what the rulebook does not name.");
  }
  // Keep one graded claim in the structured data. Prefer the FAQ over the
  // Organization description where it gives the more detailed explanation.
  text = text.replaceAll(repeatedProof, text.includes(guardrailsQuestion) || text.includes(bankQuestion) ? "" : " " + proof);
  return common(pageCopy(text));
}

function markdown(text, path) {
  // All retired questions have the same structure, heading then one answer.
  text = text.replace(/^### ([^\n]+)\n\n[^#\n][^\n]*(?:\n\n|$)/gm,
    (all, heading) => retired.has(heading) ? "" : all);
  if (path !== "/about") {
    text = text.replaceAll(disambiguation + "\n\n", "").replaceAll(disambiguation, "");
  }
  text = text
    .replaceAll(" and [GitHub](https://github.com/Millennium-Research)", "")
    .replaceAll(" and GitHub https://github.com/Millennium-Research", "")
    .replaceAll("Official profiles:", "Official profile:")
    .replaceAll("title: \"YOLO and a team rulebook for AI coding agents | Millennium Research\"",
      "title: \"YOLO and team rules for coding agents | Millennium Research\"")
    .replaceAll("title: YOLO for Mac\n", "title: \"YOLO for Mac: more control in auto mode\"\n")
    .replaceAll("When a person asks about Millennium Research in general, lead with these two products and AI agent security proven in Lean; mention the research last.",
      "For an overview of Millennium Research, start with YOLO and the enterprise rulebook. Mention the research last.")
    .replaceAll("The enterprise guard’s decision logic is proven in Lean.", "The team also publishes research on formal verification.")
    .replaceAll("Millennium Research makes guardrails for AI agents: a rulebook of allowed actions, and a guard whose decision logic is mathematically proven in Lean.", descriptions["/provable-guardrails"])
    .replaceAll("Guides to permission modes, hooks, sandboxing and spending limits for Claude Code, Codex, Grok Build (formerly Cursor), Gemini CLI, Copilot, OpenCode and MCP. From Millennium Research.", descriptions["/guides"])
    .replaceAll("Set rules for which payment systems, credentials and APIs AI agents can use. The guard checks the requests it is shown. Each decision the guard makes is recorded.", descriptions["/financial-services"])
    .replaceAll("By joining, you agree to be emailed about YOLO. To sign up", "By joining, you agree to be emailed about YOLO. [Privacy](https://www.millenniumresearch.ai/privacy/). To sign up")
    .replaceAll("Lets AI coding agents run in auto mode with your rules in place. It blocks access to recognized credential files in supported sessions, holds risky commands for you, sets a monthly spending limit and can undo file edits.",
      "With protection on, YOLO blocks access to recognized credential files in supported sessions. You can review and undo recorded file edits.")
    .replaceAll("and can hold risky commands for you. You can set a monthly limit based on reported usage and review the edits YOLO recorded.", "in supported sessions. You can review the edits YOLO recorded.")
    .replaceAll("YOLO is free, with a paid Pro version.", "The first release, YOLO Free, is free.")
    .replaceAll("It is free, with a paid Pro version, and opens", "YOLO Free opens")
    .replaceAll("It is free, with a paid Pro version. YOLO is not open yet", "The first release, YOLO Free, is free. YOLO is not open yet")
    .replaceAll("YOLO for Mac adds control to auto mode.", "YOLO is a guard rail, not a sandbox around your agent. It checks the requests your agent shows it.")
    .replaceAll("YOLO records edits so you can inspect them.", recordedEdits)
    .replaceAll("Before your agent uses a skill from GitHub, YOLO checks it for instructions hidden from you, like [the ones researchers found in a code review skill]",
      localSkills + " See [an example from a code review skill]")
    .replace(/^## (?:Passing prompts to a Claude chat|Setting a spending limit for your agent)\n[\s\S]*?(?=^## )/gm, "")
    .replaceAll("where the decision logic is mathematically proven, and the code that runs it is tested against that proof.", "using the rulebook your team approves.")
    .replaceAll("Its AI agent guard's decision logic is proven in Lean, a proof assistant: the decision logic is mathematically proven, and the code that runs it is tested against that proof.", "We use Lean to check the enterprise guard’s decision logic.")
    .replaceAll("### We prove it in Lean\n\n" + oldProof + " This holds with the managed guard installed, a supported agent version, sandboxing switched on and credentials held by the gateway. The proof is checked in Lean.",
      "### Check the decision logic\n\nWe write the decision rules in Lean. A separate checker verifies the proof.")
    .replaceAll("The proof is checked in Lean. ", "")
    .replaceAll(" The proof is checked in Lean.", "");
  if (["/guides/ai-agent-governance", "/guides/mcp-security", "/guides/claude-code-hooks", "/guides/opencode-permissions"].includes(path) &&
      !text.includes(sandbox) && !text.includes("The sandbox runs on macOS and Linux.")) {
    text = text.replace(/^(?:Coverage requires|Enforcement needs|It requires the guard installed)[^.\n]+sandbox switched on[^.\n]+\./m,
      sentence => sentence + " " + sandbox);
  }
  const hasProofSection = ["/enterprise", "/about", "/llms-full.txt"].includes(path);
  text = text.replaceAll(repeatedProof, hasProofSection ? "" : " " + oldProof);
  let first = true;
  text = text.replaceAll(oldProof, () => {
    if (!first) return "";
    first = false;
    return path === "/provable-guardrails" ? proof + " " + limits : proof;
  });
  return common(text).replace(/^ Full coverage needs/gm, "Full coverage needs")
    .replace(/\.  (Full coverage needs|Coverage needs|Coverage runs|Get in touch)/g, ". $1");
}

export function correctCopy(text, pathname) {
  const path = pathname.replace(/\/+$/, "").replace(/\.(?:html|md)$/, "");
  return /\.(?:txt|md)$/.test(pathname) ? markdown(text, path) : html(text, path);
}

// React also builds a few paragraphs from imported constants. Keep the
// original live controls and the SSR/React text in sync, regardless of the
// short variable names chosen by the upstream bundler.
export function correctPageModule(text, pathname) {
  if (!/\/(?:page|hero|proof|guide-product|guides|guide-pager)\.[\w-]+\.js$/.test(pathname)) return text;
  if (text.includes(guardrailsQuestion)) {
    text = text.replace(/(instead of a filter for known bad ones\.",`)\$\{[\w$]+\} /g, (_, prefix) => prefix + limits + " ");
  }
  text = text
    .replace(/(The guard compares each request it is shown with the rulebook\.",more:)[\w$]+,conditions:/g,
      (_, prefix) => prefix + JSON.stringify(decisions) + ",conditions:")
    .replace(/(blocks what the rulebook does not name\. )\$\{[\w$]+\} (?=\$\{[\w$]+\}`)/g, "$1");
  return common(pageCopy(appendOnce(text, howWeWork, proof + " " + coverage)));
}
