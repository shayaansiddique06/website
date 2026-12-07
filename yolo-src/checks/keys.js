const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/', { waitUntil: 'networkidle' });
    await p.focus('#email-1');
    const order = [];
    const where = () => p.evaluate(() => { const a = document.activeElement; const cap = a.classList && a.classList.contains('demo__r') ? a.nextElementSibling : (a.id === 'demo-auto' ? document.querySelector('.stage') : a); const r = cap.getBoundingClientRect(); const vis = Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)); return { id: a.id || a.tagName + '.' + (a.className || ''), checked: (document.querySelector('input[name=demo]:checked') || {}).id, ringVisiblePx: Math.round(vis), ringH: Math.round(r.height), outline: getComputedStyle(cap).outlineStyle }; });
    await p.keyboard.press('Tab'); order.push(await where());       // submit button
    await p.keyboard.press('Tab'); order.push(await where());       // demo group
    for (let i = 0; i < 5; i++) { await p.keyboard.press('ArrowDown'); await p.waitForTimeout(120); order.push(await where()); }
    await p.keyboard.press('Tab'); order.push(await where());
    console.log(vp.width); order.forEach(o => console.log('   ', JSON.stringify(o)));
    await ctx.close();
  }
  await b.close();
})();
