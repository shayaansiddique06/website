// Sample the actual SVG and CSS animation from its first rendered frame. Include stroke caps
// when measuring, since even a fully contained path can have a clipped stroke.
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const engine = process.argv[2] || 'chromium';
const base = process.env.YOLO_BASE || 'http://localhost:8765';

async function check(browser, width, reducedMotion) {
  const page = await browser.newPage({ viewport: { width, height: 950 }, reducedMotion });
  try {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const svg = document.querySelector('#hero-title svg');
        const word = svg.querySelector('.wordmark__word');
        const prefix = svg.querySelector('.wordmark__prefix');
        const outline = svg.querySelector('#wordmark-o');
        const strokes = svg.querySelectorAll('.wordmark__letters path, .wordmark__os use, .wordmark__prefix');
        const copyAndField = document.querySelectorAll('.hero .value__tagline, .hero .value__detail, .hero input[type=email]');
        const frames = [];
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        function sample(time) {
          const viewport = svg.getBoundingClientRect();
          let clearance = Infinity;
          let left = Infinity;
          for (const element of strokes) {
            const style = getComputedStyle(element);
            if (Number(style.opacity) < .01) continue;
            const bounds = element.getBoundingClientRect();
            const stroke = style.stroke === 'none' ? 0 : parseFloat(style.strokeWidth) * element.getScreenCTM().a / 2;
            left = Math.min(left, bounds.left - stroke);
            clearance = Math.min(clearance, bounds.left - viewport.left - stroke,
              viewport.right - bounds.right - stroke, bounds.top - viewport.top - stroke,
              viewport.bottom - bounds.bottom - stroke, bounds.left - stroke,
              document.documentElement.clientWidth - bounds.right - stroke);
          }
          const leftError = Math.max(...Array.from(copyAndField, el => Math.abs(left - el.getBoundingClientRect().left)));
          frames.push({ time, clearance, leftError,
            openingY: outline.getPointAtLength(0).y, prefix: Number(getComputedStyle(prefix).opacity),
            scale: new DOMMatrix(getComputedStyle(word).transform === 'none' ? undefined : getComputedStyle(word).transform).a });
          const elapsed = time - frames[0].time;
          // SVG endEvent can precede the final CSS transform paint by a frame.
          const stillMoving = svg.closest('h1').classList.contains('can-morph') || frames.at(-1).scale !== 1;
          if (elapsed < (reduced ? 150 : 1500) || (stillMoving && elapsed < 5000)) requestAnimationFrame(sample);
          else window.wordmarkFrames = frames;
        }
        requestAnimationFrame(sample);
      });
    });
    await page.goto(base + '/yolo/', { waitUntil: 'domcontentloaded' });
    if (reducedMotion !== 'reduce') {
      const email = page.locator('.hero input[type="email"]');
      await email.click();
      await email.fill('reader@example.com');
      assert.ok(await email.evaluate(e => e === document.activeElement && e.value === 'reader@example.com' &&
        document.querySelector('#hero-title').classList.contains('can-morph')), 'signup must accept input while the logo is playing');
    }
    await page.waitForFunction(() => window.wordmarkFrames);
    const frames = await page.evaluate(() => window.wordmarkFrames);
    const label = engine + ' ' + width + 'px ' + reducedMotion;
    assert.ok(frames.at(-1).leftError < 2, label + ': visible logo must line up with the copy and email field; offset ' + frames.at(-1).leftError);
    assert.ok(frames.every(f => f.clearance > 2), label + ': a logo stroke reached the SVG edge; clearance ' + Math.min(...frames.map(f => f.clearance)));
    assert.equal(await page.getByRole('heading', { name: 'YOLO', level: 1 }).count(), 1);
    assert.equal(await page.locator('footer .wordmark').count(), 0);
    if (reducedMotion === 'reduce') {
      assert.ok(frames.every(f => f.prefix === 0 && f.scale === 1), label + ': expected a static mark');
    } else {
      const opening = frames.filter(f => f.prefix > .98 && f.scale <= .841 && Math.abs(f.openingY) < .05);
      assert.ok(opening.length && opening.at(-1).time - frames[0].time >= 300, label + ': opening pose disappears too quickly');
      assert.ok(opening[0].leftError < 2, label + ': opening brackets must start at the same left edge; offset ' + opening[0].leftError);
      const moving = frames.filter(f => f.openingY < -.1 && f.openingY > -18.9);
      assert.ok(moving.length && moving.at(-1).time - moving[0].time >= 1050, label + ': bracket morph is too short');
      assert.ok(frames.some(f => f.scale > .86 && f.scale < .98), label + ': no intermediate word position');
      assert.ok(Math.abs(frames.at(-1).openingY + 19) < .01, label + ': brackets did not settle');
      assert.equal(frames.at(-1).prefix, 0);
      assert.equal(frames.at(-1).scale, 1);
    }
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await ({chromium, webkit})[engine].launch();
  try {
    for (const width of [1440, 821, 820, 390, 320]) {
      for (const reduced of ['no-preference', 'reduce']) await check(browser, width, reduced);
    }
    console.log(engine + ' logo alignment, animation and stroke clearance passed across five widths and both motion settings');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
