// Drives the form against a mocked endpoint and screenshots each state.
const { chromium, webkit } = require('playwright');
const OUT = process.env.YOLO_SHOTS || require('path').join(__dirname, 'shots') + '/';
const EP = 'https://dhwpmfcxmvignksdsssk.supabase.co/functions/v1/waitlist';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(extra))); };
(async () => {
  const b = await (process.argv[2] === 'webkit' ? webkit : chromium).launch();
  for (const vp of [{ n: 'd', width: 1440, height: 900 }, { n: 'm', width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const errs = []; p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); }); p.on('pageerror', e => errs.push(e.message));
    let mode = 'ok', seen = [];
    await p.route(EP, async (route) => {
      const req = route.request();
      const cors = { 'access-control-allow-origin': (process.env.YOLO_BASE || 'http://localhost:8765') + '', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      seen.push(JSON.parse(req.postData() || '{}'));
      if (mode === 'ok') return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"ok":true}' });
      if (mode === 'invalid') return route.fulfill({ status: 422, headers: cors, contentType: 'application/json', body: '{"ok":false,"error":"invalid_email"}' });
      if (mode === 'domain') return route.fulfill({ status: 422, headers: cors, contentType: 'application/json', body: '{"ok":false,"error":"invalid_email_domain"}' });
      if (mode === 'dns-down') return route.fulfill({ status: 503, headers: cors, contentType: 'application/json', body: '{"ok":false,"error":"email_domain_unavailable"}' });
      if (mode === 'rate') return route.fulfill({ status: 429, headers: cors, contentType: 'application/json', body: '{"ok":false,"error":"rate_limited"}' });
      if (mode === 'down') return route.fulfill({ status: 500, headers: cors, contentType: 'application/json', body: '{"ok":false,"error":"server_error"}' });
      if (mode === 'offline') return route.abort('failed');
      if (mode === 'slow') { await new Promise(r => setTimeout(r, 1200)); return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"ok":true}' }); }
    });
    const open = async (q = '') => { await p.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/' + q, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready); };
    const errText = () => p.locator('.hero .join__err').evaluate(e => e.hidden ? '' : e.textContent);

    await open('?utm_source=hn&utm_medium=post&utm_campaign=launch');
    check(vp.n + ': html has js class', await p.evaluate(() => document.documentElement.classList.contains('js')));
    const missingDescriptions = await p.locator('form.join [aria-describedby]').evaluateAll(fields =>
      fields.flatMap(field => field.getAttribute('aria-describedby').split(/\s+/).filter(id => !document.getElementById(id)))
    );
    check(vp.n + ': both signup forms point to existing help and error text', missingDescriptions.length === 0, missingDescriptions);
    // client-side validation
    await p.fill('#email-1', 'not-an-email'); await p.click('.hero .btn');
    check(vp.n + ': bad address is caught before any request', (await errText()).length > 5 && seen.length === 0, [await errText(), seen.length]);
    check(vp.n + ': field marked invalid and focused, value kept', await p.evaluate(() => document.activeElement.id === 'email-1' && document.activeElement.getAttribute('aria-invalid') === 'true' && document.activeElement.value === 'not-an-email'));
    await p.screenshot({ path: OUT + vp.n + '-state-invalid.png' });
    await p.type('#email-1', 'x'); check(vp.n + ': typing clears the error', (await errText()) === '');
    for (const [id, address, suggestion] of [
      ['email-1', 'friend+test@gmail.con', 'gmail.com'],
      ['email-2', 'member@custom.CMO', 'custom.com'],
    ]) {
      const field = p.locator('#' + id);
      await field.fill(address);
      await field.press('Enter');
      const message = await p.locator('#' + await field.getAttribute('aria-describedby')).innerText();
      check(vp.n + ': ' + id + ' suggests ' + suggestion + ' without changing or sending the address',
        message.includes('@' + suggestion + '?') && await field.inputValue() === address && seen.length === 0);
    }
    mode = 'domain'; await p.fill('#email-1', 'owner@nonexistent.business'); await p.locator('#email-1').press('Enter');
    await p.waitForFunction(() => document.querySelector('#err-1').textContent.includes('mail server'));
    check(vp.n + ': missing mail domain gives actionable feedback', (await errText()).includes('nonexistent.business'));
    mode = 'dns-down'; await p.locator('#email-1').press('Enter');
    await p.waitForFunction(() => document.querySelector('#err-1').textContent.includes('right now'));
    check(vp.n + ': temporary lookup error keeps the address available for retry',
      await p.inputValue('#email-1') === 'owner@nonexistent.business' && await p.getAttribute('#email-1', 'aria-invalid') === null);
    // server says invalid
    mode = 'invalid'; await p.fill('#email-1', 'a@b.cd'); await p.click('.hero .btn'); await p.waitForTimeout(150);
    check(vp.n + ': server-side invalid shows the same message', (await errText()).length > 5, await errText());
    mode = 'rate'; await p.click('.hero .btn'); await p.waitForTimeout(150);
    const rateText = await errText();
    check(vp.n + ': rate limit message shown', /too many attempts/i.test(rateText), rateText);
    await p.screenshot({ path: OUT + vp.n + '-state-rate.png' });
    mode = 'down'; await p.click('.hero .btn'); await p.waitForTimeout(150);
    check(vp.n + ': server error message shown', (await errText()).length > 5 && (await errText()) !== rateText, await errText());
    mode = 'offline'; await p.click('.hero .btn'); await p.waitForTimeout(150);
    check(vp.n + ': network failure message shown, value kept', (await errText()).length > 5 && await p.inputValue('#email-1') === 'a@b.cd');
    // double submit while busy sends one request
    mode = 'slow'; seen = []; await p.fill('#email-1', '  Dev@Example.com ');
    await p.click('.hero .btn'); await p.click('.hero .btn'); await p.keyboard.press('Enter');
    check(vp.n + ': button reports busy while sending', await p.getAttribute('.hero .btn', 'aria-busy') === 'true' && (await p.textContent('.hero .btn')) === 'Joining…', await p.textContent('.hero .btn'));
    await p.waitForSelector('html[data-joined]');
    check(vp.n + ': only one request for repeated clicks', seen.length === 1, seen.length);
    check(vp.n + ': request carries trimmed email, empty hidden field, source and utm', seen[0].email === 'Dev@Example.com' && seen[0].comment === '' && seen[0].source === 'yolo' && seen[0].utm_source === 'hn' && seen[0].utm_medium === 'post' && seen[0].utm_campaign === 'launch', seen[0]);
    check(vp.n + ': success replaces both forms', await p.evaluate(() => [...document.querySelectorAll('form.join')].every(f => getComputedStyle(f).display === 'none') && [...document.querySelectorAll('.state--done')].every(s => getComputedStyle(s).display !== 'none')));
    check(vp.n + ': success shows the address and takes focus', await p.evaluate(() => document.querySelector('#joined [data-email]').textContent === 'Dev@Example.com' && document.activeElement.id === 'joined'));
    await p.screenshot({ path: OUT + vp.n + '-state-joined.png' });
    await p.locator('#join').scrollIntoViewIfNeeded(); await p.waitForTimeout(100);
    await p.screenshot({ path: OUT + vp.n + '-state-joined-end.png' });
    // Playwright can grant the clipboard permissions in Chromium.
    if (b.browserType() === chromium) {
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: (process.env.YOLO_BASE || 'http://localhost:8765') + '' });
      await p.locator('#joined [data-copy]').click(); await p.waitForTimeout(100);
      check(vp.n + ': copy link copies the tagged link', (await p.evaluate(() => navigator.clipboard.readText())) === 'https://www.millenniumresearch.ai/yolo/?utm_source=share' && (await p.locator('#joined [data-copy]').textContent()) === 'Link copied');
    }
    // no clipboard: the other box's link becomes selectable text and the page does not grow sideways
    await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); });
    await p.locator('.get [data-copy]').click(); await p.waitForTimeout(100);
    check(vp.n + ': without a clipboard the link is shown as selectable text', await p.evaluate(() => { const s = document.querySelector('.get .copyable'); return !!s && s.textContent === 'https://www.millenniumresearch.ai/yolo/?utm_source=share' && getSelection().toString() === s.textContent && document.documentElement.scrollWidth === document.documentElement.clientWidth; }));
    // an address pasted with invisible characters around it
    await open(''); mode = 'ok'; seen = [];
    await p.fill('#email-1', '\u200b pasted@example.com\ufeff'); await p.click('.hero .btn'); await p.waitForSelector('html[data-joined]');
    check(vp.n + ': invisible characters around a pasted address are dropped', seen.length === 1 && seen[0].email === 'pasted@example.com', seen[0]);
    // a failed attempt gives the button its label back
    await open(''); mode = 'down'; await p.fill('#email-1', 'a@b.cd'); await p.click('.hero .btn'); await p.waitForTimeout(200);
    check(vp.n + ': after a failure the button reads as before', (await p.textContent('.hero .btn')) === 'Join the waitlist' && await p.getAttribute('.hero .btn', 'aria-busy') === null && await p.evaluate(() => document.querySelector('.hero .btn').style.minWidth === ''));
    // links with odd tags still produce a clean request
    await open('?utm_source=%00x%01y&utm_campaign=' + 'a'.repeat(119) + '%F0%9F%98%80'); mode = 'ok'; seen = [];
    await p.fill('#email-1', 'tags@example.com'); await p.click('.hero .btn'); await p.waitForSelector('html[data-joined]');
    check(vp.n + ': control characters and half characters never leave the page', seen[0].utm_source === 'xy' && seen[0].utm_campaign === 'a'.repeat(119), [seen[0].utm_source, seen[0].utm_campaign.length]);
    // second form works on its own
    await open(''); mode = 'ok'; seen = [];
    await p.fill('#email-2', 'team+release@mail.studio.technology'); await p.locator('#email-2').press('Enter'); await p.waitForSelector('html[data-joined]');
    check(vp.n + ': closing form accepts custom domains and plus addresses and moves focus to its own message',
      seen.length === 1 && seen[0].email === 'team+release@mail.studio.technology' && await p.evaluate(() => document.activeElement.closest('.get') !== null));
    // a state anchor in a shared link is ignored when scripts run
    await p.goto('about:blank'); await open('#joined'); check(vp.n + ': #joined in a link shows the normal page with scripts on', await p.evaluate(() => getComputedStyle(document.querySelector('.hero form.join')).display !== 'none' && location.hash === ''));
    check(vp.n + ': no console errors', errs.length === 0, errs);
    await ctx.close();

    // ---- scripts off: the anchors drive the states
    const ctx2 = await b.newContext({ viewport: { width: vp.width, height: vp.height }, javaScriptEnabled: false, reducedMotion: 'reduce' });
    const q = await ctx2.newPage();
    for (const [hash, expectForm, expectText] of [['#joined', false, 'list'], ['#check-email', true, 'email'], ['#slow-down', true, 'too many attempts'], ['#try-again', true, 'wrong']]) {
      await q.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/' + hash, { waitUntil: 'networkidle' });
      const r = await q.evaluate((h) => { const el = document.querySelector(h); const f = document.querySelector('.hero form.join'); return { shown: getComputedStyle(el).display !== 'none', form: getComputedStyle(f).display !== 'none', text: el.textContent, others: [...document.querySelectorAll('.hero .state')].filter(s => '#' + s.id !== h && getComputedStyle(s).display !== 'none').length, endForm: getComputedStyle(document.querySelector('.get form.join')).display !== 'none', jsOnly: [...document.querySelectorAll('.js-only')].some(e => getComputedStyle(e).display !== 'none') }; }, hash);
      check(`${vp.n}: no scripts ${hash} shows its message${expectForm ? ' and keeps the form' : ' in place of both forms'}`, r.shown && r.form === expectForm && r.others === 0 && r.endForm === expectForm && new RegExp(expectText, 'i').test(r.text) && !r.jsOnly, r);
      await q.screenshot({ path: OUT + vp.n + '-nojs-' + hash.slice(1) + '.png' });
    }
    await q.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/', { waitUntil: 'networkidle' });
    check(vp.n + ': no scripts, no anchor: form shown, no messages', await q.evaluate(() => getComputedStyle(document.querySelector('.hero form.join')).display !== 'none' && [...document.querySelectorAll('.state')].every(s => getComputedStyle(s).display === 'none')));
    const form = await q.evaluate(() => { const f = document.querySelector('.hero form.join'); return { action: f.action, method: f.method, names: [...new FormData(f).keys()], required: f.elements.email.required, type: f.elements.email.type }; });
    check(vp.n + ': no scripts: plain form posts email and hidden field to the function', form.action === EP && form.method === 'post' && form.names.join() === 'email,comment' && form.required && form.type === 'email', form);
    await ctx2.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
