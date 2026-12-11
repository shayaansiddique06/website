// Draw the site's share image (og.png, 1200 x 630) from the homepage itself: the name, the headline and
// the key graph on its graph paper, fully drawn, without the page's links or its scroll arrow, so the
// preview looks like the page it opens. Used by every page that has no image of its own.
// usage: node tools/og-home.js <homepage url> <out.png>   (OG_BROWSER=webkit to draw with WebKit)
const playwright = require('playwright');

(async () => {
  const [url, output] = process.argv.slice(2);
  const engine = process.env.OG_BROWSER === 'webkit' ? playwright.webkit : playwright.chromium;
  const browser = await engine.launch();
  try {
    // Reduced motion: the graph is shown drawn and the words are in place at once.
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      const styles = document.createElement('style');
      styles.textContent = `
        html { scrollbar-gutter: auto; }
        ::-webkit-scrollbar { display: none; }
        .masthead nav, .hero__down, .skip { display: none !important; }
        /* The name at a size that reads in a small preview, not the page's link size. */
        .masthead__name { font-size: 34px !important; }
      `;
      document.head.append(styles);
    });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    await page.screenshot({ path: output });
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
