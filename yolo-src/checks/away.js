// The loop rests while the illustration is off screen, and focus on it brings it back into view.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (name, ok, detail) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'not ok ') + name + (ok ? '' : '  ' + JSON.stringify(detail))); };
(async () => {
  const b = await chromium.launch();
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp, reducedMotion: 'no-preference' });
    const p = await ctx.newPage();
    await p.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/', { waitUntil: 'networkidle' });
    await p.locator('.stage').scrollIntoViewIfNeeded();
    await p.waitForTimeout(400);
    const st = () => p.locator('.stage').evaluate(stage => {
      const animations = stage.getAnimations({ subtree: true });
      return {
        away: stage.closest('.demo').classList.contains('is-away'),
        running: animations.filter(a => a.playState === 'running').length,
        paused: animations.filter(a => a.playState === 'paused').length
      };
    });
    const a = await st();
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(400);
    const c = await st();
    await p.evaluate(() => document.querySelector('.stage').scrollIntoView()); await p.waitForTimeout(400);
    const e = await st();
    // keyboard: focus on the whole-session control brings the picture into view
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(200);
    await p.focus('#demo-auto');
    await p.waitForTimeout(300);
    const f = await p.evaluate(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return { active: document.activeElement.id, visiblePx: Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)), vh: innerHeight }; });
    console.log(vp.width, 'at illustration', JSON.stringify(a), '| at footer', JSON.stringify(c), '| back', JSON.stringify(e), '| focus', JSON.stringify(f));
    check(`${vp.width}: the loop runs while the picture is in view`, !a.away && a.running > 0 && a.paused === 0, a);
    check(`${vp.width}: it rests at the foot of the page`, c.away && c.paused > 0, c);
    check(`${vp.width}: it runs again on the way back`, !e.away && e.running > 0 && e.paused === 0, e);
    check(`${vp.width}: focus on the picture brings it into view`, f.active === 'demo-auto' && f.visiblePx >= f.vh * .6, f);
    await ctx.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
