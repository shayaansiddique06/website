// One look at the page: a screenshot of the viewport (or a clip of it) in a chosen state.
// usage: node look.js '<json>'
//   url, out            where to look, where to save
//   w, h, scale         viewport and device scale (default 1440 x 900 at 1)
//   reduce: true        ask for reduced motion
//   js: false           scripts off
//   y / sel + block     scroll to a position, or bring a selector into view (block: start|center|end)
//   steps: true         scroll down the page in steps first, so everything that arrives on scroll has arrived
//   hold: 1..4          choose a caption;  pause: true  press Pause
//   faq: n              open the n-th question (from 1)
//   joined: "a@b.c"     put the page in its joined state without calling the backend
//   wait                ms to wait before the picture (default 300)
//   t                   freeze every animation at this time (ms) just before the picture
//   clip                {x, y, width, height} in viewport pixels, or a selector string
//   eval                a script to run in the page before the picture; its value is printed
const { chromium } = require('playwright');
(async () => {
  const o = JSON.parse(process.argv[2]);
  const b = await chromium.launch();
  const ctx = await b.newContext({
    viewport: { width: o.w || 1440, height: o.h || 900 }, deviceScaleFactor: o.scale || 1,
    reducedMotion: o.reduce ? 'reduce' : 'no-preference', javaScriptEnabled: o.js !== false,
    hasTouch: !!o.touch, isMobile: !!o.mobile,
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(o.url, { waitUntil: 'networkidle' });
  if (o.js !== false) await p.evaluate(() => document.fonts.ready);
  if (o.steps) {
    const total = await p.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < total; y += 300) { await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(60); }
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
  }
  if (o.joined) await p.evaluate(email => {
    document.querySelectorAll('[data-email]').forEach(el => { const s = document.createElement('b'); s.textContent = email; el.textContent = ''; el.appendChild(s); });
    document.documentElement.setAttribute('data-joined', '');
  }, o.joined);
  if (o.hold) await p.click(`label[for=demo-${o.hold}]`);
  if (o.pause) await p.click('label[for=demo-pause]');
  if (o.faq) await p.click(`.faq details:nth-of-type(${o.faq}) summary`);
  if (o.sel) await p.evaluate(([s, blk]) => document.querySelector(s).scrollIntoView({ block: blk || 'center' }), [o.sel, o.block]);
  if (o.y != null) await p.evaluate(v => scrollTo(0, v), o.y);
  await p.waitForTimeout(o.wait == null ? 300 : o.wait);
  if (o.t != null) { await p.evaluate(t => { for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = t; } catch (e) {} } }, o.t); await p.waitForTimeout(80); }
  if (o.eval) console.log(JSON.stringify(await p.evaluate(o.eval)));
  let clip = o.clip;
  if (typeof clip === 'string') {
    const r = await (await p.$(clip)).boundingBox(); const pad = o.pad || 0;
    clip = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.width + 2 * pad, height: r.height + 2 * pad };
  }
  if (o.out) await p.screenshot(clip ? { path: o.out, clip } : { path: o.out });
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));
  await b.close(); if (o.out) console.log(o.out);
})().catch(e => { console.error(e); process.exit(1); });
