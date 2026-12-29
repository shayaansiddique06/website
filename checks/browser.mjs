// node checks/browser.mjs SNAPSHOT [SCREENSHOT_FOLDER]
// Use the raw snapshot from fixtures.py, Node 22+, Playwright and Chrome.
// Set CHROME_PATH to use a specific installed Chromium executable instead.
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync as read } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [snapshot, screenshots, extra] = process.argv.slice(2);
if (!snapshot || extra) throw Error("Usage: node checks/browser.mjs SNAPSHOT [SCREENSHOT_FOLDER]");
const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "https://www.millenniumresearch.ai";
const upstream = "https://my-site-ad5ba772.ploy.build";
const routes = [...read(join(root, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(([, url]) => new URL(url).pathname.replace(/\/$/, ""))
  .filter(p => /^\/(about|enterprise|contact|financial-services|provable-guardrails|guides(\/[\w-]+)?)$/.test(p));
if (!routes.includes("/about") || !routes.includes("/guides")) throw Error("Missing Ploy pages in sitemap");
for (const path of routes) {
  if (!existsSync(join(snapshot, path + ".html"))) throw Error("Missing fixture for " + path);
}
if (screenshots) mkdirSync(screenshots, { recursive: true });
const capture = new Set(["/contact", "/enterprise", "/guides", "/about", "/guides/agent-permission-rules",
  "/guides/claude-code-security", "/guides/gemini-cli-yolo-mode"]);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml" };

// Run the real middleware against local documents and Astro modules only.
// Install this before importing it. No fallback to the network.
globalThis.fetch = async (url, options = {}) => {
  const { origin, pathname } = new URL(url);
  if (origin !== upstream || (options.method || "GET") !== "GET") throw Error("Unexpected upstream request");
  const file = routes.includes(pathname) ? pathname + ".html" : pathname;
  if (!routes.includes(pathname) && !/^\/_ploy_static\/_astro\/[\w.-]+\.(js|css)$/.test(file)) {
    throw Error("Unknown fixture path: " + pathname);
  }
  return new Response(read(join(snapshot, file)), { headers: { "Content-Type": types[extname(file)] } });
};
const { default: middleware } = await import("../middleware.js");

// The browser is offline even if a route is missed. Intercept an opt-in SDK
// request with an empty script: the check observes startup, never sends a visit.
async function serve(route, scenario, errors) {
  const request = route.request();
  const url = new URL(request.url());
  const path = url.pathname;
  // fixtures.py collects documents, CSS and JS. Use the website's own copies
  // for the favicon and the font fallback URLs embedded in Ploy's CSS.
  if (request.method() === "GET" && url.origin === origin && /^\/_ploy_static\/favicon-[\da-f]+\.png$/.test(path)) {
    return route.fulfill({ path: join(root, "site/icon.png") });
  }
  if (request.method() === "GET" && request.resourceType() === "font" && url.origin === "https://cdn.ploy.ai" &&
      /-cormorant-garamond-400-600-normal(-2)?\.woff2$/.test(path)) {
    const name = path.endsWith("-2.woff2") ? "cormorant-latin-ext.woff2" : "cormorant-latin.woff2";
    return route.fulfill({ path: join(root, "site/fonts", name), headers: { "Access-Control-Allow-Origin": origin } });
  }
  if (url.origin !== origin || request.method() !== "GET" || path.startsWith("/_ploy/")) {
    errors.push("blocked " + request.method() + " " + path);
    return route.abort();
  }
  if (path.startsWith("/_p/")) {
    if (!scenario.analytics || !path.endsWith(".js")) errors.push("unexpected analytics request");
    return route.fulfill({ contentType: "text/javascript", body: "window.testAnalyticsRequested = true;" });
  }
  const headers = await request.allHeaders();
  if (scenario.headerGpc) headers["sec-gpc"] = "1";
  const response = await middleware(new Request(url, { headers }));
  if (response) {
    if (!response.ok) errors.push(path + " returned " + response.status);
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()) });
  }
  if (/^\/site\/(?:fonts\/)?[\w.-]+$/.test(path) && types[extname(path)] && existsSync(join(root, path))) {
    return route.fulfill({ contentType: types[extname(path)], body: read(join(root, path)) });
  }
  if (["stylesheet", "script", "font", "document"].includes(request.resourceType())) errors.push("missing " + path);
  return route.abort();
}

// This runs after hydration, so client-side replacements must preserve the edits.
function inspect(analytics) {
  const path = location.pathname;
  const one = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const errors = [];
  // The HTML and the React modules both carry copy. Check the text a visitor
  // gets after hydration, including the examples rendered by separate islands.
  const copy = document.body.innerText.replace(/\s+/g, " ");
  function requireCopy(...phrases) {
    for (const phrase of phrases) if (!copy.includes(phrase)) errors.push("missing after hydration: " + phrase);
  }
  if (path === "/enterprise") requireCopy("Example only", "Codex needs a separate setup.", "our sandbox switched on");
  if (path === "/financial-services") requireCopy("On a Claude Code install made with our setup command");
  if (/^\/guides\/(claude-code-yolo-mode|claude-code-security|codex-yolo-mode)$/.test(path)) {
    requireCopy("Force-push or delete a branch on the server");
  }
  if (path === "/guides/codex-yolo-mode") requireCopy("after you trust YOLO in Codex (/hooks)");
  if (path === "/guides/claude-code-yolo-mode") {
    requireCopy("skill files on your Mac", "editing tools", "simulated spending limit (not in Free)");
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) errors.push("horizontal overflow");
  if (!one('header.mr-masthead a[href="/guides"]') || !one('header.mr-masthead a[href="/#research"]') ||
      !one('footer a[href="/security"]') || !one('footer a[href="/privacy/#cookies"]')) errors.push("missing navigation link");
  if (path.startsWith("/guides/")) {
    const date = one("header time")?.dateTime;
    const dates = all('script[type="application/ld+json"]').flatMap(script =>
      [...script.textContent.matchAll(/"dateModified"\s*:\s*"(\d{4}-\d\d-\d\d)/g)].map(match => match[1]));
    if (!date || !one("header").innerText.includes("By Millennium Research") ||
        !one("header time").innerText.includes("Updated " + date) || !dates.includes(date)) errors.push("byline or date");
    if (/\/(copilot-yolo-mode|cursor-yolo-mode|gemini-cli-yolo-mode|agent-permission-rules|ai-coding-agent-spending-limits)$/.test(path)) {
      const link = one(".mr-guide-line a");
      const rect = link?.getBoundingClientRect();
      const target = path.includes("spending") ? "/enterprise" : "/yolo/#join";
      if (!rect?.height || rect.top < 0 || rect.bottom > innerHeight || link.getAttribute("href") !== target) {
        errors.push("first-screen link");
      }
    }
    if (path.endsWith("/claude-code-security")) {
      const rects = all(".security-guide-hero__controls li a").map(a => a.getBoundingClientRect());
      if (rects.length < 2 || rects.some((r, i) => i && r.top < rects[i - 1].bottom)) errors.push("contents overlap");
    }
  }
  if (path === "/guides" && all('article a[href="/enterprise"]').length !== 4) errors.push("enterprise guide cards");
  if (["/contact", "/enterprise"].includes(path) && (!one("form") || !one(".mr-skip") ||
      !one('main a[href*="/privacy/"]'))) errors.push("missing form, skip link or privacy notice");
  if (window.mrPloyAnalytics !== analytics || !!window.__ployAnalyticsInstalled !== analytics ||
      !!window.testAnalyticsRequested !== analytics) errors.push("analytics choice");
  return errors;
}

async function check(browser, path, width, scenario) {
  const errors = [];
  const context = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 800 },
    offline: true, serviceWorkers: "block", reducedMotion: "reduce",
  });
  try {
    if (scenario.cookie) await context.addCookies([{ url: origin, name: "mr-privacy", value: scenario.cookie }]);
    if (scenario.browserGpc) await context.addInitScript(() =>
      Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
    await context.route("**/*", async route => {
      try { await serve(route, scenario, errors); }
      catch (error) { errors.push(error.message); await route.abort(); }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on("pageerror", e => errors.push(e.message.slice(0, 160)));
    page.on("console", msg => { if (/hydrat|react error/i.test(msg.text())) errors.push(msg.text().slice(0, 160)); });
    await page.goto(origin + path);
    await page.waitForSelector("astro-island:not([ssr])", { state: "attached" });
    await page.waitForSelector("astro-island[ssr]", { state: "detached" });
    // The two forms mount client-side. Never enter data or submit anything.
    const form = path === "/contact" || path === "/enterprise";
    if (form) await page.waitForSelector("form", { state: "attached" });
    await page.evaluate(() => document.fonts.ready);
    errors.push(...await page.evaluate(inspect, !!scenario.analytics));
    if (form) {
      await page.keyboard.press("Tab");
      if (!await page.evaluate(() => document.activeElement.matches(".mr-skip"))) errors.push("skip was not first");
      else {
        await page.keyboard.press("Enter");
        if (!await page.evaluate(() => document.activeElement.id === "main-content")) errors.push("main not focused");
        await page.keyboard.press("Tab");
        const focus = await page.evaluate(() => {
          const items = [...document.querySelectorAll('main button, main form input, main form textarea')]
            .filter(el => !el.disabled && el.getBoundingClientRect().width > 0);
          if (!items.length) return ["no controls"];
          return items.filter(el => {
            el.focus({preventScroll:true});
            const style = getComputedStyle(el);
            return document.activeElement !== el || style.outlineStyle !== "solid" ||
              parseFloat(style.outlineWidth) < 2 || style.outlineColor !== "rgb(16, 16, 16)";
          }).map(el => el.tagName);
        });
        if (focus.length) errors.push("focus outline " + focus.join(","));
        await page.evaluate(() => window.scrollTo(0, 0));
      }
    }
    if (screenshots && scenario.cookie === "denied" && capture.has(path)) {
      await page.screenshot({ path: resolve(screenshots, width + path.replaceAll("/", "-") + ".png") });
    }
  } catch (error) {
    errors.push(error.message.slice(0, 200));
  } finally {
    await context.close();
  }
  console.log(width, path, scenario.label, errors.length ? "FAIL " + errors.join(", ") : "PASS");
  return errors.length === 0;
}

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }),
  headless: true, args: ["--disable-background-networking", "--disable-sync", "--disable-extensions"],
});
const privacy = [
  { label: "no choice" },
  { label: "opt-in", cookie: "granted", analytics: true },
  { label: "GPC header overrides consent", cookie: "all", headerGpc: true },
  { label: "browser GPC overrides consent", cookie: "all", browserGpc: true },
];
let passed = 0;
try {
  for (const width of [390, 1280]) {
    for (const path of routes) {
      if (await check(browser, path, width, { label: "denied", cookie: "denied" })) passed++;
    }
  }
  for (const scenario of privacy) {
    if (await check(browser, "/about", 1280, scenario)) passed++;
  }
} finally {
  await browser.close();
}
const total = routes.length * 2 + privacy.length;
console.log(passed + "/" + total + " offline browser checks passed");
if (passed !== total) process.exitCode = 1;
