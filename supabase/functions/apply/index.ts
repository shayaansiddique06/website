// Application endpoint, for the jobs and for the fellowship.
//
//   POST multipart/form-data from /careers/<role>/  ->  one email to careers@millenniumresearch.ai,
//   POST multipart/form-data from /fellowship/ (role=fellowship)  ->  one email to ibby@millenniumresearch.ai,
//   with the applicant's answers in the body and the resume or CV attached, sent through Resend.
//
// The page posts here with fetch, or as a plain form when scripts are off (then the answer is a
// redirect back to the page with ?sent=1 or ?error=...). The function is public
// (verify_jwt = false), so it checks the caller's origin itself and never trusts input. Nothing is
// stored: the application exists only in the email. Nothing here needs a dependency.

const SITE = "https://www.millenniumresearch.ai";
const TO = "careers@millenniumresearch.ai";
const FROM = "Millennium Research Careers <careers@millenniumresearch.ai>";

// The roles a form may name. Anything else is refused, so the subject line is never the caller's.
const ROLES: Record<string, string> = {
  "formalization-engineer": "Formalization Engineer",
  "ml-engineer": "ML Engineer",
  "software-engineer": "Software Engineer",
  "go-to-market": "Go-to-Market",
  "sales": "Sales",
};

// Where an applicant came from: fixed labels only, never the caller's own text.
const TAG_SOURCES = new Map([
  ["handshake", "Handshake"],
  ["linkedin", "LinkedIn"],
  ["hacker-news", "Hacker News"],
  ["fvjobs", "FVjobs"],
  ["aistackjobs", "AI Stack Jobs"],
  ["google", "Google"],
]);
const HEARD_SOURCES = new Map([
  ...TAG_SOURCES,
  ["referral", "Someone told me"],
  ["other", "Somewhere else"],
  ["unknown", "Not sure"],
]);

// The fellowship has its own page and its own reader: applications go to the owner, not to careers.
const FELLOWSHIP = { role: "fellowship", title: "Fellowship", to: "ibby@millenniumresearch.ai", page: "/fellowship/" };

const ALLOWED_ORIGINS = new Set([
  "https://www.millenniumresearch.ai",
  "https://millenniumresearch.ai",
  "https://website-five-pearl-80.vercel.app",
]);

const MAX_BODY = 6 * 1024 * 1024; // the whole request
const MAX_RESUME = 5 * 1024 * 1024; // the file alone
const RESUME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

// A best-effort limit per network address and per instance: a flood is cut short even though
// an instance's memory is not shared with the others.
const PER_IP_PER_HOUR = 10;
const seen = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  const hits = (seen.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  hits.push(now);
  seen.set(ip, hits);
  if (seen.size > 5000) seen.clear();
  return hits.length > PER_IP_PER_HOUR;
}

function headers(origin: string | null): Record<string, string> {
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

function oneLine(v: FormDataEntryValue | null, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function text(v: FormDataEntryValue | null, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/\r\n?/g, "\n").replace(/[\p{Cf}]+/gu, "").replace(/[^\S\n]+/g, " ").trim().slice(0, max);
}

function emailOf(raw: string): string {
  const e = raw.trim();
  if (e.length < 6 || e.length > 254) return "";
  return /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/.test(e) ? e : "";
}

function link(raw: string): string {
  const v = oneLine(raw, 300);
  if (!v) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function base64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

// The first bytes of each allowed type, so a renamed file of another kind is refused.
function looksLike(ext: string, b: Uint8Array): boolean {
  if (ext === "pdf") return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // %PDF
  if (ext === "docx") return b[0] === 0x50 && b[1] === 0x4b; // PK (zip)
  if (ext === "doc") return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  return false;
}

async function readLimited(req: Request): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return all;
}

// The same Resend key the waitlist uses: an Edge Function secret if one is set, otherwise the key
// kept in Vault, read through public.waitlist_runtime with the project's secret key.
let cachedKey: { at: number; value: string } | null = null;

async function resendKey(): Promise<string> {
  const env = Deno.env.get("RESEND_API_KEY");
  if (env) return env;
  if (cachedKey && Date.now() - cachedKey.at < 60_000) return cachedKey.value;
  let secret = "";
  let jwt = false;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, unknown>;
    const named = typeof keys.default === "string" && keys.default ? keys.default : Object.values(keys).find((v) => typeof v === "string" && v);
    if (typeof named === "string") secret = named;
  } catch { /* fall through to the legacy key */ }
  if (!secret) {
    secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    jwt = true;
  }
  if (!secret) return "";
  const h: Record<string, string> = { "content-type": "application/json", apikey: secret };
  if (jwt) h.authorization = `Bearer ${secret}`;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/waitlist_runtime`, {
    method: "POST",
    headers: h,
    body: "{}",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res || !res.ok) return "";
  const data = (await res.json().catch(() => ({}))) as { resend_api_key?: string | null };
  const value = data.resend_api_key ?? "";
  cachedKey = { at: Date.now(), value };
  return value;
}

type Answer = { ok: true } | { ok: false; error: string; status: number };

// A plain form post (no script) is answered with a redirect back to the role's page.
function reply(req: Request, origin: string | null, role: string, answer: Answer): Response {
  const wantsPage = !(req.headers.get("accept") ?? "").includes("application/json");
  if (wantsPage) {
    const path = role === FELLOWSHIP.role ? FELLOWSHIP.page : `/careers/${Object.hasOwn(ROLES, role) ? `${role}/` : ""}`;
    const page = new URL(path, origin ?? SITE);
    if (answer.ok) page.searchParams.set("sent", "1");
    else page.searchParams.set("error", answer.error);
    return new Response(null, { status: 303, headers: { ...headers(origin), location: page.toString() } });
  }
  return new Response(JSON.stringify(answer.ok ? { ok: true } : { ok: false, error: answer.error }), {
    status: answer.ok ? 200 : answer.status,
    headers: { ...headers(origin), "content-type": "application/json" },
  });
}

async function handle(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : null;
  if (req.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers: headers(allowed) });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: headers(allowed) });
  if (!allowed) return new Response("origin not allowed", { status: 403, headers: headers(null) });

  const ip = (req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim() || "unknown";
  if (limited(ip)) return reply(req, allowed, "", { ok: false, error: "busy", status: 429 });

  const raw = await readLimited(req);
  if (raw === null) return reply(req, allowed, "", { ok: false, error: "too-large", status: 413 });
  let form: FormData;
  try {
    form = await new Response(raw, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
  } catch {
    return reply(req, allowed, "", { ok: false, error: "invalid", status: 400 });
  }

  const role = oneLine(form.get("role"), 60);
  // The hidden field people never see: a filled one is a script, and gets the same answer as a person.
  if (oneLine(form.get("company_website"), 200)) return reply(req, allowed, role, { ok: true });
  const fellowship = role === FELLOWSHIP.role;
  if (!fellowship && !Object.hasOwn(ROLES, role)) return reply(req, allowed, role, { ok: false, error: "invalid", status: 400 });

  const name = oneLine(form.get("name"), 120);
  const email = emailOf(oneLine(form.get("email"), 254));
  const phone = oneLine(form.get("phone"), 40);
  const location = oneLine(form.get("location"), 120);
  const linkedin = link(text(form.get("linkedin"), 300));
  const github = link(text(form.get("github"), 300));
  const website = link(text(form.get("website"), 300));
  const why = text(form.get("why"), 4000);
  const extra = text(form.get("extra"), 4000);
  // The fellowship's own questions: the field, where the applicant is now, and the research itself.
  const field = oneLine(form.get("field"), 120);
  const affiliation = oneLine(form.get("affiliation"), 160);
  const research = text(form.get("research"), 6000);
  const resume = form.get("resume");

  const answered = fellowship
    ? name && email && field && affiliation && location && research
    : name && email && why;
  if (!answered || !(resume instanceof File)) {
    return reply(req, allowed, role, { ok: false, error: "missing", status: 400 });
  }
  const ext = (resume.name.split(".").pop() ?? "").toLowerCase();
  if (!RESUME_TYPES[ext] || resume.size === 0 || resume.size > MAX_RESUME) {
    return reply(req, allowed, role, { ok: false, error: "resume", status: 400 });
  }
  const bytes = new Uint8Array(await resume.arrayBuffer());
  if (!looksLike(ext, bytes)) return reply(req, allowed, role, { ok: false, error: "resume", status: 400 });

  const key = await resendKey();
  if (!key) return reply(req, allowed, role, { ok: false, error: "unavailable", status: 503 });

  const title = fellowship ? FELLOWSHIP.title : ROLES[role];
  const rows: [string, string][] = [
    [fellowship ? "Applying for" : "Role", title],
    ["Name", name],
    ["Email", email],
    ["Phone", phone],
    ["Location", location],
    ...(fellowship ? [["Field", field], ["Now", affiliation]] as [string, string][] : []),
    ["LinkedIn", linkedin],
    ["GitHub", github],
    ["Website", website],
  ];
  if (!fellowship) {
    rows.push(
      ["Source from link", TAG_SOURCES.get(oneLine(form.get("career_source"), 24)) ?? ""],
      ["Where did you first hear about this role?", HEARD_SOURCES.get(oneLine(form.get("heard_from"), 24)) ?? ""],
    );
  }
  // The written answers, in the order the page asks them.
  const sections: [string, string][] = (fellowship
    ? [["The research", research], ["Why it matters", why], ["Anything else", extra]]
    : [["Why you", why], ["Anything else", extra]]
  ).filter(([, v]) => v) as [string, string][];
  const safeName = name.replace(/[^\p{L}\p{N} .'-]+/gu, "").trim().replace(/\s+/g, "-") || "applicant";
  const file = `${safeName}-${fellowship ? "cv" : "resume"}.${ext}`;
  const plain = [
    ...rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    ...sections.flatMap(([k, v]) => ["", k, v]),
    "",
    `${fellowship ? "CV" : "Resume"} attached: ${file}`,
  ].join("\n");
  const html = `<table cellpadding="4" style="font:14px/1.5 sans-serif;border-collapse:collapse">${
    rows.filter(([, v]) => v).map(([k, v]) => `<tr><td style="color:#555;vertical-align:top">${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")
  }</table>${
    sections.map(([k, v]) => `<h3 style="font:600 15px sans-serif;margin:18px 0 6px">${esc(k)}</h3><p style="font:14px/1.6 sans-serif;white-space:pre-wrap">${esc(v)}</p>`).join("")
  }<p style="font:13px sans-serif;color:#555">${fellowship ? "CV" : "Resume"} attached: ${esc(file)}</p>`;

  const res = await fetch(Deno.env.get("RESEND_API_URL") || "https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: fellowship ? "Millennium Research Fellowship <careers@millenniumresearch.ai>" : FROM,
      to: [fellowship ? FELLOWSHIP.to : TO],
      reply_to: email,
      subject: fellowship ? `Fellowship application · ${name}` : `Application: ${title} · ${name}`,
      text: plain,
      html,
      attachments: [{ filename: file, content: base64(bytes) }],
    }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!res || !res.ok) return reply(req, allowed, role, { ok: false, error: "unavailable", status: 502 });
  return reply(req, allowed, role, { ok: true });
}

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    return await handle(req);
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "unavailable" }), {
      status: 500,
      headers: { ...headers(null), "content-type": "application/json" },
    });
  }
});
