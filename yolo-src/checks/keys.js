// Tab and the arrow keys through the illustration's controls: the order, and a focus ring in view at every stop.
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const check = (name, ok, detail) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'not ok ') + name + (ok ? '' : '  ' + JSON.stringify(detail))); };
(async () => {
  const b = await chromium.launch();
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await b.newContext({ viewport: vp, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/', { waitUntil: 'networkidle' });
    await p.focus('#email-1');
    const order = [];
    const where = () => p.evaluate(() => {
      const current = document.activeElement;
      let ring = current;
      let id = current.id || current.tagName + '.' + (current.className || '');
      if (current.matches('.demo__r')) ring = current.nextElementSibling;
      if (current.id === 'demo-auto') ring = document.querySelector('.stage');
      if (current.matches('.demo-report > summary')) id = 'report-summary';
      if (current.matches('input[name=permission]')) {
        id = 'permission-' + current.value;
        ring = current.nextElementSibling;
      }
      const box = ring.getBoundingClientRect();
      const visibleHeight = Math.max(0, Math.min(innerHeight, box.bottom) - Math.max(0, box.top));
      return {
        id, checked: document.querySelector('input[name=demo]:checked')?.id,
        ringVisiblePx: Math.round(visibleHeight), ringH: Math.round(box.height),
        outline: getComputedStyle(ring).outlineStyle
      };
    });
    await p.keyboard.press('Tab'); order.push(await where());       // submit button
    await p.keyboard.press('Tab'); order.push(await where());       // request example
    await p.keyboard.press('Tab'); order.push(await where());       // collapsed session report
    await p.keyboard.press('Tab'); order.push(await where());       // demo group
    for (let i = 0; i < 5; i++) { await p.keyboard.press('ArrowDown'); await p.waitForTimeout(120); order.push(await where()); }
    await p.keyboard.press('Tab'); order.push(await where());
    await p.keyboard.press('Tab'); order.push(await where());
    console.log(vp.width); order.forEach(o => console.log('   ', JSON.stringify(o)));
    const want = ['BUTTON.btn', 'permission-key', 'report-summary', 'demo-auto', 'demo-1', 'demo-2', 'demo-3', 'demo-4', 'demo-auto', 'A.ulink', 'email-2'];
    check(`${vp.width}: the stops come in order`, order.map(o => o.id).join() === want.join(), order.map(o => o.id));
    check(`${vp.width}: each arrow key chooses the stop it lands on`, order.slice(3, 9).every(o => o.checked === o.id), order.map(o => o.checked));
    check(`${vp.width}: every stop draws a ring`, order.every(o => o.outline !== 'none'), order.map(o => o.outline));
    // a caption's ring fits on screen whole; the picture's can be taller than a phone, so most of it is enough
    check(`${vp.width}: every ring is in view`, order.every(o => o.ringVisiblePx >= Math.min(o.ringH, vp.height * .75)), order.map(o => o.ringVisiblePx + '/' + o.ringH));
    await ctx.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
