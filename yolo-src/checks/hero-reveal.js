// A headline can fit at rest but paint over the permission card during the opening wipe.
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');

const engine = process.argv[2] || 'chromium';
const base = process.env.YOLO_BASE || 'http://localhost:8765';

async function checkFrames(browser, width, reducedMotion) {
  const page = await browser.newPage({
    viewport: { width, height: 1100 },
    reducedMotion: reducedMotion ? 'reduce' : 'no-preference'
  });
  try {
    // Hold animations before first paint, including ones that normally finish before the fonts load.
    await page.route('**/yolo/', async route => {
      const response = await route.fetch();
      const pause = '<style>*, *::before, *::after { animation-play-state: paused !important; }</style>';
      await route.fulfill({ response, body: (await response.text()).replace('</head>', pause + '</head>') });
    });
    await page.goto(base + '/yolo/', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const headline = page.getByRole('heading', { level: 1 });
    const headingAnimations = await headline.evaluate(el => el.getAnimations({ subtree: true }).length);
    if (reducedMotion) assert.equal(headingAnimations, 0, 'headline animates in reduced motion');
    else assert.ok(headingAnimations > 0, 'opening animation did not start');

    // The card title and border are the first things covered by a bad wipe.
    const panel = page.locator('.permission__head');
    const frames = reducedMotion ? [0] : [0, 100, 250, 400, 550, 700, 850, 1000, 1150];
    // Freeze the card's own animation at its end. Only the headline advances between captures.
    await page.evaluate(() => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = 2000;
      }
    });
    await headline.evaluate(el => { el.style.opacity = '0'; });
    const unobstructed = await panel.screenshot();
    await headline.evaluate(el => { el.style.removeProperty('opacity'); });
    for (const ms of frames) {
      await headline.evaluate((el, time) => {
        for (const animation of el.getAnimations({ subtree: true })) animation.currentTime = time;
      }, ms);
      const frame = await panel.screenshot();
      assert.ok(frame.equals(unobstructed), engine + ' at ' + width + 'px, ' + ms + 'ms: headline painted over the permission card');
    }
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await ({ chromium, webkit })[engine].launch();
  try {
    for (const width of [1512, 821, 390]) {
      for (const reduced of [false, true]) await checkFrames(browser, width, reduced);
    }
    console.log(engine + ' headline frames passed on desktop, at the two-column breakpoint, and on mobile with both motion settings');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
