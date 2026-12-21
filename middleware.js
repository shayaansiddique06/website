// Forwards Ploy form messages and visit tracking (/_ploy/...) to the Ploy site.
// Also answers AI agents that ask for Markdown (Accept: text/markdown) on the
// pages that have an agent copy on the Ploy site (home, YOLO, fellowship,
// careers, guides and explainers); people still get the HTML.
// A plain rewrite in vercel.json passes the visitor's Origin header along, and
// Ploy quietly drops form messages whose Origin is not its own address, so this
// forwards the request without it. It also corrects one wrong sentence on the
// Ploy pages listed in COUNT_FIX_PATHS and in the script that draws it on two of
// them (see COUNT_FIXES). Everything else on the site is untouched.
// See https://docs.ploy.ai/custom-domains/behind-your-own-proxy

const PLOY_ORIGIN = "https://my-site-ad5ba772.ploy.build";

// The proof counts that Ploy's copies of these pages state wrongly (website audit,
// 2026-12-21). The company's evidence (Legatus, docs/GUARD_PROVEN_PROMISES.md) is
// 45 rulebook guarantees and 226 clause theorems and facts, each accepted by Lean's
// own checker and five independent ones. 287 and 513 are how many theorems two runs
// checked in all, not how many guarantees or clause theorems there are. The pages
// are written in Ploy, so until they are corrected there, these paths are fetched
// from Ploy here and the one wrong phrase is replaced. Once Ploy's text is right
// the phrase is not found and the page passes through unchanged; then this list,
// the paths below and their matcher entries can go.
const COUNT_FIXES = [
  [
    "the 287 rulebook guarantees and the 513 clause theorems",
    "the 45 rulebook guarantees and the 226 clause theorems and facts",
  ],
];
const COUNT_FIX_PATHS = new Set([
  "/enterprise",
  "/provable-guardrails",
  "/financial-services",
  "/enterprise.md",
  "/provable-guardrails.md",
  "/financial-services.md",
  "/llms-full.txt",
]);
// The two explainers' sentence is drawn by a React island whose script holds its own
// copy of it (hero.QDjx4_X-.js on 2026-12-21). If only the page were corrected, React
// would find the page and the script disagreeing and put the script's text back, so
// the script is corrected too. Its name changes whenever Ploy rebuilds, hence a pattern;
// every other /_ploy_static/ file is left to the rewrite without a fetch here.
const COUNT_FIX_SCRIPT = /^\/_ploy_static\/_astro\/hero\.[\w-]+\.js$/;

export const config = {
  matcher: [
    "/_ploy/:path*",
    "/",
    "/yolo",
    "/yolo/",
    "/fellowship",
    "/fellowship/",
    "/careers/:path*",
    "/guides",
    "/guides/:path*",
    "/about",
    "/enterprise",
    "/financial-services",
    "/provable-guardrails",
    "/enterprise.md",
    "/financial-services.md",
    "/provable-guardrails.md",
    "/llms-full.txt",
    "/_ploy_static/_astro/:path*",
  ],
};

function fixCounts(text) {
  let out = text;
  for (const [wrong, right] of COUNT_FIXES) out = out.split(wrong).join(right);
  return out;
}

// True when the Accept header ranks text/markdown above text/html.
function prefersMarkdown(accept) {
  if (!accept) return false;
  let md = -1;
  let html = -1;
  for (const part of accept.split(",")) {
    const [type, ...params] = part.trim().toLowerCase().split(";");
    const qParam = params.find((p) => p.trim().startsWith("q="));
    const q = qParam ? Number(qParam.trim().slice(2)) : 1;
    if (type === "text/markdown") md = Math.max(md, q);
    if (type === "text/html") html = Math.max(html, q);
  }
  return md > 0 && md > html;
}

// The agent copy of a page: / -> /index.md, /yolo/ -> /yolo.md.
function markdownPathFor(pathname) {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/index.md" : `${trimmed}.md`;
}

async function agentMarkdown(request, url) {
  try {
    const upstream = await fetch(PLOY_ORIGIN + markdownPathFor(url.pathname), {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers: { accept: "text/markdown", "x-forwarded-host": url.host },
      redirect: "manual",
    });
    const type = upstream.headers.get("content-type") || "";
    if (!upstream.ok || !type.includes("text/markdown")) return undefined;
    return new Response(request.method === "HEAD" ? null : fixCounts(await upstream.text()), {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        Vary: "Accept",
        "Cache-Control": "public, max-age=300",
        "X-Robots-Tag": "noindex",
        Link: `<${url.origin}${url.pathname}>; rel="canonical"`,
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return undefined; // the HTML page is served as usual
  }
}

const DROP_REQUEST_HEADERS = ["origin", "host", "connection", "content-length"];
const DROP_RESPONSE_HEADERS = ["content-encoding", "content-length", "transfer-encoding", "connection"];

// A page of COUNT_FIX_PATHS, fetched from Ploy as the vercel.json rewrite would and
// returned with COUNT_FIXES applied. Only a successful text answer is changed; on
// anything else, or if Ploy cannot be reached, nothing is returned and the request
// goes on to the rewrite as before. The encoding is left to the runtime, which
// decodes what it asked for, so the text can be read and changed. Conditional
// headers are dropped both ways: the corrected body is not the one Ploy's validators
// describe, and a 304 would leave a browser on its stored, uncorrected copy.
const DROP_FOR_FIX_REQUEST = ["accept-encoding", "if-none-match", "if-modified-since"];
const DROP_FOR_FIX_RESPONSE = ["etag", "last-modified"];

async function fixedFromPloy(request, url) {
  try {
    const headers = new Headers(request.headers);
    for (const name of [...DROP_REQUEST_HEADERS, ...DROP_FOR_FIX_REQUEST]) headers.delete(name);
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", "https");
    const upstream = await fetch(PLOY_ORIGIN + url.pathname + url.search, {
      method: request.method,
      headers,
      redirect: "manual",
    });
    const type = upstream.headers.get("content-type") || "";
    if (upstream.status !== 200 || !type.startsWith("text/")) return undefined;
    const responseHeaders = new Headers(upstream.headers);
    for (const name of [...DROP_RESPONSE_HEADERS, ...DROP_FOR_FIX_RESPONSE]) responseHeaders.delete(name);
    const body = request.method === "HEAD" ? null : fixCounts(await upstream.text());
    return new Response(body, { status: 200, headers: responseHeaders });
  } catch {
    return undefined;
  }
}

export default async function middleware(request) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/_ploy_static/")) {
    const isRead = request.method === "GET" || request.method === "HEAD";
    return isRead && COUNT_FIX_SCRIPT.test(url.pathname) ? fixedFromPloy(request, url) : undefined;
  }
  if (!url.pathname.startsWith("/_ploy/")) {
    // Pages: an agent asking for Markdown is answered here, and the pages of
    // COUNT_FIX_PATHS are corrected. Returning nothing lets the request continue
    // to the HTML page (or the vercel.json rewrite).
    const isRead = request.method === "GET" || request.method === "HEAD";
    if (!isRead) return undefined;
    const isFile = /\.(md|txt)$/.test(url.pathname);
    if (!isFile && prefersMarkdown(request.headers.get("accept") || "")) {
      const answer = await agentMarkdown(request, url);
      if (answer) return answer;
    }
    if (COUNT_FIX_PATHS.has(url.pathname)) return fixedFromPloy(request, url);
    return undefined;
  }
  const headers = new Headers(request.headers);
  for (const name of DROP_REQUEST_HEADERS) headers.delete(name);

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetch(PLOY_ORIGIN + url.pathname + url.search, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: "manual",
  });

  const responseHeaders = new Headers(upstream.headers);
  for (const name of DROP_RESPONSE_HEADERS) responseHeaders.delete(name);
  const location = responseHeaders.get("location");
  if (location && location.startsWith(PLOY_ORIGIN)) {
    responseHeaders.set("location", location.slice(PLOY_ORIGIN.length) || "/");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
