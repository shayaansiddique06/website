// Forwards Ploy form messages and visit tracking (/_ploy/...) to the Ploy site.
// Also answers AI agents that ask for Markdown (Accept: text/markdown) on the
// pages that have an agent copy on the Ploy site (home, YOLO, fellowship,
// careers, guides and explainers); people still get the HTML.
// A plain rewrite in vercel.json passes the visitor's Origin header along, and
// Ploy quietly drops form messages whose Origin is not its own address, so this
// forwards the request without it, and keeps the privacy choice consistent.
// See https://docs.ploy.ai/custom-domains/behind-your-own-proxy

import { correctCopy, correctPageModule } from "./lib/site-copy.js";
import { REVISION, layoutDocument, layoutModule, layoutPage, originalModule } from "./lib/site-layout.js";

const PLOY_ORIGIN = "https://my-site-ad5ba772.ploy.build";
const PAGE_CLIENT = "MillenniumResearch-Site/1.0 (+https://www.millenniumresearch.ai/)";

export const config = {
  matcher: [
    "/_ploy/:path*",
    "/api/mr-inbound",
    "/_p/:path*",
    "/_ploy_static/:path*",
    "/site/privacy-region.js",
    "/index.md",
    "/enterprise.md",
    "/contact.md",
    "/about.md",
    "/financial-services.md",
    "/provable-guardrails.md",
    "/guides.md",
    "/yolo.md",
    "/fellowship.md",
    "/careers.md",
    "/agents.md",
    "/auth.md",
    "/llms.txt",
    "/llms-full.txt",
    "/",
    "/yolo",
    "/yolo/",
    "/yolo/index.html",
    "/software/yolo/:path*",
    "/enterprise/:path*",
    "/contact/:path*",
    "/fellowship",
    "/fellowship/",
    "/careers/:path*",
    "/guides",
    "/guides/:path*",
    "/about/:path*",
    "/financial-services/:path*",
    "/provable-guardrails/:path*",
    "/research",
    "/research/",
    "/research/index.html",
    "/lab",
    "/lab/",
    "/lab/index.html",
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

const TEXT_PATH = /^\/(?:(?:index|enterprise|contact|about|financial-services|provable-guardrails|guides|yolo|fellowship|careers|agents|auth|(?:guides|careers)\/[a-z0-9-]+)\.md|llms(?:-full)?\.txt)$/;

// Use an allowlist in both directions. No visitor identity, query parameters,
// cookies or conditional cache validators are needed for public documents.
async function agentMarkdown(request, url, path, direct) {
  const plain = path.endsWith(".txt");
  try {
    const upstream = await fetch(PLOY_ORIGIN + path, {
      headers: { accept: plain ? "text/plain" : "text/markdown", "user-agent": PAGE_CLIENT },
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
    });
    const type = upstream.headers.get("content-type") || "";
    if (!upstream.ok || !/^text\/(?:plain|markdown)\b/i.test(type)) {
      if (!direct) return undefined;
      return new Response(null, {status: upstream.status === 404 ? 404 : 502, headers: {"Cache-Control": "no-store"}});
    }
    const content = layoutDocument(correctCopy(await upstream.text(), path), path);
    const canonical = path === "/index.md" ? "/" : path.replace(/\.md$/, "").replace(/^\/(?:yolo|fellowship|careers\/[^/]+)$/, "$&/");
    return new Response(request.method === "HEAD" ? null : content, {
      status: 200,
      headers: {
        "Content-Type": plain ? "text/plain; charset=utf-8" : "text/markdown; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        Vary: "Accept",
        "Cache-Control": "public, max-age=300",
        ...(!plain && !["/auth.md", "/agents.md"].includes(path) ? {
          "X-Robots-Tag": "noindex",
          Link: "<" + url.origin + canonical + '>; rel="canonical"',
        } : {}),
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return direct ? new Response(null, {status: 503, headers: {"Cache-Control": "no-store"}}) : undefined;
  }
}

const DROP_REQUEST_HEADERS = new Set([
  "origin", "host", "connection", "content-length", "cookie", "authorization",
  "proxy-authorization", "forwarded", "true-client-ip", "cf-connecting-ip",
  "cf-connecting-ipv6", "x-real-ip", "x-client-ip", "x-forwarded-for", "x-vercel-forwarded-for",
]);
const DROP_RESPONSE_HEADERS = [
  "content-encoding", "content-length", "transfer-encoding", "connection", "set-cookie",
  "cdn-cache-control", "vercel-cdn-cache-control", "cloudflare-cdn-cache-control",
];
const PLOY_PAGES = /^\/(?:enterprise|contact|about|financial-services|provable-guardrails|guides(?:\/[a-z0-9-]+)?)\/$/;
const PLOY_HTML = /^\/(?:enterprise|contact|about|financial-services|provable-guardrails|guides(?:\/[^/.]+)?)$/;
const PLOY_FILE = /^\/(?:_p|_ploy_static)\//;
const PLOY_COOKIE_NAMES = new Set(["ploy_anon_id", "ploy_consent"]);
const PRIVACY_COOKIE = "mr-privacy";
// Expand only after the privacy requirements for the additional market are checked.
const DEFAULT_ON_COUNTRIES = new Set(["US"]);

function cookiesFrom(header) {
  return (header || "").split(";").map((entry) => entry.trim()).filter((entry) => entry.includes("="));
}
function cookieName(entry) { return entry.split("=", 1)[0]; }

function privacyFor(request) {
  const country = request.headers.get("x-vercel-ip-country")?.trim().toUpperCase();
  const optIn = !DEFAULT_ON_COUNTRIES.has(country);
  const gpc = request.headers.get("sec-gpc") === "1";
  const cookies = cookiesFrom(request.headers.get("cookie"));
  const choice = cookies.find((cookie) => cookieName(cookie) === PRIVACY_COOKIE)?.split("=")[1];
  const analytics = !gpc && !cookies.includes("mr-gpc=1") && (choice === "all" || choice === "granted" || (!optIn && choice === "default"));
  return { optIn, gpc, analytics, cookies };
}

function visitorIp(request) {
  // Vercel sets this trusted value at ingress. Never copy a user-supplied chain.
  const ip = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (!ip || !/^(?:[0-9]+(?:\.[0-9]+){3}|[0-9a-f.]*:[0-9a-f:.]*)$/i.test(ip) || ip.length > 45) return null;
  try { return new URL(ip.includes(":") ? `http://[${ip}]` : `http://${ip}`).hostname.replace(/^\[|\]$/g, ""); }
  catch { return null; }
}

function installSharedPrivacy(html, privacy) {
  const script = '<script src="/site/consent.js?v=' + REVISION + '" data-ploy-page data-opt-in="' + Number(privacy.optIn) + '" data-gpc="' + Number(privacy.gpc) + '"></script>';
  // Denying the analytics SDK's cookies alone still records a visit. Boot
  // the SDK only after our first-party script has read the browser's choice.
  html = html.replace(/(<script\b[^>]*\bdata-ploy-analytics\b[^>]*>)([\s\S]*?)(<\/script>)/gi,
    (_, start, body, end) => start + "if(window.mrPloyAnalytics===true){" + body + "\n}" + end);
  let replaced = false;
  const page = html.replace(/<script\b[^>]*\bdata-mr-(?:google-tag|consent)(?:="")?(?=\s|>)[^>]*>[\s\S]*?<\/script>/gi, () => {
    if (replaced) return "";
    replaced = true;
    return script;
  });
  return replaced ? page : page.replace(/<\/head>/i, `${script}</head>`);
}

// The same typeface files the other pages use, so moving between tabs never fetches
// a second copy or shows the text in a stand-in font first.
const SITE_FONT = `<link rel="preload" href="/site/fonts/cormorant-latin.woff2" as="font" type="font/woff2" crossorigin>`
  + `<style>@font-face{font-family:"Cormorant Garamond";src:url("/site/fonts/cormorant-latin.woff2") format("woff2");font-display:swap;font-weight:400 600}`
  + `@font-face{font-family:"Cormorant Garamond";src:url("/site/fonts/cormorant-latin-ext.woff2") format("woff2");font-display:swap;font-weight:400 600;unicode-range:U+0100-02BA,U+02BD-02C5,U+02CE-02D7,U+1E00-1E9F,U+1EF2-1EFF}</style>`;

function installSiteFont(html) {
  return html.replace(/<\/head>/i, () => `${SITE_FONT}</head>`);
}

const YOLO_ALIASES = new Set(["/yolo", "/yolo/index.html", "/software/yolo", "/software/yolo/", "/software/yolo/index.html"]);

// Folded into other pages: the papers are on the homepage, the lab is part of About.
const MOVED_PAGES = /^\/(research|lab)(?:\/(?:index\.html)?)?$/;
const MOVED_TO = { research: "/", lab: "/about" };

function canonicalPage(path) {
  if (YOLO_ALIASES.has(path)) return "/yolo/";
  if (PLOY_PAGES.test(path)) return path.slice(0, -1);
  return null;
}

// These receipts are private. Keep the four-second edge budget and forward only
// the data the Astro endpoint needs: no cookies, IP headers, origin, or referrer.
async function forwardInbound(request, url) {
  const fail = (status, extra = {}) => new Response(null, { status, headers: { "Cache-Control": "private, no-store", ...extra } });
  if (request.method !== "POST") return fail(405, { Allow: "POST" });
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  // Legacy browsers lack Fetch Metadata. Only the exact public Origin can stand in.
  if (url.search || url.origin !== "https://www.millenniumresearch.ai" ||
      (origin !== null && origin !== url.origin) || (site !== null && site !== "same-origin") ||
      (site === null && origin !== url.origin)) return fail(403);
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.split(";", 1)[0].trim().toLowerCase() !== "application/json" || request.headers.has("content-encoding")) return fail(415);
  const limit = 32768;
  if (Number(request.headers.get("content-length")) > limit) return fail(413);
  const reader = request.body?.getReader();
  if (!reader) return fail(400);
  const body = new Uint8Array(limit);
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.byteLength > limit) {
        void reader.cancel().catch(() => {});
        return fail(413);
      }
      body.set(value, size);
      size += value.byteLength;
    }
    const upstream = await fetch(PLOY_ORIGIN + url.pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-MR-Inbound-Verified-Origin": url.origin },
      body: body.subarray(0, size),
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
    });
    const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    for (const name of ["content-type", "retry-after"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (upstream.status >= 300 && upstream.status < 400) return fail(503, { "Retry-After": "5" });
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    // No inline retry: a timed-out request may already have committed.
    return fail(503, { "Retry-After": "5" });
  } finally {
    reader.releaseLock();
  }
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const isRead = request.method === "GET" || request.method === "HEAD";
  const moved = isRead && url.pathname.match(MOVED_PAGES);
  if (moved) {
    const hash = moved[1] === "research" ? "#research" : "";
    return new Response(null, { status: 301, headers: { Location: MOVED_TO[moved[1]] + url.search + hash } });
  }
  const canonical = isRead && canonicalPage(url.pathname);
  if (canonical) {
    return new Response(null, { status: 301, headers: { Location: canonical + url.search } });
  }
  if (url.pathname === "/site/privacy-region.js") {
    if (!isRead) return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    const { optIn, gpc } = privacyFor(request);
    return new Response(request.method === "HEAD" ? null : `window.mrPrivacyRegion=${JSON.stringify({ optIn, gpc })};`, {
      headers: {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  const intake = url.pathname === "/api/mr-inbound";
  const action = intake || url.pathname.startsWith("/_ploy/");
  if (intake) return forwardInbound(request, url);
  const direct = TEXT_PATH.test(url.pathname);
  if (direct && !isRead) return new Response(null, {status: 405, headers: {Allow: "GET, HEAD"}});
  const file = isRead && PLOY_FILE.test(url.pathname);
  const page = isRead && PLOY_HTML.test(url.pathname);
  if (!action && !file && isRead && (direct || prefersMarkdown(request.headers.get("accept")))) {
    const path = direct ? url.pathname : markdownPathFor(url.pathname);
    if (TEXT_PATH.test(path)) {
      // Keep exact Accept requests aligned with the edge's HEAD type rules.
      // Only the local careers landing page lacks a corresponding document.
      const required = direct || path !== "/careers.md";
      const markdown = await agentMarkdown(request, url, path, required);
      if (markdown || !page) return markdown;
    }
  }
  if (!page && !action && !file) return undefined;

  const privacy = privacyFor(request);
  if (/^\/_ploy\/ingest\/?$/.test(url.pathname) && (!privacy.analytics || url.searchParams.get("c") === "denied")) {
    return new Response(null, {status: 204, headers: {"Cache-Control": "private, no-store"}});
  }
  const modulePath = file && originalModule(url.pathname);
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) {
    if (DROP_REQUEST_HEADERS.has(name) || name.startsWith("x-vercel-") || name.startsWith("cf-") || name.startsWith("x-forwarded-")) headers.delete(name);
  }
  if (page || modulePath) {
    headers.set("user-agent", PAGE_CLIENT);
    for (const key of ["if-none-match", "if-modified-since", "range", "if-range"]) headers.delete(key);
  }
  // Assets need no visitor identifiers. Preserve the referrer for pages/events
  // and send only the documented Ploy cookies, never login or Google cookies.
  if (file) headers.delete("referer");
  else {
    const allowedCookies = privacy.cookies.filter((entry) =>
      PLOY_COOKIE_NAMES.has(cookieName(entry)) && (privacy.analytics || cookieName(entry) === "ploy_consent"));
    if (allowedCookies.length) headers.set("cookie", allowedCookies.join("; "));
    const ip = privacy.analytics ? visitorIp(request) : null;
    if (ip) {
      // The receiving platform must independently be configured to trust this proxy.
      headers.set("x-forwarded-for", ip);
      headers.set("x-real-ip", ip);
    }
  }

  try {
    const upstream = await fetch(PLOY_ORIGIN + (modulePath || url.pathname) + url.search, {
      method: request.method,
      headers,
      body: isRead ? undefined : await request.arrayBuffer(),
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
    });
    const responseHeaders = new Headers(upstream.headers);
    for (const name of DROP_RESPONSE_HEADERS) responseHeaders.delete(name);
    if (modulePath && upstream.ok && /(?:java|ecma)script/i.test(responseHeaders.get("content-type") || "")) {
      responseHeaders.delete("etag");
      responseHeaders.delete("last-modified");
      responseHeaders.set("Cache-Control", "public, max-age=3600");
      const body = request.method === "HEAD" ? null : layoutModule(correctPageModule(await upstream.text(), modulePath), modulePath);
      return new Response(body, {status: upstream.status, headers: responseHeaders});
    }
    // Some runtimes expose only a combined header. Expires dates contain a
    // comma, but a comma before another cookie name starts a new cookie.
    const splitCookies = () => (upstream.headers.get("set-cookie") || "").split(/,(?=\s*[^;,=\s]+=)/);
    const cookies = upstream.headers.getSetCookie?.() ?? splitCookies();
    if (!file) for (const raw of cookies) {
      const cookie = raw.trimStart();
      const name = cookieName(cookie);
      if (PLOY_COOKIE_NAMES.has(name) && (privacy.analytics || name === "ploy_consent" || /;\s*max-age=0(?:;|$)/i.test(cookie))) {
        // Scope upstream Ploy cookies to this public host, not to ploy.build.
        responseHeaders.append("Set-Cookie", cookie.replace(/;\s*domain=[^;]*/gi, ""));
      }
    }
    if (page || action) responseHeaders.set("Cache-Control", "private, no-store");
    const location = responseHeaders.get("location");
    if (location && location.startsWith(`${PLOY_ORIGIN}/`)) {
      responseHeaders.set("location", location.slice(PLOY_ORIGIN.length));
    }
    if (page && responseHeaders.get("content-type")?.includes("text/html")) {
      responseHeaders.delete("etag");
      responseHeaders.delete("last-modified");
      const vary = (responseHeaders.get("Vary") || "").split(",").map(value => value.trim().toLowerCase());
      if (!vary.includes("accept") && !vary.includes("*")) responseHeaders.append("Vary", "Accept");
      if (request.method === "HEAD") return new Response(null, { status: upstream.status, headers: responseHeaders });
      responseHeaders.set("Speculation-Rules", '"/site/prefetch.json"');
      const html = layoutPage(correctCopy(await upstream.text(), url.pathname), url.pathname);
      return new Response(installSiteFont(installSharedPrivacy(html, privacy)), { status: upstream.status, headers: responseHeaders });
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    // Don't retry form writes or acknowledge data we couldn't deliver.
    return new Response(isRead && request.method === "HEAD" ? null : "Temporarily unavailable. Please try again.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }
}
