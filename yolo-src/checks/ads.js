// Visitors from the ads, in the browsers built into the Reddit, LinkedIn, Instagram and YouTube apps (their
// names and short windows, with and without storage), and in ordinary browsers for ads on websites. The
// first screen says what the ads promise, joining works, and the ad's tags go with the signup.
const { chromium } = require('playwright');
const OUT = process.env.YOLO_SHOTS || require('path').join(__dirname, 'shots') + '/';
const BASE = process.env.YOLO_BASE || 'http://localhost:8765';
const EP = 'https://dhwpmfcxmvignksdsssk.supabase.co/functions/v1/waitlist';
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const DROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const RUNS = [
  ['Reddit iPhone', IOS + ' Reddit/Version 2026.48.0', 390, 640, 'reddit', 'cpc', 'yolo-reddit-env', false],
  ['Reddit Android, small', DROID + ' Reddit/2026.48.0', 360, 560, 'reddit', 'cpc', 'yolo-reddit-approvals-kw', true],
  ['LinkedIn iPhone', IOS + ' [LinkedInApp]/9.31.0', 390, 640, 'linkedin', 'paid_social', 'yolo-linkedin-keys', false],
  ['LinkedIn Android, no storage', DROID + ' [LinkedInApp]/4.1.1000', 412, 700, 'linkedin', 'paid_social', 'yolo-linkedin-keys', true],
  ['Instagram iPhone', IOS + ' Instagram 400.0.0', 375, 560, 'instagram', 'paid_social', 'yolo-ig', false],
  ['YouTube Android', DROID, 393, 660, 'youtube', 'cpc', 'yolo-yt', false],
  ['EthicalAds phone', IOS + ' Version/18.6 Safari/604.1', 390, 664, 'ethicalads', 'paid_display', 'yolo_ea_pilot_security_keys', false],
  ['phone on its side', IOS + ' Reddit/Version 2026.48.0', 844, 390, 'reddit', 'cpc', 'yolo-reddit-skill', false],
  ['tablet', IOS, 768, 1024, 'linkedin', 'paid_social', 'yolo-linkedin-keys', false],
  ['small laptop', MAC, 1024, 768, 'ethicalads', 'paid_display', 'yolo_ea_pilot_ai_limit', false],
  ['laptop', MAC, 1366, 768, 'reddit', 'cpc', 'yolo-reddit-env', false],
  ['computer', MAC, 1440, 900, 'ethicalads', 'paid_display', 'yolo_ea_pilot_ai_keys', false],
];
let pass = 0, fail = 0;
const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(extra))); };
(async () => {
  const b = await chromium.launch();
  for (const [name, userAgent, width, height, source, medium, campaign, bare] of RUNS) {
    const ctx = await b.newContext({ userAgent, viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000, deviceScaleFactor: 2 });
    // Some app browsers refuse storage, and older ones have no crypto.randomUUID.
    if (bare) await ctx.addInitScript(() => {
      for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new Error('denied'); } });
      try { Object.defineProperty(crypto, 'randomUUID', { value: undefined }); } catch (e) {}
    });
    const p = await ctx.newPage(), errs = [], sent = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !u.href.startsWith(BASE), r => r.abort());
    await p.route(EP, r => {
      const headers = { 'access-control-allow-origin': BASE, 'access-control-allow-headers': 'content-type' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
      sent.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 200, headers, contentType: 'application/json', body: '{"ok":true}' });
    });
    await p.goto(`${BASE}/yolo/?utm_source=${source}&utm_medium=${medium}&utm_campaign=${campaign}&rdt_cid=x1`, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    check(name + ': no opening animation for an ad visitor', await p.evaluate(() => !document.documentElement.classList.contains('intro-on')));
    await p.waitForTimeout(300);
    const m = await p.evaluate(() => {
      const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height }; };
      return { h: innerHeight, w: innerWidth, sw: document.documentElement.scrollWidth, promise: r('.hero__promise'), text: document.querySelector('.hero__promise').innerText, line: r('.hero__line'), input: r('#email-1'), button: r('.hero .btn'), font: parseFloat(getComputedStyle(document.querySelector('#email-1')).fontSize) };
    });
    check(name + ': the first screen names Claude Code and key protection', /Claude Code/.test(m.text) && /key files/.test(m.text) && m.promise.top > m.line.bottom - 1 && m.promise.bottom <= m.h, m);
    check(name + ': the email box and button are on the first screen', m.input.top >= m.promise.bottom && m.button.bottom <= m.h, m);
    check(name + ': no sideways scroll, no zoom on tapping the box, 44px targets', m.sw <= m.w && m.font >= 16 && m.input.h >= 44 && m.button.h >= 44, m);
    await p.screenshot({ path: OUT + 'ad-' + name.replace(/[^a-z]+/gi, '-') + '.png' });
    await p.fill('#email-1', 'qa-test@example.com');
    if (width < 1000) await p.tap('.hero .btn'); else await p.click('.hero .btn');
    await p.waitForSelector('#joined:not([hidden])', { timeout: 5000 }).catch(() => {});
    check(name + ': joining works', await p.locator('#joined').isVisible() && sent.length === 1, sent);
    const s = sent[0] || {};
    check(name + ': the tags go with the signup', s.utm_source === source && s.utm_medium === medium && s.utm_campaign === campaign, s);
    check(name + ': no script errors', !errs.length, errs);
    await ctx.close();
  }
  await b.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
