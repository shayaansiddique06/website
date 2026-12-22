// The optional question after joining, on /yolo/ and /software/yolo/, against a mocked endpoint:
// never before the signup is saved, easy to skip, and no failure of it touches the signup.
const { chromium, webkit } = require('playwright');
const OUT = process.env.YOLO_SHOTS || require('path').join(__dirname, 'shots') + '/';
const BASE = process.env.YOLO_BASE || 'http://localhost:8765';
const EP = 'https://dhwpmfcxmvignksdsssk.supabase.co/functions/v1/waitlist';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
let pass = 0, fail = 0;
const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(extra))); };
(async () => {
  const b = await (process.argv[2] === 'webkit' ? webkit : chromium).launch();
  for (const [w, h] of [[360, 740], [390, 844], [844, 390], [768, 1024], [1024, 768], [1440, 900]]) for (const path of ['/yolo/', '/software/yolo/']) {
    const n = path + ' ' + w + 'x' + h + ': ';
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce', hasTouch: w < 1100 });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    let join = 200, answer = 200, wait = 0, seen = [];
    await p.route(EP, async (route) => {
      const req = route.request();
      const headers = { 'access-control-allow-origin': BASE, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const body = JSON.parse(req.postData() || '{}'); seen.push(body);
      const status = body.action === 'answer' ? answer : join;
      if (body.action === 'answer' && wait) await new Promise(r => setTimeout(r, wait));
      if (!status) return route.abort('failed').catch(() => {});
      return route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify({ ok: status === 200 }) }).catch(() => {});
    });
    const open = async () => { seen = []; await p.goto(BASE + path + '?utm_source=release-qa', { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready); };
    const send = async () => { await p.fill('#email-1', 'qa-test@example.com'); await p.locator('#email-1').press('Enter'); };
    const asked = () => p.locator('[data-ask]').isVisible();
    const joined = () => p.locator('#joined').isVisible();

    await open();
    check(n + 'not shown before joining', !(await asked()) && !(await p.locator('[data-ask-thanks]').isVisible()));
    join = 500; await send(); await p.waitForFunction(() => !document.querySelector('#err-1').hidden);
    check(n + 'not shown when the signup fails', !(await asked()) && !(await joined()));
    join = 200; await open(); await send(); await p.waitForSelector('[data-ask]:not([hidden])');
    check(n + 'shown once the signup is saved, with the confirmation focused', await joined() && await p.evaluate(() => document.activeElement.id === 'joined'));
    check(n + 'the signup carried a random key and its tag', UUID.test(seen[0].answer_key) && seen[0].utm_source === 'release-qa' && seen.length === 1, seen[0]);
    const fit = await p.evaluate(() => {
      const box = document.querySelector('[data-ask]'), all = [...box.querySelectorAll('button')].map(e => ({ t: e.textContent, r: e.getBoundingClientRect(), cut: e.scrollWidth > e.clientWidth + 1 }));
      const kids = [...box.children, box.nextElementSibling && box.parentElement.nextElementSibling].filter(Boolean).map(e => e.getBoundingClientRect()).filter(r => r.height);
      return { spill: kids.slice(0, -1).some(r => r.bottom > box.getBoundingClientRect().bottom + 1), sideways: document.documentElement.scrollWidth > innerWidth, small: all.filter(x => x.r.height < 44 || x.r.width < 44).map(x => x.t), out: all.filter(x => x.r.left < 0 || x.r.right > innerWidth || x.cut).map(x => x.t),
        overlap: all.some((x, i) => all.some((y, j) => j > i && x.r.left < y.r.right && y.r.left < x.r.right && x.r.top < y.r.bottom && y.r.top < x.r.bottom)) };
    });
    check(n + 'fits: no sideways scroll, nothing cut or overlapping, every button 44px or more', !fit.spill && !fit.sideways && !fit.small.length && !fit.out.length && !fit.overlap, fit);
    if (w >= 1440) check(n + 'every choice and Skip are on the first screen', await p.evaluate(() => scrollY < 2 && document.querySelector('[data-ask-skip]').getBoundingClientRect().bottom <= innerHeight));
    await p.screenshot({ fullPage: false, path: OUT + 'ask' + path.replace(/\//g, '-') + w + '.png' });

    answer = 500; await p.click('[data-answer="codex"]'); await p.waitForSelector('[data-ask-error]:not([hidden])');
    check(n + 'a failed answer says so and leaves the signup confirmed', await joined() && await asked());
    answer = 0; await p.click('[data-answer="codex"]'); await p.waitForTimeout(150);
    check(n + 'the same when offline', await joined() && await p.locator('[data-ask-error]').isVisible());
    answer = 200; await p.click('[data-answer="other"]'); await p.waitForSelector('[data-ask-thanks]:not([hidden])');
    const last = seen[seen.length - 1];
    check(n + 'a retry sends only the key and the choice, then thanks', !(await asked()) && await joined() && JSON.stringify(last) === JSON.stringify({ action: 'answer', key: seen[0].answer_key, agent: 'other' }), seen);
    check(n + 'focus moves to the thanks', await p.evaluate(() => document.activeElement.hasAttribute('data-ask-thanks')));

    await open(); await send(); await p.waitForSelector('[data-ask]:not([hidden])'); await p.click('[data-ask-skip]');
    check(n + 'Skip closes it, sends nothing, keeps the confirmation', !(await asked()) && await joined() && seen.length === 1 && await p.evaluate(() => document.activeElement.id === 'joined'));
    wait = 400; await open(); await send(); await p.waitForSelector('[data-ask]:not([hidden])'); await p.click('[data-answer="codex"]'); await p.click('[data-answer="opencode"]'); await p.click('[data-ask-skip]'); await p.waitForTimeout(600);
    check(n + 'a second tap sends nothing more, and Skip works while an answer is on its way', !(await asked()) && !(await p.locator('[data-ask-thanks]').isVisible()) && seen.length === 2, seen);
    wait = 0;
    check(n + 'no script errors', errs.length === 0, errs);
    await ctx.close();
  }
  await b.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
