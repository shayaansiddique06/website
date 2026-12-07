// Clicks every caption at awkward scroll positions and reports any click that moved the page.
// usage: node jump.js [js=1|0]
const { chromium } = require('playwright');
(async () => {
  const js = (process.argv[2] || '1') === '1';
  const b = await chromium.launch();
  let clicks = 0, moved = 0, wrong = 0, worst = 0; const notes = [];
  for (const vp of [{ width: 1440, height: 900 }, { width: 900, height: 700 }, { width: 390, height: 844 }]) {
    for (const step of [1, 2, 3, 4]) {
      for (const off of [-60, -30, -1, 0, 10, 23, 24, 40, 300]) {
        const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, javaScriptEnabled: js });
        const p = await ctx.newPage();
        await p.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/', { waitUntil: 'load' });
        await p.waitForTimeout(80);
        const y0 = await p.evaluate(([step, off]) => { const el = document.querySelector('.dstep--' + step); scrollTo(0, Math.max(0, el.getBoundingClientRect().top + scrollY - off)); return scrollY; }, [step, off]);
        await p.waitForTimeout(60);
        const box = await p.evaluate((step) => { const r = document.querySelector('.dstep--' + step + ' .dstep__body').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left }; }, step);
        const cy = Math.min(Math.max(box.bottom - 8, 4), vp.height - 4), cx = box.left + 30;
        await p.mouse.click(cx, cy); await p.waitForTimeout(200);
        const r1 = await p.evaluate(() => ({ y: scrollY, checked: (document.querySelector('input[name=demo]:checked') || {}).id }));
        await p.mouse.click(cx, cy - (r1.y - y0)); await p.waitForTimeout(200);
        const r2 = await p.evaluate(() => ({ y: scrollY, checked: (document.querySelector('input[name=demo]:checked') || {}).id }));
        clicks += 2;
        const m1 = Math.round(r1.y - y0), m2 = Math.round(r2.y - r1.y);
        if (m1) { moved++; worst = Math.max(worst, Math.abs(m1)); }
        if (m2) { moved++; worst = Math.max(worst, Math.abs(m2)); }
        if (r1.checked !== 'demo-' + step) { wrong++; notes.push(`${vp.width} step ${step} off ${off}: first click chose ${r1.checked}`); }
        if (r2.checked !== 'demo-auto') { wrong++; notes.push(`${vp.width} step ${step} off ${off}: second click left ${r2.checked}`); }
        if (m1 || m2) notes.push(`${vp.width} step ${step} off ${off}: moved ${m1}, ${m2}`);
        await ctx.close();
      }
    }
  }
  console.log(`scripts ${js ? 'on' : 'off'}: ${clicks} clicks, ${moved} moved the page (worst ${worst}px), ${wrong} chose the wrong state`);
  notes.slice(0, 14).forEach(n => console.log('   ' + n));
  await b.close();
  process.exit(moved || wrong ? 1 : 0);
})();
