// Tests for the waitlist Edge Function.
//
// Starts a fake database API and a fake Resend on port 54399, runs the real function on port
// 8000, and exercises it over HTTP. Nothing leaves the machine and no email is sent.
//
//   deno run --allow-net --allow-env --allow-run --allow-read supabase/tests/waitlist.ts supabase/functions/waitlist/index.ts
const calls: { path: string; body: any; headers: Record<string, string> }[] = [];
const state = {
  signups: new Map<string, { id: number; email: string; token: string; refusals: number }>(),
  nextId: 1,
  rate: new Map<string, number>(),
  resend: [] as { status: number; body: any }[],     // queued responses for the fake Resend
  sentMail: [] as any[],
  reports: [] as any[],
  alertDue: false,
  hold: false,
  pending: [] as { id: number; email: string; token: string; refusals?: number }[],
  config: {
    from: "YOLO <yolo@test.example>", reply_to: "owner@test.example", notify_to: "owner@test.example",
    extra_origins: "http://localhost:8765, https://website-git-yolo-waitlist-shayaansiddique06s-projects.vercel.app javascript:alert(1)",
  } as Record<string, string>,
  resendHeaders: [] as Record<string, string>[],   // extra headers for the queued fake Resend responses
  lastToday: false,
  answersDown: false,                               // when set, storing the optional answer fails
  joinStatus: "",                                   // when set, waitlist_join answers with this status
  leaveDown: false,                                 // when set, waitlist_leave fails as an unreachable database would
};
const uuid = () => crypto.randomUUID();
const dnsQueries: URL[] = [];

function fakeDns(url: URL) {
  dnsQueries.push(url);
  const name = url.searchParams.get("name")!;
  const type = Number(url.searchParams.get("type"));
  const record = (type: number, data: string, owner = name) => ({ name: owner + ".", type, data });
  const reply = (Answer: unknown[], Status = 0) => Response.json({ Answer, Status });
  switch (name) {
    case "gmail.con": return reply([], 3);
    case "nullmx.example": return reply(type === 15 ? [record(15, "0 .")] : [record(1, "192.0.2.1")]);
    case "no-mail.example": return reply([]);
    case "mx-fails.example": return reply([], 2);
    case "fallback-fails.example": return reply([], type === 1 ? 2 : 0);
    case "ipv4-mail.example": return reply(type === 1 ? [record(1, "192.0.2.1")] : []);
    case "ipv6-mail.example": return reply(type === 28 ? [record(28, "2001:db8::1")] : []);
    case "alias.example": return reply([record(5, "target.example."), record(15, "10 mail.example.", "target.example")]);
    case "loop.example": return reply([record(5, "loop.example.")]);
    case "unrelated-answers.example": return reply([record(15, "10 mail.example.", "unrelated.example")]);
    default: return reply(type === 15 ? [record(15, "10 mail.example.")] : []);
  }
}

Deno.serve({ port: 54399, onListen: () => {} }, async (req) => {
  const url = new URL(req.url);
  if (url.pathname === "/dns-query") return fakeDns(url);
  const body = req.method === "POST" ? JSON.parse((await req.text()) || "{}") : {};
  const headers = Object.fromEntries(req.headers);
  calls.push({ path: url.pathname, body, headers });
  if (url.pathname === "/emails") {
    state.sentMail.push({ ...body, _idem: headers["idempotency-key"], _auth: headers["authorization"] });
    const queued = state.resend.shift();
    const r = queued ?? { status: 200, body: { id: "re_" + uuid() } };
    const extra = queued ? (state.resendHeaders.shift() ?? {}) : {};
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json", ...extra } });
  }
  if (headers["apikey"] !== "sb_secret_test") return new Response("no key", { status: 401 });
  const fn = url.pathname.replace("/rest/v1/rpc/", "");
  const j = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
  if (fn === "waitlist_runtime") return j({ config: state.config, resend_api_key: "re_test", ip_salt: "salt", cron_secret: "cron-secret" });
  if (fn === "waitlist_join") {
    // Like the real database, refuse text it cannot store (a NUL, half of a character pair).
    if (Object.values(body.p_meta ?? {}).some((v) => typeof v === "string" && /[\u0000-\u001f\u007f-\u009f]|\p{Cs}/u.test(v))) {
      return new Response(JSON.stringify({ code: "22P05", message: "unsupported Unicode escape sequence" }), { status: 400 });
    }
    if (state.joinStatus) return j({ status: state.joinStatus });
    const key = body.p_email.toLowerCase();
    const n = (state.rate.get(body.p_ip_hash) ?? 0) + 1; state.rate.set(body.p_ip_hash, n);
    if (n > 5) return j({ status: "rate_limited" });
    if (state.signups.has(key)) return j({ status: "already" });
    const s = { id: state.nextId++, email: body.p_email, token: uuid(), refusals: 0 };
    state.signups.set(key, s);
    return j({ status: "joined", send: !state.hold, signup: s, alert: state.alertDue ? { through_id: s.id, count: 1, total: state.signups.size, last_today: state.lastToday, signups: [{ id: s.id, email: s.email, created_at: "2026-12-06T17:00:00+00:00", source: body.p_meta.source, ref_host: body.p_meta.ref_host || null, utm_source: body.p_meta.utm_source || null, utm_medium: null, utm_campaign: body.p_meta.utm_campaign || null }] } : null });
  }
  if (fn === "waitlist_first_visit") return new Response(null, { status: 204 });
  if (fn === "waitlist_answer_key" || fn === "waitlist_answer") return state.answersDown ? new Response("{}", { status: 503 }) : new Response(null, { status: 204 });
  if (fn === "waitlist_claim") return j({ confirms: state.hold ? [] : state.pending.splice(0), alert: null, hold_until: state.hold ? "2026-12-06T18:00:00Z" : null });
  if (fn === "waitlist_report") { state.reports.push(body); if (body.p_hold) state.hold = true; return new Response(null, { status: 204 }); }
  if (fn === "waitlist_leave" && state.leaveDown) return new Response(JSON.stringify({ message: "upstream connect error" }), { status: 503 });
  if (fn === "waitlist_leave") { for (const [k, s] of state.signups) if (s.token === body.p_token) { state.signups.delete(k); return j(true); } return j(false); }
  return new Response("unknown rpc " + fn, { status: 404 });
});

// The function keeps its settings for a minute, so each set of settings gets a fresh process.
let errOut = "";
async function start() {
  const c = new Deno.Command(Deno.execPath(), {
    args: ["run", "--allow-net", "--allow-env", Deno.args[0]],
    env: { SUPABASE_URL: "http://127.0.0.1:54399", SUPABASE_SECRET_KEYS: '{"default":"sb_secret_test"}', RESEND_API_URL: "http://127.0.0.1:54399/emails", WAITLIST_SEND_GAP_MS: "0", WAITLIST_DNS_URL: "http://127.0.0.1:54399/dns-query" },
    stdout: "null", stderr: "piped",
  }).spawn();
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try { const r = await fetch("http://127.0.0.1:8000/"); await r.body?.cancel(); if (r.ok) break; } catch { /* not up yet */ }
  }
  return c;
}
async function stop(c: Deno.ChildProcess) {
  c.kill("SIGTERM");
  errOut += new TextDecoder().decode((await c.output()).stderr);
}
let child = await start();

const FN = "http://127.0.0.1:8000/";
const GOOD = "https://www.millenniumresearch.ai";
let pass = 0, fail = 0;
function check(name: string, cond: boolean, extra?: unknown) { cond ? pass++ : fail++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : "  -> " + JSON.stringify(extra)}`); }
async function post(body: unknown, headers: Record<string, string> = {}, path = "") {
  const res = await fetch(FN + path, { method: "POST", redirect: "manual", headers: { "content-type": "application/json", origin: GOOD, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const text = await res.text(); let data: any = null; try { data = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, data, headers: res.headers };
}
const bg = () => new Promise((r) => setTimeout(r, 250));

// --- CORS and methods
let r: any = await fetch(FN, { method: "OPTIONS", headers: { origin: GOOD, "access-control-request-method": "POST" } });
check("a built-in origin is accepted without asking the database", !calls.some((c) => c.path.endsWith("waitlist_runtime")), calls.map((c) => c.path));
check("preflight from the site is allowed", r.status === 204 && r.headers.get("access-control-allow-origin") === GOOD && /content-type/.test(r.headers.get("access-control-allow-headers") ?? ""), [...r.headers]);
r = await fetch(FN, { method: "OPTIONS", headers: { origin: "https://evil.example" } });
check("preflight from another site gets no allow-origin", r.headers.get("access-control-allow-origin") === null);
r = await fetch(FN, { method: "OPTIONS", headers: { origin: "https://website-git-yolo-waitlist-shayaansiddique06s-projects.vercel.app" } });
check("an origin listed in the database is allowed", r.headers.get("access-control-allow-origin") === "https://website-git-yolo-waitlist-shayaansiddique06s-projects.vercel.app");
r = await fetch(FN, { method: "OPTIONS", headers: { origin: "http://localhost:8765" } });
check("a listed local origin is allowed", r.headers.get("access-control-allow-origin") === "http://localhost:8765");
r = await fetch(FN, { method: "OPTIONS", headers: { origin: "http://localhost:9999" } });
check("an unlisted local origin is refused", r.headers.get("access-control-allow-origin") === null);
r = await fetch(FN, { method: "OPTIONS", headers: { origin: "https://website-abc123-shayaansiddique06s-projects.vercel.app" } });
check("an unlisted preview origin is refused", r.headers.get("access-control-allow-origin") === null);
r = await fetch(FN, { method: "OPTIONS", headers: { origin: "https://website-x-evil-projects.vercel.app" } });
check("look-alike preview origin is refused", r.headers.get("access-control-allow-origin") === null);
r = await fetch(FN, { method: "OPTIONS", headers: { origin: "javascript:alert(1)" } });
check("a malformed entry in the list is ignored", r.headers.get("access-control-allow-origin") === null);
r = await fetch(FN); check("GET answers a health check", r.status === 200 && (await r.json()).ok === true);
r = await fetch(FN, { method: "PUT" }); check("other methods are refused", r.status === 405); await r.body?.cancel();

// --- join
r = await post({ email: "dev@example.com", utm_source: "hn", ref_host: "news.ycombinator.com" });
const firstAnswer = JSON.stringify([r.status, r.data]);
check("join stores the address and answers ok, nothing more", r.status === 200 && JSON.stringify(r.data) === '{"ok":true}' && state.signups.has("dev@example.com"), r);
await bg();
const mail = state.sentMail[0];
const confirmationToken = state.signups.get("dev@example.com")!.token;
check("confirmation goes to the address, from the sender, with reply-to", mail?.to?.[0] === "dev@example.com" && mail.from === "YOLO <yolo@test.example>" && mail.reply_to?.[0] === "owner@test.example", mail);
check("confirmation has text and html and a leave link", /leave\/\?t=[0-9a-f-]{36}/.test(mail.text) && /leave\/\?t=[0-9a-f-]{36}/.test(mail.html) && mail.subject.includes("YOLO"), mail?.text);
check("confirmation carries one-click unsubscribe headers", /\?leave=[0-9a-f-]{36}>$/.test(mail.headers["List-Unsubscribe"]) && mail.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click", mail.headers);
check("send used the key and an idempotency key", mail._auth === "Bearer re_test" && /^yolo-waitlist-[0-9a-f]{40}$/.test(mail._idem), [mail._auth, mail._idem]);
check("report recorded the send", state.reports.at(-1)?.p_confirms?.[0]?.outcome === "sent", state.reports.at(-1));
const joinCall = calls.filter((c) => c.path.endsWith("waitlist_join")).at(-1)!;
check("network address is hashed, metadata passed", /^[0-9a-f]{32}$/.test(joinCall.body.p_ip_hash) || joinCall.body.p_ip_hash === "", joinCall.body);
check("metadata reaches the database", joinCall.body.p_meta.utm_source === "hn" && joinCall.body.p_meta.source === "yolo" && joinCall.body.p_meta.ref_host === "news.ycombinator.com", joinCall.body.p_meta);

// --- the optional question after joining
{
  const key = uuid();
  const callsTo = (fn: string) => calls.filter((c) => c.path.endsWith("/" + fn));
  r = await post({ email: "asked@example.com", answer_key: key }); await bg();
  check("joining with a key gets the same answer as without", JSON.stringify([r.status, r.data]) === firstAnswer, r);
  check("the key is stored with the new signup", callsTo("waitlist_answer_key").at(-1)?.body.p_key === key && callsTo("waitlist_answer_key").at(-1)?.body.p_id === state.signups.get("asked@example.com")?.id);
  r = await post({ email: "asked@example.com", answer_key: uuid() }); await bg();
  check("an address already on the list gets no key, and the same answer", callsTo("waitlist_answer_key").length === 1 && JSON.stringify([r.status, r.data]) === firstAnswer, r);
  r = await post({ email: "badkey@example.com", answer_key: "nope" }); await bg();
  check("a malformed key is ignored and the signup stored", r.status === 200 && state.signups.has("badkey@example.com") && callsTo("waitlist_answer_key").length === 1, r);
  const mails = state.sentMail.length;
  r = await post({ action: "answer", key, agent: "codex" });
  check("an answer is stored by its key and sends no email", r.status === 200 && r.data.ok === true && callsTo("waitlist_answer").at(-1)?.body.p_key === key && callsTo("waitlist_answer").at(-1)?.body.p_agent === "codex" && state.sentMail.length === mails, r);
  r = await post({ action: "answer", key: uuid(), agent: "none" });
  check("an unknown key gets the same answer", r.status === 200 && JSON.stringify(r.data) === '{"ok":true}', r);
  const n = callsTo("waitlist_answer").length;
  for (const bad of [{ key, agent: "something else" }, { key, agent: "" }, { key, agent: ["codex"] }, { key: "x", agent: "codex" }, { agent: "codex" }]) {
    r = await post({ action: "answer", ...bad });
    check("refuses " + JSON.stringify(bad).slice(-34), r.status === 400 && callsTo("waitlist_answer").length === n, r);
  }
  r = await post({ action: "answer", key, agent: "codex" }, { origin: "https://evil.example" });
  check("an answer from another site is refused", r.status === 403 && callsTo("waitlist_answer").length === n, r);
  state.rate.clear(); state.answersDown = true; const m = state.sentMail.length;
  r = await post({ email: "keyfails@example.com", answer_key: uuid() }); await bg();
  check("when the key cannot be stored the signup and its email still go through", JSON.stringify([r.status, r.data]) === firstAnswer && state.signups.has("keyfails@example.com") && state.sentMail.length === m + 1, r);
  r = await post({ action: "answer", key, agent: "codex" });
  check("an answer that cannot be stored says so", r.status === 500 && r.data.ok === false, r);
  state.answersDown = false; state.rate.clear();
}

const before = state.sentMail.length;
r = await post({ email: "DEV@example.com" }); await bg();
check("same address again: identical answer, no email", JSON.stringify([r.status, r.data]) === firstAnswer && state.sentMail.length === before, r);

for (const bad of ["", "nope", "a@b", "two@@example.com", "sp ace@example.com", ".dot@example.com", "x@-bad.com", "a@b.c", "<script>@example.com", "x".repeat(70) + "@example.com"]) {
  r = await post({ email: bad });
  check(`rejects ${JSON.stringify(bad).slice(0, 26)}`, r.status === 422 && r.data.error === "invalid_email", r);
}
r = await post({ email: "ok+tag@sub.example.co.uk" }); check("accepts plus tags and subdomains", r.status === 200 && r.data.ok, r);

r = await post({ email: "bot@example.com", comment: "buy now" });
check("honeypot: identical answer, stores nothing", JSON.stringify([r.status, r.data]) === firstAnswer && !state.signups.has("bot@example.com"), r);
r = await post({ email: "ignored@example.com", action: "nonsense" }); check("unknown action is a 400", r.status === 400, r);

// --- free text from the page is cleaned before it is stored or shown
state.rate.clear();
const lastMeta = () => calls.filter((c) => c.path.endsWith("waitlist_join")).at(-1)!.body.p_meta;
r = await post({ email: "tags@example.com", utm_source: " a\u0000b\tc\r\nd\u202e ", utm_medium: "x".repeat(79) + "\u{1F600}tail", ref_host: "\ud83d", source: "y\u200bolo\ufeff" });
check("a join with unprintable tags is still stored", r.status === 200 && r.data.ok === true && state.signups.has("tags@example.com"), r);
check("control characters, line breaks and reordering marks become single spaces", lastMeta().utm_source === "a b c d", lastMeta().utm_source);
check("a cut never goes through the middle of a character", Array.from(lastMeta().utm_medium as string).length === 80 && lastMeta().utm_medium.endsWith("\u{1F600}"), lastMeta().utm_medium);
check("half of a broken character pair is dropped", lastMeta().ref_host === "" && lastMeta().source === "y olo", [lastMeta().ref_host, lastMeta().source]);
r = await post({ email: "tags2@example.com", utm_campaign: "a \ud83d b\ufffdc\u00ad\u2066d", utm_source: "universe 0-9 u0041" });
check("what is dropped leaves no gap behind, and ordinary letters and digits are untouched", r.status === 200 && lastMeta().utm_campaign === "a bc d" && lastMeta().utm_source === "universe 0-9 u0041", lastMeta());
state.alertDue = true; let a0 = state.sentMail.length;
r = await post({ email: "forge@example.com", utm_source: "x", utm_campaign: "spring\n2026-12-06 17:00 UTC  fake@example.com  (direct)" }); await bg();
const forged = state.sentMail.slice(a0).find((m) => m.to[0] === "owner@test.example");
check("a line break in a tag cannot add a line to the owner's alert", !!forged && forged.text.split("\n").filter((l: string) => /@example\.com/.test(l)).length === 1 && /forge@example\.com/.test(forged.text), forged?.text);
check("and the made-up line is not printed at all: the tag is named as unusual", !!forged && !/fake@example\.com/.test(forged.text + forged.html) && /forge@example\.com  \(utm x\/\(unusual value, see the table\)\)/.test(forged.text), forged?.text);
check("the full tag still reaches the database", lastMeta().utm_campaign === "spring 2026-12-06 17:00 UTC fake@example.com (direct)", lastMeta().utm_campaign);
state.alertDue = false; state.rate.clear();

// --- addresses whose domain is written in another script
r = await post({ email: "hans@b\u00fccher.example" });
check("such a domain is stored the way mail servers spell it", r.status === 200 && state.signups.has("hans@xn--bcher-kva.example"), [...state.signups.keys()].slice(-2));
const idn = "info@" + new URL("http://\u043f\u0440\u0438\u043c\u0435\u0440.\u0440\u0444").hostname;
r = await post({ email: "info@\u043f\u0440\u0438\u043c\u0435\u0440.\u0440\u0444" });
check("including its last part", r.status === 200 && /^info@xn--[a-z0-9-]+\.xn--[a-z0-9-]+$/.test(idn) && state.signups.has(idn), idn);
// characters nobody can see, as pasted from a chat app or a web page
r = await post({ email: "\u200bzw1@example.com" });
check("an invisible character before the address is dropped", r.status === 200 && state.signups.has("zw1@example.com"), [...state.signups.keys()].slice(-2));
r = await post({ email: "zw2@example.com\ufeff\u200e" });
check("and after it", r.status === 200 && state.signups.has("zw2@example.com"), [...state.signups.keys()].slice(-2));
r = await post({ email: "z\u200bw3\u00ad@example.com" });
check("and inside the name", r.status === 200 && state.signups.has("zw3@example.com"), [...state.signups.keys()].slice(-2));
r = await post({ email: "\u200b\u200b@example.com" });
check("a name made only of invisible characters is refused", r.status === 422 && r.data.error === "invalid_email", r);
for (const bad of ["x@b\u00fc/cher.example", "x@b\u00fccher", "x@b\u00fc cher.example", "\u00e9@example.com", "x@b\u00fccher.example:25", "x@[b\u00fccher.example]"]) {
  r = await post({ email: bad });
  check(`rejects ${JSON.stringify(bad).slice(0, 30)}`, r.status === 422 && r.data.error === "invalid_email", r);
}
state.rate.clear();

// --- an answer from the database that this version does not know
state.joinStatus = "something_new";
r = await post({ email: "odd@example.com" });
check("an unknown database answer is an error, never 'you are on the list'", r.status === 500 && r.data.error === "server_error", r);
r = await fetch(FN, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", origin: GOOD }, body: new URLSearchParams({ email: "odd2@example.com" }) });
check("and a form post lands on try-again", r.status === 303 && r.headers.get("location") === GOOD + "/yolo/#try-again", r.headers.get("location")); await r.body?.cancel();
state.joinStatus = ""; state.rate.clear();
r = await post({ action: "diag" }, { "x-waitlist-cron": "cron-secret" }); check("there is no diagnostics action", r.status === 400, r);

// --- network address
state.rate.clear();
const sha = async (t: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const lastHash = () => calls.filter((c) => c.path.endsWith("waitlist_join")).at(-1)!.body.p_ip_hash;
r = await post({ email: "n1@example.com" }, { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" });
check("cf-connecting-ip is the address that is hashed", lastHash() === (await sha("salt|203.0.113.7")).slice(0, 32), lastHash());
const lastWide = () => calls.filter((c) => c.path.endsWith("waitlist_join")).at(-1)!.body.p_meta.net_wide;
const wide4 = lastWide();
check("the IPv4 /24 around it is hashed as the wider network", wide4 === (await sha("salt|203.0.113.0/24")).slice(0, 32), wide4);
r = await post({ email: "n1b@example.com" }, { "cf-connecting-ip": "203.0.113.99" });
check("a neighbour in the same /24 shares the wide counter, not the narrow one", lastWide() === wide4 && lastHash() === (await sha("salt|203.0.113.99")).slice(0, 32), [lastWide(), lastHash()]);
r = await post({ email: "n2@example.com" }, { "x-forwarded-for": "198.51.100.1, 10.0.0.1" });
check("a forwarded-for list, which the caller can write, is not used", lastHash() === "" && lastWide() === "", [lastHash(), lastWide()]);
r = await post({ email: "n4@example.com" }, { "cf-connecting-ip": "2001:db8:1:2:aaaa:bbbb:cccc:dddd" });
const v6a = lastHash();
r = await post({ email: "n5@example.com" }, { "cf-connecting-ip": "2001:0DB8:0001:0002::1" });
check("IPv6 addresses in one /64 share a counter", v6a === lastHash() && v6a === (await sha("salt|2001:db8:1:2::/64")).slice(0, 32), [v6a, lastHash()]);
r = await post({ email: "n6@example.com" }, { "cf-connecting-ip": "2001:db8:1:3::1" });
check("a different /64 is a different counter", v6a !== lastHash() && lastHash() === (await sha("salt|2001:db8:1:3::/64")).slice(0, 32), lastHash());
const wide6 = lastWide();
check("but the /48 they share is one wider counter", wide6 === (await sha("salt|2001:db8:1::/48")).slice(0, 32), wide6);
r = await post({ email: "n6b@example.com" }, { "cf-connecting-ip": "2001:db8:2:3::1" });
check("another /48 is another wider counter", lastWide() !== wide6 && lastWide() === (await sha("salt|2001:db8:2::/48")).slice(0, 32), lastWide());
r = await post({ email: "n7@example.com" }, { "cf-connecting-ip": "::ffff:203.0.113.7" });
check("an IPv4-mapped address counts as its IPv4 address", lastHash() === (await sha("salt|203.0.113.7")).slice(0, 32) && lastWide() === wide4, [lastHash(), lastWide()]);
state.rate.clear();
r = await post({ email: "n3@example.com" }, { "x-real-ip": "192.0.2.9" });
check("x-real-ip alone is not trusted", lastHash() === "" && lastWide() === "", [lastHash(), lastWide()]);
check("the raw address never reaches the database", !calls.some((c) => JSON.stringify(c.body).includes("203.0.113.7") || JSON.stringify(c.body).includes("198.51.100.1")));
state.rate.clear();

r = await post({ email: "x@example.com" }, { origin: "https://evil.example" }); check("join from another site is refused", r.status === 403, r);
r = await fetch(FN, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "x@example.com" }) });
check("join with no origin is refused", r.status === 403); await r.body?.cancel();
r = await post("{not json"); check("malformed JSON is a 400", r.status === 400, r);
r = await post({ email: "a@example.com", pad: "x".repeat(5000) }); check("oversized body is refused", r.status === 413, r);
{
  const chunk = new TextEncoder().encode("x".repeat(1024));
  let n = 0;
  const stream = new ReadableStream({ pull(c) { if (n++ < 64) c.enqueue(chunk); else c.close(); } });
  const res = await fetch(FN, { method: "POST", headers: { "content-type": "application/json", origin: GOOD }, body: stream }).catch((e) => ({ status: 0, e }) as any);
  check("oversized body with no declared length is refused", res.status === 413 || res.status === 0, res.status); await res.body?.cancel?.();
}
r = await post([1, 2, 3]); check("non-object body is rejected as invalid", r.status === 422, r);

// --- rate limit surfaced
state.rate.set("", 99);  // harness keys on the hash; force the next ones over
const rl = calls.filter((c) => c.path.endsWith("waitlist_join")).at(-1)!.body.p_ip_hash; state.rate.set(rl, 99);
r = await post({ email: "limited@example.com" }); check("rate limit is surfaced as 429", r.status === 429 && r.data.error === "rate_limited", r);
state.rate.clear();

// --- plain form posts (scripts off)
const form = (fields: Record<string, string>, origin = GOOD) => fetch(FN, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", origin }, body: new URLSearchParams(fields) });
r = await form({ email: "form@example.com" }); check("form post redirects to the page's success anchor", r.status === 303 && r.headers.get("location") === GOOD + "/yolo/#joined", r.headers.get("location")); await r.body?.cancel();
r = await form({ email: "bad" }); check("form post with a bad address redirects to check-email", r.headers.get("location") === GOOD + "/yolo/#check-email", r.headers.get("location")); await r.body?.cancel();
r = await form({ email: "p@example.com" }, "https://website-git-yolo-waitlist-shayaansiddique06s-projects.vercel.app"); check("form post from a listed preview returns to that preview", r.headers.get("location") === "https://website-git-yolo-waitlist-shayaansiddique06s-projects.vercel.app/yolo/#joined", r.headers.get("location")); await r.body?.cancel();
r = await form({ email: "elsewhere@example.com" }, "https://evil.example"); check("form post from another site stores nothing and lands on the real page", r.status === 303 && r.headers.get("location") === GOOD + "/yolo/#try-again" && !state.signups.has("elsewhere@example.com"), r.headers.get("location")); await r.body?.cancel();
r = await form({ email: "hp@example.com", comment: "x" }); check("form post that fills the hidden field looks like success", r.headers.get("location") === GOOD + "/yolo/#joined" && !state.signups.has("hp@example.com"), r.headers.get("location")); await r.body?.cancel();

// The software page uses the same waitlist, with plain form outcomes on its own URL.
const softwareForm = (email: string, origin = GOOD) => form({ email, return_page: "software-yolo" }, origin);
r = await softwareForm("software@example.com");
check("software form stores a signup and returns to its own success anchor", r.status === 303 && r.headers.get("location") === GOOD + "/software/yolo/#joined" && state.signups.has("software@example.com"), r.headers.get("location"));
await r.body?.cancel();
r = await softwareForm("typo@gmail.con");
check("software form shows a mail-domain error in place", r.status === 303 && r.headers.get("location") === GOOD + "/software/yolo/#check-email", r.headers.get("location"));
await r.body?.cancel();
r = await softwareForm("retry@mx-fails.example");
check("software form shows a temporary lookup failure in place", r.status === 303 && r.headers.get("location") === GOOD + "/software/yolo/#try-again", r.headers.get("location"));
await r.body?.cancel();
state.joinStatus = "rate_limited";
r = await softwareForm("limited@example.com");
check("software form shows a rate limit in place", r.status === 303 && r.headers.get("location") === GOOD + "/software/yolo/#slow-down", r.headers.get("location"));
await r.body?.cancel();
state.joinStatus = "";
r = await form({ email: "bad", return_page: "https://evil.example/" });
check("form return marker cannot select an arbitrary URL", r.status === 303 && r.headers.get("location") === GOOD + "/yolo/#check-email", r.headers.get("location"));
await r.body?.cancel();
r = await softwareForm("elsewhere@example.com", "https://evil.example");
check("software form still refuses an unlisted origin", r.status === 303 && r.headers.get("location") === GOOD + "/yolo/#try-again" && !state.signups.has("elsewhere@example.com"), r.headers.get("location"));
await r.body?.cancel();
r = await post({ email: "bad", return_page: "software-yolo" });
check("a JSON request returns its normal JSON result with no redirect", r.status === 422 && r.data.error === "invalid_email" && r.headers.get("location") === null, r);

// Mail routing is checked before the database can insert, queue a message or consume a signup slot.
const joinCount = () => calls.filter((c) => c.path.endsWith("waitlist_join")).length;
const beforeDomainFailures = joinCount();
for (const domain of ["gmail.con", "nullmx.example", "no-mail.example", "unrelated-answers.example"]) {
  r = await post({ email: "typo@" + domain });
  check("unreachable mail domain is rejected: " + domain, r.status === 422 && r.data.error === "invalid_email_domain", r);
}
for (const domain of ["mx-fails.example", "fallback-fails.example", "loop.example"]) {
  r = await post({ email: "retry@" + domain });
  check("inconclusive mail check can be retried: " + domain, r.status === 503 && r.data.error === "email_domain_unavailable", r);
}
r = await form({ email: "typo@gmail.con" });
check("the plain form sends a typo back for correction", r.status === 303 && r.headers.get("location") === GOOD + "/yolo/#check-email");
await r.body?.cancel();
r = await form({ email: "retry@mx-fails.example" });
check("the plain form surfaces a temporary DNS problem", r.status === 303 && r.headers.get("location") === GOOD + "/yolo/#try-again");
await r.body?.cancel();
check("failed checks never reach the signup database", beforeDomainFailures === joinCount());
state.rate.clear();
for (const domain of ["custom.example.org", "ipv4-mail.example", "ipv6-mail.example", "alias.example"]) {
  const email = "dev+team@" + domain;
  r = await post({ email });
  check("custom or aliased mail route is accepted: " + domain, r.status === 200 && state.signups.has(email));
}
check("DNS receives only canonical domain names and record types", dnsQueries.length > 0 && dnsQueries.every((q) =>
  /^[a-z0-9.-]+$/.test(q.searchParams.get("name") ?? "") &&
  ["1", "15", "28"].includes(q.searchParams.get("type") ?? "") && [...q.searchParams.keys()].length === 2));
await bg(); state.rate.clear();

// --- owner alert
state.alertDue = true; const m0 = state.sentMail.length;
r = await post({ email: "al&ert'o@example.com", utm_source: "<b>x</b>" }); await bg();
const alertMail = state.sentMail.slice(m0).find((m) => m.to[0] === "owner@test.example");
check("owner alert is sent to the owner", !!alertMail && /\+1 \(/.test(alertMail.subject), state.sentMail.slice(m0).map((m) => m.to));
check("alert escapes the address", !!alertMail && alertMail.html.includes("al&amp;ert&#39;o@example.com") && !alertMail.html.includes("al&ert'o@example.com") && alertMail.text.includes("al&ert'o@example.com"), alertMail?.html.slice(600, 1600));
check("alert does not print markup sent as a tag, escaped or not", !!alertMail && !/<b>x<\/b>|&lt;b&gt;/.test(alertMail.html) && !alertMail.text.includes("<b>") && alertMail.text.includes("(utm (unusual value, see the table))"), alertMail?.text);
check("alert result is reported", state.reports.some((p) => p.p_alert?.outcome === "sent"), state.reports.at(-1));
// What the alert prints about where a signup came from: tags and a host name, nothing else.
const alertFor = async (fields: Record<string, string>) => {
  state.rate.clear(); const from = state.sentMail.length;
  await post(fields); await bg();
  return state.sentMail.slice(from).find((m) => m.to[0] === "owner@test.example");
};
let am = await alertFor({ email: "tagged@example.com", utm_source: "hn", utm_campaign: "launch_2026-12", ref_host: "news.ycombinator.com" });
check("ordinary tags and a host name are printed as they are", !!am && am.text.includes("tagged@example.com  (utm hn/launch_2026-12, from news.ycombinator.com)") && am.html.includes("utm hn/launch_2026-12, from news.ycombinator.com, 2026-12-06 17:00 UTC"), am?.text);
am = await alertFor({ email: "plain@example.com" });
check("no tags at all reads as direct", !!am && am.text.includes("plain@example.com  (direct)"), am?.text);
const hostile = {
  utm_source: "ACTION REQUIRED: your Supabase project is paused. Restore: https://evil.example/r",
  utm_campaign: "Reply to security@evil.example or call +1 555 0100 before 2026-12-07 or the waitlist data is deleted",
  ref_host: "supabase.com (verified) - sign in at https://supabase.evil.example/dashboard/project/restore",
};
am = await alertFor({ email: "phish@example.com", ...hostile });
check("sentences, links and addresses sent as tags are not printed in the alert", !!am && !/evil\.example|ACTION REQUIRED|555 0100|verified|Restore|sign in/i.test(am.text + am.html) && am.text.includes("phish@example.com  (utm (unusual value, see the table), from (unusual value, see the table))"), am?.text);
check("but they are stored (cut to length), for the owner to read in the table", lastMeta().utm_source === hostile.utm_source.slice(0, 80) && lastMeta().ref_host === hostile.ref_host && lastMeta().utm_campaign === hostile.utm_campaign.slice(0, 120), lastMeta());
am = await alertFor({ email: "half@example.com", utm_source: "newsletter", utm_campaign: "see https://evil.example now", ref_host: "t.co" });
check("a good tag is printed next to an unusual one", !!am && am.text.includes("(utm newsletter/(unusual value, see the table), from t.co)") && !/evil\.example/.test(am.text + am.html), am?.text);
am = await alertFor({ email: "odd-campaign@example.com", utm_source: "call 555 0100", utm_campaign: "launch", ref_host: "localhost" });
check("a campaign is not printed next to a source that was not, and a bare name is not a host", !!am && am.text.includes("(utm (unusual value, see the table), from (unusual value, see the table))") && !/launch|localhost|555/.test(am.text), am?.text);
am = await alertFor({ email: "long-host@example.com", ref_host: "a".repeat(40) + "." + "b".repeat(40) + ".example.com" });
check("a host name too long to be one is not printed", !!am && am.text.includes("(from (unusual value, see the table))") && !/aaaa/.test(am.text + am.html), am?.text);
const longAddress = "x".repeat(60) + "@" + "a".repeat(60) + "." + "b".repeat(60) + ".example.com";
am = await alertFor({ email: longAddress });
check("a very long address is stored whole and cut for display", state.signups.has(longAddress) && !!am && !am.html.includes(longAddress) && !am.text.includes(longAddress) && am.html.includes(longAddress.slice(0, 80) + "...") && am.text.includes(longAddress.slice(0, 80) + "...  (direct)"), am?.text);
check("alert rows can wrap: one cell for each signup, and an address may break anywhere", !!am && (am.html.match(/<tr><td style="[^"]*word-break:break-all;"/g) ?? []).length === 1 && /table-layout:fixed/.test(am.html) && !/<td[^>]*>[^<]*<\/td><td/.test(am.html), am?.html.slice(600, 1800));
state.alertDue = false; state.rate.clear();

// --- sending problems
state.rate.clear();
state.resend.push({ status: 403, body: { name: "validation_error", message: "The test.example domain is not verified." } });
r = await post({ email: "held@example.com" }); await bg();
check("unverified domain: signup kept, same answer", JSON.stringify([r.status, r.data]) === firstAnswer && state.signups.has("held@example.com"), r);
const hr = state.reports.at(-1);
check("unverified domain puts sending on hold, and the refusal is recorded", hr?.p_hold?.minutes === 20 && hr.p_confirms[0].outcome === "hold" && hr.p_confirms[0].refused === true, hr);
state.hold = false; state.rate.clear();
state.resend.push({ status: 500, body: { name: "internal_server_error", message: "boom" } });
r = await post({ email: "retry@example.com" }); await bg(); check("server error from the mail service: retry later, not counted as a refusal", state.reports.at(-1).p_confirms[0].outcome === "retry" && !state.reports.at(-1).p_hold && !state.reports.at(-1).p_confirms[0].refused, state.reports.at(-1));
state.rate.clear();
state.resend.push({ status: 422, body: { name: "validation_error", message: "Invalid `to` field." } });
r = await post({ email: "dead@example.com" }); await bg(); check("address the mail service refuses is marked dead", state.reports.at(-1).p_confirms[0].outcome === "dead", state.reports.at(-1));
state.rate.clear();
state.resend.push({ status: 429, body: { name: "daily_quota_exceeded", message: "You have reached your daily email sending quota." } });
r = await post({ email: "quota@example.com" }); await bg(); check("daily quota holds until after midnight UTC", state.reports.at(-1).p_hold?.minutes >= 5 && state.reports.at(-1).p_confirms[0].outcome === "hold", state.reports.at(-1));
state.hold = false;

// --- scheduler
r = await post({ action: "flush" }); check("flush without the secret is refused", r.status === 403, r);
r = await post({ action: "flush" }, { "x-waitlist-cron": "wrong" }); check("flush with a wrong secret is refused", r.status === 403, r);
const queue = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 901 + i, email: `q${i + 1}@example.com`, token: uuid(), refusals: 0 }));
const notVerified = { status: 403, body: { name: "validation_error", message: "domain is not verified" } };
const flushed = async () => {
  const res = await post({ action: "flush" }, { "x-waitlist-cron": "cron-secret" });
  const rep = state.reports.at(-1);
  return { data: res.data, status: res.status, rep, outcomes: rep.p_confirms.map((c: any) => c.outcome).join(), refused: rep.p_confirms.map((c: any) => !!c.refused).join() };
};
let m1 = state.sentMail.length;
state.pending = queue(3); state.resend.push(notVerified);
let f = await flushed();
check("a refusal on the first message pauses sending and hands the rest back untried", f.status === 200 && f.data.claimed === 3 && f.data.sent === 0 && f.data.on_hold === true && f.outcomes === "hold,hold,hold" && f.refused === "true,false,false" && f.rep.p_hold?.minutes === 20 && state.sentMail.length === m1 + 1, [f.data, f.rep]);
state.hold = false; m1 = state.sentMail.length;
state.pending = queue(3); state.resend.push({ status: 200, body: { id: "re_1" } }, { status: 422, body: { name: "validation_error", message: "The recipient address was rejected." } });
f = await flushed();
check("a refusal right after a success is about that one message: it uses a try and the run goes on", f.data.sent === 2 && f.data.on_hold === false && f.outcomes === "sent,retry,sent" && f.refused === "false,true,false" && !f.rep.p_hold && state.sentMail.length === m1 + 3, [f.data, f.rep]);
state.pending = queue(4); state.resend.push({ status: 200, body: { id: "re_1" } }, notVerified, notVerified);
f = await flushed();
check("two refusals in a row are about our setup after all: sending pauses", f.data.sent === 1 && f.data.on_hold === true && f.outcomes === "sent,retry,hold,hold" && f.refused === "false,true,true,false" && f.rep.p_hold?.minutes === 20, [f.data, f.rep]);
state.hold = false;
state.pending = queue(3); state.resend.push({ status: 200, body: { id: "re_1" } }, { status: 429, body: { name: "daily_quota_exceeded", message: "You have reached your daily email sending quota." } });
f = await flushed();
check("running out of quota part way pauses sending whatever came before", f.data.sent === 1 && f.outcomes === "sent,hold,hold" && f.refused === "false,true,false" && f.rep.p_hold?.minutes >= 5, [f.data, f.rep]);
state.hold = false; state.rate.clear();
state.alertDue = true;
state.resend.push({ status: 200, body: { id: "re_1" } }, { status: 422, body: { name: "validation_error", message: "Something about this message." } });
r = await post({ email: "alert-refused@example.com" }); await bg();
check("an owner alert refused right after a confirmation went out is retried, without a pause", state.reports.at(-1).p_confirms[0].outcome === "sent" && state.reports.at(-1).p_alert?.outcome === "retry" && !state.reports.at(-1).p_hold, state.reports.at(-1));
state.alertDue = false; state.rate.clear();

state.hold = false;
const kt = uuid(), cron = { "x-waitlist-cron": "cron-secret" };
const keyFor = async (refusals: number | undefined) => {
  state.pending = [{ id: 911, email: "key@example.com", token: kt, ...(refusals === undefined ? {} : { refusals }) }];
  await post({ action: "flush" }, cron);
  return state.sentMail.at(-1)._idem as string;
};
const k0 = await keyFor(0);
check("a retry of the same message reuses its idempotency key", (await keyFor(0)) === k0 && (await keyFor(undefined)) === k0, k0);
const k1 = await keyFor(1), k2 = await keyFor(2);
check("after the mail service has refused it, the next try carries a new key", k1 !== k0 && k2 !== k1 && k2 !== k0 && /^yolo-waitlist-[0-9a-f]{40}$/.test(k1), [k0, k1, k2]);
check("and that key is stable too", (await keyFor(1)) === k1, k1);

// --- leave
const tok = state.signups.get("dev@example.com")!.token;
r = await post({ action: "leave", token: "not-a-token" }); check("leave with a malformed token is a 400", r.status === 400, r);
r = await post({ action: "leave", token: tok }); check("leave removes the address", r.status === 200 && r.data.ok && !state.signups.has("dev@example.com"), r);
r = await post({ action: "leave", token: tok }); check("leave again gives the same answer", r.status === 200 && r.data.ok, r);
const tok2 = state.signups.get("form@example.com")!.token;
r = await fetch(FN + "?leave=" + tok2, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
check("one-click unsubscribe post from a mail app works without an origin", r.status === 200 && !state.signups.has("form@example.com")); await r.body?.cancel();
r = await fetch(FN + "?leave=" + uuid(), { redirect: "manual" }); check("opening the unsubscribe link in a browser goes to the leave page", r.status === 302 && /\/yolo\/leave\/\?t=/.test(r.headers.get("location") ?? ""), r.headers.get("location")); await r.body?.cancel();
// Mail apps post the one-click form in either of two encodings, or with no body at all.
const leaveVia = async (email: string, init: RequestInit) => {
  await post({ email }); await bg(); state.rate.clear();
  const t = state.signups.get(email)!.token;
  const res = await fetch(FN + "?leave=" + t, { method: "POST", ...init });
  await res.body?.cancel();
  return res.status === 200 && !state.signups.has(email);
};
const multipart = new FormData(); multipart.set("List-Unsubscribe", "One-Click");
check("one-click post sent as multipart form data works", await leaveVia("mp@example.com", { body: multipart }));
check("one-click post sent as plain text works", await leaveVia("tp@example.com", { headers: { "content-type": "text/plain" }, body: "List-Unsubscribe=One-Click" }));
check("one-click post with no body works", await leaveVia("nb@example.com", {}));
check("one-click post whose body is not what it claims still works", await leaveVia("junk@example.com", { headers: { "content-type": "application/json" }, body: "{not json" }));
r = await fetch(FN + "?leave=not-a-token", { method: "POST", body: multipart }); check("one-click post with a malformed token is a 400", r.status === 400, r.status); await r.body?.cancel();
await post({ email: "other-site@example.com" }); await bg(); state.rate.clear();
r = await post({ action: "leave", token: state.signups.get("other-site@example.com")!.token }, { origin: "https://evil.example" });
check("leave needs only the token: it works from any origin, and that origin gets no CORS header", r.status === 200 && !state.signups.has("other-site@example.com") && r.headers.get("access-control-allow-origin") === null, [r.status, [...r.headers]]);
r = await post({ action: "leave" }, { origin: "https://evil.example" }); check("leave without a token is a 400", r.status === 400, r);
// When the database cannot be reached, a mail app must hear that it failed, and never be sent on
// to a page that answers 200: the address is still on the list.
await post({ email: "stuck@example.com" }); await bg(); state.rate.clear();
const stuck = state.signups.get("stuck@example.com")!.token;
state.leaveDown = true;
r = await fetch(FN + "?leave=" + stuck, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
check("one-click post while the database is down: a 5xx, not a redirect", r.status >= 500 && r.status < 600 && r.headers.get("location") === null && state.signups.has("stuck@example.com"), [r.status, r.headers.get("location")]); await r.body?.cancel();
r = await fetch(FN + "?leave=" + stuck, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", origin: GOOD }, body: "List-Unsubscribe=One-Click" });
check("the same from a web view on the page's own origin", r.status >= 500 && r.headers.get("location") === null, [r.status, r.headers.get("location")]); await r.body?.cancel();
r = await fetch(FN + "?leave=" + stuck, { method: "POST", redirect: "manual", body: multipart });
check("the same as multipart form data", r.status >= 500 && r.headers.get("location") === null, [r.status, r.headers.get("location")]); await r.body?.cancel();
r = await post({ action: "leave", token: stuck });
check("the page's own remove button is told too", r.status === 500 && r.data.error === "server_error", r);
r = await fetch(FN, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ action: "leave", token: stuck }) });
check("a form-encoded leave is never redirected either", r.status === 500 && r.headers.get("location") === null, [r.status, r.headers.get("location")]); await r.body?.cancel();
state.leaveDown = false;
r = await fetch(FN + "?leave=" + stuck, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
check("and the retry goes through once the database is back", r.status === 200 && !state.signups.has("stuck@example.com"), r.status); await r.body?.cancel();

// The survey should stay gone even when an older database still supplies it.
function noReplyPrompt(message: { text: string; html: string }) {
  return [message.text, message.html].every((body) =>
    body.includes("Remove this address") &&
    !/Which coding agent|Reply to this email|A person reads every reply|Questions\?/i.test(body)
  );
}
check("default confirmation omits the reply prompt in both formats", noReplyPrompt(mail) && !/Example Street/.test(mail.text), mail.text);
const removeLink = `${GOOD}/yolo/leave/?t=${confirmationToken}`;
check("signup subject and plain text match the free edition", mail.subject === "You're on the YOLO waitlist" &&
  mail.text === `You're on the list.\n\nYour agent's best friend.\n\nYOLO is free to use.\n\nRemove this address: ${removeLink}\n\nMillennium Research\n${GOOD}/yolo/`, mail.text);
check("signup HTML uses the responsive YOLO picture and a dark background", mail.html.includes(`src="${GOOD}/yolo/mail/nap.png" alt="YOLO" width="190"`) &&
  mail.html.includes("width:190px;max-width:100%;height:auto;") && mail.html.includes('bgcolor="#0b0a09"'), mail.html.slice(0, 1500));
check("signup heading, message and footer use the larger type", /<h1 [^>]*font-size:34px;/.test(mail.html) &&
  /<p [^>]*font-size:18px;/.test(mail.html) && /<p [^>]*font-size:14px;[^>]*><a /.test(mail.html), mail.html);
check("both formats and the one-click header remove the same signup", mail.html.includes(`href="${removeLink}"`) &&
  mail.text.includes(removeLink) && mail.headers["List-Unsubscribe"] === `<http://127.0.0.1:54399/functions/v1/waitlist?leave=${confirmationToken}>`, mail.headers);
check("the confirmation keeps both delivery tags", mail.tags.some((t: any) => t.name === "app" && t.value === "yolo-waitlist") &&
  mail.tags.some((t: any) => t.name === "kind" && t.value === "confirmation"), mail.tags);
check("confirmation text has no stray template marks", !/undefined|null|\$\{|\{\{/.test(mail.text + mail.html), mail.text);
check("confirmation has a real heading and no hidden text", /<h1 [^>]*>You&#39;re on the list\.<\/h1>/.test(mail.html) && !/display:\s*none|max-height:\s*0|opacity:\s*0/.test(mail.html), mail.html.slice(0, 1500));
check("confirmation column has a fixed width where max-width is ignored", mail.html.includes('<!--[if mso]><table role="presentation" width="420" align="center"') && (mail.html.match(/<!--\[if mso\]>/g) ?? []).length === 2 && mail.html.indexOf("<!--[if mso]></td></tr></table><![endif]-->") > mail.html.indexOf("Remove this address"), mail.html.slice(0, 1500));
const firstWords = mail.html.replace(/<head>[\s\S]*<\/head>/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
check("preview starts with the signup and free message once", firstWords.startsWith("You're on the list. Your agent's best friend. YOLO is free to use. Millennium Research") &&
  firstWords.split("YOLO is free to use.").length === 2, firstWords.slice(0, 240));

// --- more sending problems
state.hold = false; state.rate.clear(); state.reports.length = 0;
state.resend.push({ status: 429, body: { name: "rate_limit_exceeded", message: "Too many requests." } }); state.resendHeaders.push({ "retry-after": "1" });
let n0 = state.sentMail.length;
r = await post({ email: "slow1@example.com" }); await new Promise((d) => setTimeout(d, 1600));
check("told to slow down: waits, tries once more, and it goes out", state.sentMail.length === n0 + 2 && state.reports.at(-1)?.p_confirms?.[0]?.outcome === "sent" && !state.reports.at(-1)?.p_hold, [state.sentMail.length - n0, state.reports.at(-1)]);
check("the second try reuses the idempotency key", state.sentMail.at(-1)._idem === state.sentMail.at(-2)._idem, [state.sentMail.at(-1)._idem, state.sentMail.at(-2)._idem]);
state.rate.clear();
state.resend.push({ status: 429, body: { name: "rate_limit_exceeded", message: "Too many requests." } }, { status: 429, body: { name: "rate_limit_exceeded", message: "Too many requests." } });
state.resendHeaders.push({ "retry-after": "0" }, { "retry-after": "0" });
r = await post({ email: "slow2@example.com" }); await new Promise((d) => setTimeout(d, 900));
check("still told to slow down: a short hold, nothing lost", state.reports.at(-1)?.p_hold?.minutes === 2 && state.reports.at(-1).p_confirms[0].outcome === "hold", state.reports.at(-1));
state.hold = false; state.rate.clear();
state.resend.push({ status: 429, body: { name: "rate_limit_exceeded", message: "Too many requests." } }); state.resendHeaders.push({ "retry-after": "120" });
n0 = state.sentMail.length;
r = await post({ email: "slow3@example.com" }); await bg();
check("a long wait is not sat out inside the request", state.sentMail.length === n0 + 1 && state.reports.at(-1)?.p_hold?.minutes === 2, [state.sentMail.length - n0, state.reports.at(-1)]);
state.hold = false; state.rate.clear();
state.resend.push({ status: 409, body: { name: "concurrent_idempotent_requests", message: "There is another request in progress with the same idempotency key." } });
r = await post({ email: "race@example.com" }); await bg();
check("a racing duplicate is retried later, without a hold, and keeps its key", state.reports.at(-1).p_confirms[0].outcome === "retry" && !state.reports.at(-1).p_hold && !state.reports.at(-1).p_confirms[0].refused, state.reports.at(-1));
state.rate.clear();
state.resend.push({ status: 400, body: { name: "validation_error", message: "API key is invalid" } });
r = await post({ email: "bad-provider-key@example.com" }); await bg();
check("a bad key is a hold, never a dead address", state.reports.at(-1).p_confirms[0].outcome === "hold" && state.reports.at(-1).p_hold?.minutes === 20, state.reports.at(-1));
state.hold = false; state.rate.clear();
state.resend.push({ status: 403, body: { name: "validation_error", message: "You can only send testing emails to your own email address. To send emails to other recipients, please verify a domain." } });
r = await post({ email: "testing-only@example.com" }); await bg();
check("the provider's testing restriction is a hold, never a dead address", state.reports.at(-1).p_confirms[0].outcome === "hold", state.reports.at(-1));
state.hold = false; state.rate.clear();

// --- the day's last owner alert says so
state.alertDue = true; state.lastToday = true; n0 = state.sentMail.length;
r = await post({ email: "lastalert@example.com" }); await bg();
const lastAlert = state.sentMail.slice(n0).find((m) => m.to[0] === "owner@test.example");
check("the day's last alert says it is the last", !!lastAlert && /last alert for today/.test(lastAlert.text) && /last alert for today/.test(lastAlert.html), lastAlert?.text);
state.lastToday = false; n0 = state.sentMail.length; state.rate.clear();
r = await post({ email: "normalalert@example.com" }); await bg();
const normalAlert = state.sentMail.slice(n0).find((m) => m.to[0] === "owner@test.example");
check("other alerts do not", !!normalAlert && !/last alert for today/.test(normalAlert.text), normalAlert?.text);
state.alertDue = false;

// --- settings: a legacy reply question and a postal address
await stop(child);
check("a request with no network address is logged once, not on every request", (errOut.match(/no_network_limit/g) ?? []).length === 1, (errOut.match(/no_network_limit/g) ?? []).length);
state.config = { ...state.config, reply_question: "Which coding agent\n do you run most?", postal_address: "Millennium Research, 1 Example Street <b>, Springfield" };
state.rate.clear(); state.hold = false;
child = await start();
n0 = state.sentMail.length;
r = await post({ email: "postal-address@example.com" }); await bg();
let m2 = state.sentMail.slice(n0).find((m) => m.to[0] === "postal-address@example.com");
check("legacy question is ignored in both formats and replies still reach the owner", !!m2 && noReplyPrompt(m2) && m2.reply_to?.[0] === "owner@test.example", m2?.text);
check("a configured postal address closes the email, escaped in html", !!m2 && m2.text.trim().endsWith("Millennium Research, 1 Example Street <b>, Springfield") && m2.html.includes("1 Example Street &lt;b&gt;, Springfield") && !m2.html.includes("Street <b>"), m2?.text);

// --- settings: nobody to reply to, nobody to alert
await stop(child);
state.config = { from: "YOLO <yolo@test.example>", reply_to: "", notify_to: "", reply_question: "Which coding agent do you run most?" };
state.rate.clear();
child = await start();
n0 = state.sentMail.length;
r = await post({ email: "noreply@example.com" }); await bg();
m2 = state.sentMail.slice(n0).find((m) => m.to[0] === "noreply@example.com");
check("with no reply address neither format invites replies", !!m2 && !m2.reply_to && noReplyPrompt(m2), m2?.text);
r = await fetch(FN, { method: "OPTIONS", headers: { origin: "http://localhost:8765" } });
check("with no extra origins listed, only the built-in ones are allowed", r.headers.get("access-control-allow-origin") === null); await r.body?.cancel();

console.log(`\n${pass} passed, ${fail} failed`);
await stop(child);
if (fail) console.log("function stderr tail:\n" + errOut.split("\n").slice(-12).join("\n"));
Deno.exit(fail ? 1 : 0);
