// Reduced motion and scripts off: is everything visible, and is anything moving?
// usage: node modes.js <base url, e.g. http://localhost:8765> <output folder>
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [base, out] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  let bad = 0;
  const say = (ok, label, extra) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + label + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
  // every piece of the page that an animation or a reveal ever hides or moves
  const PARTS = ['.nav .brand', '.brand__word', '.nav__links', '.hook__t', '.value', '.hero .signup', '.hero .facts', '.stage', '.demo__under',
    '.dstep__body', '.demo-report > summary', '#agents-label', '.agents__set:first-child li', '.feature', '.budget-example', '.scan-example', '.get h2 .w > span', '.get__line', '.get .signup', '.wordmark svg', '.wordmark__t > span', '.footer__row'];
  const probe = (p, parts, loopToo) => p.evaluate(({ parts, loopToo }) => {
    const hidden = [];
    const eff = (el) => { let o = 1, moved = false; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); o *= parseFloat(cs.opacity); if (cs.visibility === 'hidden' || cs.display === 'none') o = 0; if (e === el && cs.transform !== 'none' && cs.transform !== 'matrix(1, 0, 0, 1, 0, 0)') moved = cs.transform; } return { o, moved }; };
    for (const sel of parts) for (const el of document.querySelectorAll(sel)) { const r = eff(el); if (r.o < .999 || r.moved) hidden.push(sel + ' opacity ' + r.o.toFixed(2) + (r.moved ? ' transform ' + r.moved : '')); }
    const evs = [...document.querySelectorAll('.stage .ev')];
    const evHidden = evs.filter(e => { const cs = getComputedStyle(e); const plan = e.closest('.plan'); if (plan && getComputedStyle(plan).visibility === 'hidden') return false; /* the planner window is not part of the phone layout, as in the base */ return cs.display !== 'none' && eff(e).o < .999; }).length;
    const gates = [...document.querySelectorAll('.gate')].map(g => getComputedStyle(g).visibility).join();
    const marks = [...document.querySelectorAll('.mk path')].filter(m => { const t = getComputedStyle(m).transform; return t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)'; }).length;
    return { hidden: [...new Set(hidden)], events: evs.length, eventsHidden: loopToo ? evHidden : 'n/a', gates, bracketsOffRest: marks, animations: document.getAnimations().length, running: document.getAnimations().filter(a => a.playState === 'running').length, cls: document.documentElement.className };
  }, { parts, loopToo });
  const walk = async (p) => { const total = await p.evaluate(() => document.documentElement.scrollHeight); for (let y = 0; y < total; y += 400) { await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(50); } await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); return total; };
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    for (const mode of [{ n: 'calm', reducedMotion: 'reduce', js: true }, { n: 'nojs', reducedMotion: 'no-preference', js: false }, { n: 'nojs-calm', reducedMotion: 'reduce', js: false }]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: mode.reducedMotion, javaScriptEnabled: mode.js });
      const p = await ctx.newPage();
      const asked = []; p.on('request', r => { if (!/^http:\/\/localhost[:/]/.test(r.url())) asked.push(r.url()); });
      await p.goto(base + '/yolo/', { waitUntil: 'networkidle' });
      await p.waitForTimeout(mode.reducedMotion === 'reduce' ? 150 : 2200);
      const tag = `${w} ${mode.n}`;
      // without a scroll: is anything below the fold hidden while it waits for a reveal that will never come?
      const first = await probe(p, PARTS, mode.reducedMotion === 'reduce');
      say(first.hidden.length === 0, `${tag}: every part visible and at rest before any scroll`, first.hidden.length ? first.hidden : undefined);
      say(first.gates === 'hidden,hidden', `${tag}: the load covers are out of the way`, first.gates);
      if (mode.reducedMotion === 'reduce') {
        say(first.animations === 0, `${tag}: no animations or transitions exist`, first.animations);
        say(first.eventsHidden === 0, `${tag}: all ${first.events} events of the loop are shown (finished state)`, first.eventsHidden);
        say(first.bracketsOffRest === 0, `${tag}: every bracket is at rest`, first.bracketsOffRest);
        const total = await walk(p);
        await p.setViewportSize({ width: w, height: Math.min(total, 9000) });
        await p.waitForTimeout(400);
        const a = await p.screenshot();
        await p.waitForTimeout(900);
        const c = await p.screenshot();
        say(a.equals(c), `${tag}: two captures of the whole page 0.9 s apart are identical`);
        const after = await probe(p, PARTS, true);
        say(after.animations === 0 && after.hidden.length === 0, `${tag}: still nothing animating after scrolling the whole page`, after.animations || after.hidden.length ? after : undefined);
        fs.writeFileSync(`${out}/mode-${mode.n}-${w}.png`, c);
      } else {
        say(first.cls === '', `${tag}: no script ran`, first.cls);
        const total = await walk(p);
        await p.setViewportSize({ width: w, height: Math.min(total, 9000) });
        await p.waitForTimeout(600);
        const after = await probe(p, PARTS, false);
        say(after.hidden.length === 0, `${tag}: every part visible after scrolling`, after.hidden.length ? after.hidden : undefined);
        say(after.running > 0, `${tag}: the loop still plays (it is CSS only)`, after.running);
        await p.screenshot({ path: `${out}/mode-${mode.n}-${w}.png` });
      }
      say(asked.length === 0, `${tag}: no request left localhost`, asked.length ? asked : undefined);
      await ctx.close();
    }
  }
  // the remove page, with the answer mocked: the question, a failed press, done
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    let fail = true;
    await p.route('**/functions/v1/**', r => r.fulfill(fail ? { status: 500, contentType: 'application/json', body: '{"ok":false}', headers: { 'access-control-allow-origin': '*' } } : { status: 200, contentType: 'application/json', body: '{"ok":true}', headers: { 'access-control-allow-origin': '*' } }));
    await p.goto(base + '/yolo/leave/?t=0b1d5a2e-3c4f-4a6b-8c7d-9e0f1a2b3c4d', { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    await p.click('[data-remove]'); await p.waitForTimeout(400);
    await p.hover('.brand');
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/leave-error-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 620 } });
    await p.focus('[data-remove]'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${out}/leave-focus-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 620 } });
    const m = await ctx.newPage(); await m.setViewportSize({ width: 390, height: 700 });
    await m.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}', headers: { 'access-control-allow-origin': '*' } }));
    await m.goto(base + '/yolo/leave/?t=1c2e6b3f-4d5a-4b7c-9d8e-0f1a2b3c4d5e', { waitUntil: 'networkidle' });
    await m.screenshot({ path: `${out}/leave-ready-390.png` });
    await ctx.close();
  }
  await b.close();
  console.log(bad ? `${bad} problem(s)` : 'all clear');
})().catch(e => { console.error(e); process.exit(1); });
