// Forwards Ploy form messages and visit tracking (/_ploy/...) to the Ploy site.
// Also answers AI agents that ask for Markdown (Accept: text/markdown) on the
// pages that have an agent copy on the Ploy site (home, YOLO, fellowship,
// careers, guides and explainers); people still get the HTML.
// A plain rewrite in vercel.json passes the visitor's Origin header along, and
// Ploy quietly drops form messages whose Origin is not its own address, so this
// forwards the request without it. Everything else on the site is untouched.
// See https://docs.ploy.ai/custom-domains/behind-your-own-proxy

const PLOY_ORIGIN = "https://my-site-ad5ba772.ploy.build";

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
    "/financial-services",
    "/provable-guardrails",
  ],
};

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
    return new Response(request.method === "HEAD" ? null : await upstream.text(), {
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

export default async function middleware(request) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/_ploy/")) {
    // Pages: only an agent asking for Markdown is answered here. Returning
    // nothing lets the request continue to the HTML page.
    const isRead = request.method === "GET" || request.method === "HEAD";
    if (!isRead || !prefersMarkdown(request.headers.get("accept") || "")) return undefined;
    return agentMarkdown(request, url);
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
