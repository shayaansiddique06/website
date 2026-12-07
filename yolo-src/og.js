// Draw the share image from the same headline and permission example as the page.
// usage: node og.js <page url> <out.png>
const { chromium } = require('playwright');

(async () => {
  const [url, output] = process.argv.slice(2);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      const styles = document.createElement('style');
      styles.textContent = [
        'html, body { width: 1200px; height: 630px; overflow: hidden; }',
        'body { display: grid; grid-template-columns: 1fr 442px; align-items: center; gap: 60px; padding: 60px; }',
        '.og-intro .hook { font-size: 100px; }',
        '.og-intro .value { font-size: 27px; }',
        '.og-url { margin-top: 32px; font: 400 18px/1.4 var(--mono); color: var(--ink-3); }',
        '.permission__state { min-height: 330px; justify-content: center; }',
        '.permission__status { font-size: 57px; }',
        '.permission__why { max-width: 33ch; font-size: 17px; }'
      ].join('\n');
      const intro = document.createElement('div');
      intro.className = 'og-intro';
      const headline = document.querySelector('.hook').cloneNode(true);
      headline.querySelectorAll('.gate').forEach(gate => gate.remove());
      const address = document.createElement('p');
      address.className = 'og-url';
      address.textContent = 'millenniumresearch.ai/yolo';
      intro.append(document.querySelector('.hero__product').cloneNode(true), headline,
        document.querySelector('.value').cloneNode(true), address);
      const example = document.querySelector('.permission-check').cloneNode(true);
      example.querySelector('.permission__choices').remove();
      document.head.append(styles);
      document.body.replaceChildren(intro, example);
    });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: output });
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
