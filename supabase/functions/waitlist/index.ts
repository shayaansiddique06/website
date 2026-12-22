// YOLO waitlist endpoint.
//
//   POST {email, ...}              add an address, send its confirmation, tell the owner
//   POST {action: "answer", key, agent}   the optional question asked after joining
//   POST {action: "leave", token}  delete an address (also accepts one-click unsubscribe posts)
//   POST {action: "flush"}         scheduler only: send whatever is still unsent
//
// The page posts here with fetch, or as a plain form when scripts are off. The function is
// public (verify_jwt = false), so it checks the caller's origin itself and never trusts input.
// All storage goes through the public.waitlist_* database functions, which only the project's
// secret key can call. Nothing here needs a dependency.
//
// Joining gets the same answer whether the address is new or was already on the list, and the
// emails go out after that answer has been sent. The page can therefore not be used to find out
// who has joined.

const SITE = "https://www.millenniumresearch.ai";
const PAGE = "/yolo/";

// Where the page is served from. Any other origin (a preview deployment, a local server) is
// accepted only while it is listed under `extra_origins` in the waitlist.config table.
const ALLOWED_ORIGINS = new Set([
  "https://www.millenniumresearch.ai",
  "https://millenniumresearch.ai",
  "https://website-five-pearl-80.vercel.app",
]);

const MAX_BODY = 4096;

// ----------------------------------------------------------------------------------------------
// database access
// ----------------------------------------------------------------------------------------------

function secretKey(): { key: string; jwt: boolean } {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, unknown>;
    const named = typeof keys.default === "string" && keys.default
      ? keys.default
      : Object.values(keys).find((v) => typeof v === "string" && v);
    if (typeof named === "string") return { key: named, jwt: false };
  } catch { /* fall through to the legacy key */ }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return { key: legacy, jwt: true };
  throw new Error("no secret key in the function environment");
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { key, jwt } = secretKey();
  const headers: Record<string, string> = { "content-type": "application/json", apikey: key };
  if (jwt) headers.authorization = `Bearer ${key}`;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers,
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`rpc ${fn} failed: ${res.status} ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

type Runtime = {
  from: string;
  replyTo: string;
  notifyTo: string;
  resendKey: string;
  ipSalt: string;
  cronSecret: string;
  extraOrigins: Set<string>;
  postalAddress: string;
};

let cached: { at: number; value: Runtime } | null = null;

async function runtime(): Promise<Runtime> {
  if (cached && Date.now() - cached.at < 60_000) return cached.value;
  const r = await rpc<{
    config: Record<string, string>;
    resend_api_key: string | null;
    ip_salt: string | null;
    cron_secret: string | null;
  }>("waitlist_runtime", {});
  const value: Runtime = {
    from: r.config.from || "YOLO <yolo@millenniumresearch.ai>",
    replyTo: r.config.reply_to || "",
    notifyTo: r.config.notify_to || "",
    // An Edge Function secret, if someone sets one, wins over the key kept in Vault.
    resendKey: Deno.env.get("RESEND_API_KEY") || r.resend_api_key || "",
    ipSalt: r.ip_salt || "",
    cronSecret: r.cron_secret || "",
    extraOrigins: new Set(
      (r.config.extra_origins || "").split(/[\s,]+/).filter((o) => /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(o)),
    ),
    postalAddress: oneLine(r.config.postal_address, 200),
  };
  cached = { at: Date.now(), value };
  return value;
}

// ----------------------------------------------------------------------------------------------
// small helpers
// ----------------------------------------------------------------------------------------------

// The headers every answer carries. `origin` is set only when the caller's origin is allowed.
function baseHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    vary: "Origin",
  };
  if (origin) {
    h["access-control-allow-origin"] = origin;
    h["access-control-allow-methods"] = "POST, OPTIONS";
    h["access-control-allow-headers"] = "content-type";
    h["access-control-max-age"] = "86400";
  }
  return h;
}

// Reads at most `max` bytes of the request body. Returns null when there is more than that.
async function readBody(req: Request | Response, max: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return new TextDecoder().decode(all);
}

// Returns the address as it will be stored, or "" if it is not one we can send to.
function emailOf(raw: string): string {
  // An address pasted from a chat app or a web page can carry characters nobody can see.
  const e = raw.replace(/^[\p{Cf}\s]+|[\p{Cf}\s]+$/gu, "");
  if (e.length < 6 || e.length > 254) return "";
  const at = e.indexOf("@");
  if (at < 1 || at !== e.lastIndexOf("@")) return "";
  const local = e.slice(0, at).replace(/\p{Cf}/gu, "");
  let domain = e.slice(at + 1);
  if (local.length > 64 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return "";
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return "";
  // A domain written in another script is stored the way mail servers spell it (xn--...).
  if (/[^\x00-\x7f]/.test(domain)) {
    if (/[\s\/?#@:\\\[\]%]/.test(domain)) return "";
    try { domain = new URL(`http://${domain}`).hostname; } catch { return ""; }
  }
  const ok = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,24}|xn--[A-Za-z0-9-]{0,58}[A-Za-z0-9])$/.test(domain);
  const out = `${local}@${domain}`;
  return ok && out.length <= 254 ? out : "";
}

type DnsRecord = { name: string; type: number; data: string };
type MailRoute = "valid" | "invalid" | "unavailable";
const dnsName = (name: string) => name.toLowerCase().replace(/\.$/, "");

// A recursive resolver follows aliases. Only accept records for the queried name or its
// canonical name, and only send the domain to the resolver. Never connect to a submitted host.
async function mailDns(domain: string, type: number, signal: AbortSignal): Promise<string[] | null> {
  const url = new URL(Deno.env.get("WAITLIST_DNS_URL") || "https://cloudflare-dns.com/dns-query");
  url.searchParams.set("name", domain);
  url.searchParams.set("type", String(type));
  const res = await fetch(url, { headers: { accept: "application/dns-json" }, redirect: "error", signal });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error("DNS resolver unavailable");
  }
  const raw = await readBody(res, 128 * 1024);
  if (!raw) throw new Error("Missing DNS response");
  const dns = JSON.parse(raw);
  if (dns.TC || (dns.Status !== 0 && dns.Status !== 3)) throw new Error("DNS lookup incomplete");
  if (dns.Status === 3) return null;
  const answers: DnsRecord[] = dns.Answer ?? [];
  let name = domain;
  const seen = new Set<string>();
  for (;;) {
    if (seen.has(name) || seen.size >= 16) throw new Error("DNS alias chain incomplete");
    seen.add(name);
    const records = answers.filter((r) => dnsName(r.name) === name);
    const alias = records.find((r) => r.type === 5);
    if (!alias) return records.filter((r) => r.type === type).map((r) => r.data);
    name = dnsName(alias.data);
  }
}

async function domainMailRoute(domain: string): Promise<MailRoute> {
  const deadline = AbortSignal.timeout(4000);
  try {
    const mx = await mailDns(domain, 15, deadline);
    if (mx === null) return "invalid";
    // A root exchange ("0 .") explicitly declines mail. If mixed with ordinary MX entries,
    // SMTP clients use the ordinary entries.
    if (mx.length) return mx.some((r) => /^\d+\s+[^.\s]\S*$/.test(r)) ? "valid" : "invalid";
    // With no MX, SMTP falls back to delivery to the domain's own IPv4 or IPv6 address.
    const addresses = await Promise.allSettled([mailDns(domain, 1, deadline), mailDns(domain, 28, deadline)]);
    if (addresses.some((r) => r.status === "fulfilled" && r.value?.length)) return "valid";
    return addresses.every((r) => r.status === "fulfilled") ? "invalid" : "unavailable";
  } catch {
    return "unavailable";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The answers the page offers to "Which coding agent do you use most?" (ASK_CHOICES in
// yolo-src/copy.py). Nothing else is stored.
const AGENT_ANSWERS = new Set(["claude-code", "codex", "gemini-cli", "github-copilot", "grok-build", "opencode", "other", "none"]);

function clip(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function oneLine(v: unknown, max: number): string {
  return clip(typeof v === "string" ? v.replace(/\s+/g, " ") : "", max);
}

// Free text sent by the page (campaign tags, the referring site). It ends up in the database and
// in the owner's alert, so it is kept to one printable line and cut by character, never through
// the middle of one.
function note(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  // Drop what cannot be stored: half of a broken character pair, and the mark left behind by
  // bytes that were not text.
  const kept = Array.from(v).filter((ch) => {
    const code = ch.codePointAt(0) ?? 0;
    return !(code >= 0xd800 && code <= 0xdfff) && code !== 0xfffd;
  }).join("");
  // Control characters, the invisible marks that reorder or hide text, and every kind of white
  // space become single spaces.
  return Array.from(kept.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim()).slice(0, max).join("").trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The network an address belongs to, at two sizes, each with its own counter.
//   narrow: one connection. An IPv4 address as it is; an IPv6 address as its /64, because a single
//           machine can use any address in its /64.
//   wide:   the block around it that one sender can hold: an IPv4 /24, an IPv6 /48. Without it,
//           a sender with a routed /48 would get a fresh allowance on every request.
function networksOf(ip: string): { narrow: string; wide: string } {
  let s = ip.toLowerCase().split("%")[0];
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) s = mapped[1];
  if (!s.includes(":")) {
    const p = s.split(".");
    return { narrow: s, wide: p.length === 4 ? `${p[0]}.${p[1]}.${p[2]}.0/24` : "" };
  }
  const [head, tail] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = (tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t])
    .map((g) => g.replace(/^0+(?=.)/, ""));
  return { narrow: groups.slice(0, 4).join(":") + "::/64", wide: groups.slice(0, 3).join(":") + "::/48" };
}

let warnedNoAddress = false;

// The visitor's network address is only ever used as a salted hash, to count attempts.
async function networkHashes(req: Request, salt: string): Promise<{ narrow: string; wide: string }> {
  // Set by the platform's edge from the connection itself. Nothing the caller sends is used:
  // forwarded-for lists start with whatever the caller put there.
  const ip = (req.headers.get("cf-connecting-ip") ?? "").trim();
  if (!ip || !salt) {
    // Without an address or a salt there is no per-network limit, only the hourly breaker.
    if (!warnedNoAddress) console.warn(JSON.stringify({ event: "no_network_limit", address: !!ip, salt: !!salt }));
    warnedNoAddress = true;
    return { narrow: "", wide: "" };
  }
  const n = networksOf(ip);
  const hash = async (v: string) => (v ? (await sha256Hex(`${salt}|${v}`)).slice(0, 32) : "");
  return { narrow: await hash(n.narrow), wide: await hash(n.wide) };
}

async function sameSecret(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const [x, y] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

// ----------------------------------------------------------------------------------------------
// email
// ----------------------------------------------------------------------------------------------

type Outcome = {
  outcome: "sent" | "retry" | "hold" | "dead";
  id?: string;
  error?: string;
  holdMinutes?: number;
  // The mail service said a definite no to this message: nothing went out.
  refused?: boolean;
  // That no could be about this one message rather than about our setup.
  maybeThisOne?: boolean;
};

type Message = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  reply_to?: string[];
  headers?: Record<string, string>;
  tags?: { name: string; value: string }[];
};

// `refusals` is how often the mail service has already said a definite no to this message.
async function send(rt: Runtime, msg: Message, refusals = 0): Promise<Outcome> {
  if (!rt.resendKey) return { outcome: "hold", error: "no Resend API key is configured", holdMinutes: 30 };
  const body = JSON.stringify(msg);
  // The same message is never sent twice, even if a retry races a slow first attempt: a retry
  // whose earlier result is unknown reuses the key. After a definite no (nothing went out) the
  // next try gets a new key, so a stored refusal is not played back to us.
  const idempotencyKey = `yolo-waitlist-${(await sha256Hex(refusals ? `${body}|${refusals}` : body)).slice(0, 40)}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(Deno.env.get("RESEND_API_URL") || "https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${rt.resendKey}`,
          "content-type": "application/json",
          "idempotency-key": idempotencyKey,
        },
        body,
        signal: AbortSignal.timeout(6000),
      });
      const text = await res.text();
      let data: { id?: string; message?: string; name?: string } = {};
      try { data = JSON.parse(text); } catch { /* keep the raw text */ }
      if (res.ok) return { outcome: "sent", id: data.id };

      const why = `${res.status} ${data.name ?? ""} ${data.message ?? text}`.replace(/\s+/g, " ").trim().slice(0, 300);
      // Out of quota: wait for it to reset.
      if (res.status === 429 && /daily/i.test(why)) return { outcome: "hold", error: why, holdMinutes: minutesToUtcMidnight(), refused: true };
      if (res.status === 429 && /monthly/i.test(why)) return { outcome: "hold", error: why, holdMinutes: 360, refused: true };
      if (res.status === 429) {
        // Too many requests in one second. Wait as long as we are told to, once.
        const wait = Number(res.headers.get("retry-after") ?? "1");
        if (attempt === 1 && wait >= 0 && wait <= 3) {
          await sleep(Math.max(wait, 0.3) * 1000);
          continue;
        }
        return { outcome: "hold", error: why, holdMinutes: 2, refused: true };
      }
      // This one address will never be accepted.
      if ((res.status === 400 || res.status === 422) && /invalid\W+to\b|`to`/i.test(data.message ?? "")) {
        return { outcome: "dead", error: why };
      }
      // An earlier attempt for the same message is still in flight.
      if (res.status === 409) return { outcome: "retry", error: why };
      // Anything else in the 4xx range is most likely ours to fix (unverified domain, bad key, bad
      // sender): pause all sending instead of burning attempts on every address.
      if (res.status >= 400 && res.status < 500) {
        return { outcome: "hold", error: why, holdMinutes: 20, refused: true, maybeThisOne: true };
      }
      return { outcome: "retry", error: why };
    } catch (e) {
      return { outcome: "retry", error: String(e).slice(0, 300) };
    }
  }
}

function minutesToUtcMidnight(): number {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5);
  return Math.max(5, Math.ceil((next - now.getTime()) / 60000));
}

function functionUrl(): string {
  return `${Deno.env.get("SUPABASE_URL")}/functions/v1/waitlist`;
}

// Older Outlook for Windows ignores max-width, so the text column gets a fixed-width table of its
// own there. Every other mail app skips these lines.
const msoOpen = (width: number): string =>
  `<!--[if mso]><table role="presentation" width="${width}" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->`;
const MSO_CLOSE = "<!--[if mso]></td></tr></table><![endif]-->";

// The words of the confirmation email, in one place.
const MAIL = {
  subject: "You're on the YOLO waitlist",
  heading: "You're on the list.",
  next: "You'll get one more email from us when YOLO opens up. Nothing before that.",
  what: "YOLO is a Mac menu-bar app that approves your coding agent's eligible routine actions while you're away, " +
    "then shows what it touched, with Undo for edits. It needs an Apple silicon Mac with macOS 14 or later.",
  leave: "You're getting this because this address joined the YOLO waitlist. Didn't sign up, or changed your mind?",
  leaveLink: "Remove this address",
  sign: "YOLO, by Millennium Research",
};

function confirmationEmail(rt: Runtime, to: string, token: string): Message {
  const leave = `${SITE}${PAGE}leave/?t=${token}`;
  const text = [
    MAIL.heading,
    "",
    MAIL.next,
    "",
    MAIL.what,
    "",
    `${MAIL.leave} ${MAIL.leaveLink}:`,
    leave,
    "",
    MAIL.sign,
    `${SITE}${PAGE}`,
    ...(rt.postalAddress ? [rt.postalAddress] : []),
  ].join("\n");

  const sans = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;";
  const flat = "margin-top:0;margin-right:0;margin-left:0;";
  const p = `style="${flat}margin-bottom:16px;${sans}font-size:16px;line-height:25px;color:#090a09;"`;
  const small = `style="${flat}margin-bottom:4px;${sans}font-size:13px;line-height:20px;color:#6b6a64;"`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="light">
<title>${esc(MAIL.subject)}</title>
</head>
<body style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;padding-top:0;padding-right:0;padding-bottom:0;padding-left:0;background-color:#f2f2ed;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f2f2ed" style="background-color:#f2f2ed;">
<tr><td align="center" style="padding-top:40px;padding-right:20px;padding-bottom:40px;padding-left:20px;">
${msoOpen(520)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
<tr><td style="padding-bottom:28px;font-family:'IBM Plex Mono',ui-monospace,Menlo,Consolas,'Courier New',monospace;font-size:24px;line-height:24px;letter-spacing:-1.5px;color:#090a09;">yolo</td></tr>
<tr><td>
<h1 style="${flat}margin-bottom:16px;${sans}font-size:26px;line-height:32px;font-weight:normal;letter-spacing:-0.5px;color:#090a09;">${esc(MAIL.heading)}</h1>
<p ${p}>${esc(MAIL.next)}</p>
<p ${p}>${esc(MAIL.what)}</p>
</td></tr>
<tr><td style="padding-top:20px;border-top-width:1px;border-top-style:solid;border-top-color:#d9d8d0;">
<p ${small}>${esc(MAIL.leave)} <a href="${leave}" style="color:#090a09;text-decoration:underline;">${esc(MAIL.leaveLink)}</a>.</p>
<p ${small}><a href="${SITE}${PAGE}" style="color:#6b6a64;text-decoration:underline;">${esc(MAIL.sign)}</a></p>
${rt.postalAddress ? `<p ${small}>${esc(rt.postalAddress)}</p>` : ""}
</td></tr>
</table>
${MSO_CLOSE}
</td></tr>
</table>
</body>
</html>`;

  return {
    from: rt.from,
    to: [to],
    subject: MAIL.subject,
    html,
    text,
    ...(rt.replyTo ? { reply_to: [rt.replyTo] } : {}),
    headers: {
      "List-Unsubscribe": `<${functionUrl()}?leave=${token}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    tags: [{ name: "app", value: "yolo-waitlist" }, { name: "kind", value: "confirmation" }],
  };
}

type AlertClaim = {
  through_id: number;
  count: number;
  total: number;
  // true when this alert uses up the day's allowance (see `alert_max_per_day`)
  last_today?: boolean;
  signups: {
    id: number; email: string; created_at: string; source: string | null; ref_host: string | null;
    utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  }[];
};

// What the alert may print about where a signup came from. The page sends short campaign tags and
// the host name of the linking site, but anyone can post other text in their place, and whatever
// is printed here reaches the owner from their own sender. So a value is shown only when it has
// the shape the page sends. Anything else is named as unusual; the value itself is in the table.
const TAG = /^[A-Za-z0-9][A-Za-z0-9_.+-]{0,39}$/;
const HOST = /^(?=.{4,80}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]{0,58}[a-z0-9])$/i;
const UNUSUAL = "(unusual value, see the table)";

function shown(v: string | null, shape: RegExp): string {
  return !v ? "" : shape.test(v) ? v : UNUSUAL;
}

// Long values are cut for display, by character.
function short(v: string, max: number): string {
  const chars = Array.from(v);
  return chars.length > max ? chars.slice(0, max).join("") + "..." : v;
}

function alertEmail(rt: Runtime, a: AlertClaim): Message {
  const where = (s: AlertClaim["signups"][number]) => {
    const source = shown(s.utm_source, TAG);
    // A campaign is only printed next to a source that was printed.
    const campaign = source && source !== UNUSUAL ? shown(s.utm_campaign, TAG) : "";
    const host = shown(s.ref_host, HOST);
    return [source && `utm ${source}${campaign ? "/" + campaign : ""}`, host && `from ${host}`]
      .filter(Boolean).join(", ") || "direct";
  };
  const when = (iso: string) => iso.replace("T", " ").slice(0, 16) + " UTC";
  const more = a.count > a.signups.length ? `And ${a.count - a.signups.length} more. ` : "";
  const foot = `${more}The full list is in Supabase, table waitlist.signups.` +
    (a.last_today ? " This is the last alert for today (UTC). Anyone who joins later today is in tomorrow's first one." : "");
  const text = [
    `${a.count} new on the YOLO waitlist. ${a.total} in total.`,
    "",
    ...a.signups.map((s) => `${when(s.created_at)}  ${short(s.email, 80)}  (${where(s)})`),
    "",
    foot,
  ].join("\n");

  // One cell for each signup: the address, and under it where it came from and when. An address
  // may break anywhere, so a long one cannot push the rest off a phone's screen.
  const sans = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;";
  const cell = `style="padding-top:8px;padding-right:0;padding-bottom:8px;padding-left:0;border-bottom-width:1px;border-bottom-style:solid;border-bottom-color:#d9d8d0;${sans}font-size:14px;line-height:20px;color:#090a09;word-break:break-all;"`;
  const sub = 'style="font-size:13px;color:#6b6a64;word-break:normal;word-wrap:break-word;"';
  const rows = a.signups.map((s) =>
    `<tr><td ${cell}>${esc(short(s.email, 80))}<br><span ${sub}>${esc(where(s))}, ${esc(when(s.created_at))}</span></td></tr>`
  ).join("\n");
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>YOLO waitlist</title></head>
<body style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;background-color:#f2f2ed;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f2f2ed" style="background-color:#f2f2ed;">
<tr><td align="center" style="padding-top:32px;padding-right:20px;padding-bottom:32px;padding-left:20px;">
${msoOpen(600)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
<tr><td style="padding-bottom:16px;${sans}font-size:20px;line-height:28px;color:#090a09;">${a.count} new on the YOLO waitlist. ${a.total} in total.</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;">
${rows}
</table></td></tr>
<tr><td style="padding-top:16px;${sans}font-size:13px;line-height:20px;color:#6b6a64;">${esc(foot)}</td></tr>
</table>
${MSO_CLOSE}
</td></tr>
</table>
</body>
</html>`;

  return {
    from: rt.from,
    to: [rt.notifyTo],
    subject: `YOLO waitlist: +${a.count} (${a.total} total)`,
    html,
    text,
    tags: [{ name: "app", value: "yolo-waitlist" }, { name: "kind", value: "owner-alert" }],
  };
}

// A confirmation the database has handed out. `refusals` counts the times the mail service has
// said a definite no to it.
type Confirm = { id: number; email: string; token: string; refusals?: number };

// Send what the database handed out and report the results back.
async function deliver(
  rt: Runtime,
  confirms: Confirm[],
  alert: AlertClaim | null,
): Promise<{ sent: number; held: string | null }> {
  const results: { id: number; outcome: string; provider_id?: string; error?: string; refused?: boolean }[] = [];
  const run = {
    sent: 0,
    hold: null as { minutes: number; reason: string } | null,
    // True right after the mail service has accepted a message. A refusal that follows is then
    // about that one message, not about our setup: it uses up a try instead of pausing
    // everything. If the next message is refused as well, the setup is the problem after all.
    working: false,
  };
  const settle = (r: Outcome): Outcome["outcome"] => {
    if (r.outcome === "sent") {
      run.sent++;
      run.working = true;
      return "sent";
    }
    const justThisOne = r.outcome === "hold" && !!r.maybeThisOne && run.working;
    run.working = false;
    if (justThisOne) return "retry";
    if (r.outcome === "hold") run.hold = { minutes: r.holdMinutes ?? 20, reason: r.error ?? "sending is on hold" };
    return r.outcome;
  };
  // A short pause between messages keeps a long run well under the provider's per-second limit.
  const gap = Number(Deno.env.get("WAITLIST_SEND_GAP_MS") ?? "120");
  let first = true;

  for (const c of confirms) {
    if (run.hold) {
      results.push({ id: c.id, outcome: "hold", error: run.hold.reason });   // not tried
      continue;
    }
    if (!first && gap > 0) await sleep(gap);
    first = false;
    const r = await send(rt, confirmationEmail(rt, c.email, c.token), c.refusals ?? 0);
    results.push({ id: c.id, outcome: settle(r), provider_id: r.id, error: r.error, ...(r.refused ? { refused: true } : {}) });
  }

  let alertResult: { through_id: number; outcome: string; error?: string } | null = null;
  if (alert) {
    if (run.hold) {
      alertResult = { through_id: alert.through_id, outcome: "hold", error: run.hold.reason };
    } else {
      if (!first && gap > 0) await sleep(gap);
      const r = await send(rt, alertEmail(rt, alert));
      const outcome = settle(r);
      alertResult = { through_id: alert.through_id, outcome: outcome === "dead" ? "retry" : outcome, error: r.error };
    }
  }

  if (results.length || alertResult || run.hold) {
    await rpc("waitlist_report", { p_confirms: results, p_alert: alertResult, p_hold: run.hold });
  }
  if (run.hold) console.warn(JSON.stringify({ event: "sending_on_hold", minutes: run.hold.minutes, reason: run.hold.reason }));
  return { sent: run.sent, held: run.hold?.reason ?? null };
}

function inBackground(work: Promise<unknown>): void {
  const guarded = work.catch((e) => console.error(JSON.stringify({ event: "background_error", error: String(e).slice(0, 300) })));
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(guarded);
}

// ----------------------------------------------------------------------------------------------
// request handling
// ----------------------------------------------------------------------------------------------

Deno.serve(async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const from = req.headers.get("origin");

  // Extra origins come from the database, which is only asked when the origin is not a built-in
  // one. If it cannot be reached, only the built-in ones count.
  let origin: string | null = null;
  if (from) {
    if (ALLOWED_ORIGINS.has(from)) origin = from;
    else if ((await runtime().catch(() => null))?.extraOrigins.has(from)) origin = from;
  }
  const headers = baseHeaders(origin);

  const json = (body: unknown, status: number): Response =>
    new Response(JSON.stringify(body), { status, headers: { ...headers, "content-type": "application/json; charset=utf-8" } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method === "GET") {
    const t = url.searchParams.get("leave") ?? "";
    if (UUID.test(t)) return new Response(null, { status: 302, headers: { ...headers, location: `${SITE}${PAGE}leave/?t=${t}` } });
    return json({ ok: true, service: "yolo-waitlist" }, 200);
  }
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY) return json({ ok: false, error: "too_large" }, 413);

  const ctype = (req.headers.get("content-type") ?? "").toLowerCase();
  const isForm = ctype.startsWith("application/x-www-form-urlencoded");
  // The unsubscribe link from the email, posted by a mail app. The token is in the address; the
  // body is form data in whichever of two encodings the app prefers, and holds nothing we need.
  const oneClick = url.searchParams.has("leave");
  let body: Record<string, unknown> = {};
  // A plain form returns to the matching state on its own page. Accept one exact page marker on
  // the existing allowed origins; the caller never supplies a redirect URL or path.
  const back = (anchor: string): Response => {
    const page = origin && isForm && !oneClick && body.return_page === "software-yolo" ? "/software/yolo/" : PAGE;
    return new Response(null, { status: 303, headers: { ...headers, location: `${origin ?? SITE}${page}#${anchor}` } });
  };
  try {
    const raw = await readBody(req, MAX_BODY);
    if (raw === null) return json({ ok: false, error: "too_large" }, 413);
    if (oneClick) body = {};
    else if (isForm) body = Object.fromEntries(new URLSearchParams(raw));
    else if (raw) body = JSON.parse(raw);
    if (typeof body !== "object" || body === null || Array.isArray(body)) body = {};
  } catch {
    return isForm && !oneClick ? back("try-again") : json({ ok: false, error: "bad_request" }, 400);
  }

  const action = oneClick ? "leave" : clip(body.action, 20) || "join";

  try {
    // -- scheduler ---------------------------------------------------------------------------
    if (action === "flush") {
      const rt = await runtime();
      if (!(await sameSecret(req.headers.get("x-waitlist-cron") ?? "", rt.cronSecret))) {
        return json({ ok: false, error: "forbidden" }, 403);
      }
      const claim = await rpc<{ confirms: Confirm[]; alert: AlertClaim | null; hold_until: string | null }>(
        "waitlist_claim", { p_limit: 20 });
      const done = await deliver(rt, claim.confirms ?? [], claim.alert ?? null);
      return json({ ok: true, claimed: claim.confirms?.length ?? 0, sent: done.sent, alert: !!claim.alert, on_hold: !!(done.held || claim.hold_until) }, 200);
    }

    // -- leave -------------------------------------------------------------------------------
    // The token is the proof, so the caller's origin does not matter: mail apps post here
    // directly, some from a web view. Nobody without the token can remove anything.
    if (action === "leave") {
      const token = clip(oneClick ? url.searchParams.get("leave") : body.token, 60);
      if (!UUID.test(token)) return json({ ok: false, error: "bad_token" }, 400);
      await rpc<boolean>("waitlist_leave", { p_token: token });
      return json({ ok: true }, 200);   // same answer whether or not the address was there
    }

    // -- answer ------------------------------------------------------------------------------
    // The key was made by the browser that joined and is stored only with a new signup. The answer
    // here is the same whether or not a signup has that key, so it tells nobody who is on the list.
    if (action === "answer") {
      if (!origin) return json({ ok: false, error: "forbidden" }, 403);
      const key = clip(body.key, 60);
      const agent = clip(body.agent, 32);
      if (!UUID.test(key) || !AGENT_ANSWERS.has(agent)) return json({ ok: false, error: "bad_request" }, 400);
      await rpc("waitlist_answer", { p_key: key, p_agent: agent });
      return json({ ok: true }, 200);
    }

    // -- join --------------------------------------------------------------------------------
    if (action !== "join") return json({ ok: false, error: "bad_request" }, 400);
    if (!origin) return isForm ? back("try-again") : json({ ok: false, error: "forbidden" }, 403);

    // A field people never see. Whatever fills it is not a person: answer as if it worked.
    if (clip(body.comment, 200)) return isForm ? back("joined") : json({ ok: true }, 200);

    const email = emailOf(clip(body.email, 320));
    if (!email) return isForm ? back("check-email") : json({ ok: false, error: "invalid_email" }, 422);
    const route = await domainMailRoute(email.slice(email.lastIndexOf("@") + 1).toLowerCase());
    if (route === "invalid") return isForm ? back("check-email") : json({ ok: false, error: "invalid_email_domain" }, 422);
    if (route === "unavailable") return isForm ? back("try-again") : json({ ok: false, error: "email_domain_unavailable" }, 503);

    const rt = await runtime();
    const net = await networkHashes(req, rt.ipSalt);
    const out = await rpc<{
      status: "joined" | "already" | "invalid" | "rate_limited" | "busy";
      send?: boolean;
      signup?: Confirm;
      alert?: AlertClaim | null;
    }>("waitlist_join", {
      p_email: email,
      p_ip_hash: net.narrow,
      p_meta: {
        net_wide: net.wide,
        source: note(body.source, 40) || "yolo",
        ref_host: note(body.ref_host, 120),
        utm_source: note(body.utm_source, 80),
        utm_medium: note(body.utm_medium, 80),
        utm_campaign: note(body.utm_campaign, 120),
      },
    });

    if (out.status === "invalid") return isForm ? back("check-email") : json({ ok: false, error: "invalid_email" }, 422);
    if (out.status === "rate_limited" || out.status === "busy") {
      return isForm ? back("slow-down") : json({ ok: false, error: "rate_limited" }, 429);
    }
    // Anything else must not be reported as "you are on the list".
    if (out.status !== "joined" && out.status !== "already") throw new Error(`unexpected answer from waitlist_join: ${String(out.status).slice(0, 40)}`);

    // New address: the confirmation and the owner's alert are sent after the answer. If that work
    // is cut short, the scheduler sends them on its next run. An address that was already on the
    // list gets nothing new, and the caller is told exactly the same thing either way.
    if (out.status === "joined" && out.signup) {
      // Where this person's first visit came from, as their browser noted it, and the page they
      // joined on. Stored after the answer, like the emails; if it fails, the signup is unaffected.
      const seen = Number(body.first_seen_ms);
      inBackground(rpc("waitlist_first_visit", {
        p_id: out.signup.id,
        p_meta: {
          first_utm_source: note(body.first_utm_source, 80),
          first_utm_medium: note(body.first_utm_medium, 80),
          first_utm_campaign: note(body.first_utm_campaign, 120),
          first_ref_host: note(body.first_ref_host, 120),
          first_landing_page: note(body.first_landing_page, 200),
          first_seen_ms: Number.isFinite(seen) ? Math.round(seen) : null,
          signup_page: note(body.signup_page, 200),
        },
      }));
      // The key for the optional question the page asks next. Same rule: a failure changes nothing.
      const key = clip(body.answer_key, 60);
      if (UUID.test(key)) inBackground(rpc("waitlist_answer_key", { p_id: out.signup.id, p_key: key }));
      inBackground(deliver(rt, out.send ? [out.signup] : [], out.alert ?? null));
      console.log(JSON.stringify({ event: "joined", id: out.signup.id }));
    }
    return isForm ? back("joined") : json({ ok: true }, 200);
  } catch (e) {
    console.error(JSON.stringify({ event: "error", action, error: String(e).slice(0, 300) }));
    // Only a person's own form post is sent back to the page. A mail app that posts the
    // unsubscribe link must be told plainly that it failed, so that it tries again: a redirect
    // would read as "done" while the address is still on the list.
    return isForm && action === "join" ? back("try-again") : json({ ok: false, error: "server_error" }, 500);
  }
});
