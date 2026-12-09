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
        const formRow = document.querySelector('.hero .join__row');
        const strokes = svg.querySelectorAll('.wordmark__letters path, .wordmark__os use, .wordmark__prefix');
        const frames = [];
        const start = performance.now();
        function sample() {
          const viewport = svg.getBoundingClientRect();
          let clearance = Infinity;
          let left = Infinity;
          let right = -Infinity;
          for (const element of strokes) {
            const style = getComputedStyle(element);
            if (Number(style.opacity) < .01) continue;
            const bounds = element.getBoundingClientRect();
            const stroke = style.stroke === 'none' ? 0 : parseFloat(style.strokeWidth) * element.getScreenCTM().a / 2;
            left = Math.min(left, bounds.left - stroke);
            right = Math.max(right, bounds.right + stroke);
            clearance = Math.min(clearance, bounds.left - viewport.left - stroke,
              viewport.right - bounds.right - stroke, bounds.top - viewport.top - stroke,
              viewport.bottom - bounds.bottom - stroke);
          }
          const form = formRow.getBoundingClientRect();
          frames.push({ clearance, centerOffset: (left + right - form.left - form.right) / 2, prefix: Number(getComputedStyle(prefix).opacity),
            scale: new DOMMatrix(getComputedStyle(word).transform === 'none' ? undefined : getComputedStyle(word).transform).a });
          if (performance.now() - start < 1200) requestAnimationFrame(sample);
          else window.wordmarkFrames = frames;
        }
        requestAnimationFrame(sample);
      });
    });
    await page.goto(base + '/yolo/');
    await page.waitForFunction(() => window.wordmarkFrames);
    const frames = await page.evaluate(() => window.wordmarkFrames);
    const label = engine + ' ' + width + 'px ' + reducedMotion;
    assert.ok(Math.abs(frames.at(-1).centerOffset) < 1, label + ': settled logo must be centered over the signup form');
    assert.ok(frames.every(f => f.clearance > 2), label + ': a logo stroke reached the SVG edge; clearance ' + Math.min(...frames.map(f => f.clearance)));
    assert.equal(await page.getByRole('heading', { name: 'YOLO', level: 1 }).count(), 1);
    assert.equal(await page.locator('footer .wordmark').count(), 0);
    if (reducedMotion === 'reduce') {
      assert.ok(frames.every(f => f.prefix === 0 && f.scale === 1), label + ': expected a static mark');
    } else {
      assert.ok(frames.some(f => f.prefix > .9 && f.scale < .86), label + ': opening pose missing');
      assert.ok(frames.some(f => f.scale > .86 && f.scale < .98), label + ': no intermediate pose');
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
