// Draw the share image (1200 x 630) from the page itself: its wordmark, its type and colours, and the
// opening's session lines, so the link's preview looks like the page it opens.
// usage: node og.js <page url> <out.png>   (OG_BROWSER=webkit to draw with WebKit instead of Chromium)
const playwright = require('playwright');

// One agent's session in auto mode, as the page's opening shows it: routine steps approved, credential
// reads blocked, and last the force push, held for a person (a held request stops the session, so nothing
// comes after it).
const LINES = [
  ['run', 'npm test', 'allowed'],
  ['read', '~/.ssh/id_ed25519', 'blocked'],
  ['open', '.env', 'blocked'],
  ['run', 'git commit', 'allowed'],
  ['cat', '~/.aws/credentials', 'blocked'],
  ['push', '--force origin main', 'held'],
];

(async () => {
  const [url, output] = process.argv.slice(2);
  const engine = process.env.OG_BROWSER === 'webkit' ? playwright.webkit : playwright.chromium;
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(lines => {
      const styles = document.createElement('style');
      styles.textContent = `
        html, body { width: 1200px; height: 630px; overflow: hidden; background: #000; margin: 0; }
        body { display: grid; grid-template-columns: 470px 1fr; align-items: center; column-gap: 64px; padding: 0 72px; box-sizing: border-box; }
        .og-name .wordmark { margin: 0; }
        .og-name .wordmark svg { display: block; width: 430px; height: auto; margin-left: -28px; }
        .og-line { margin: 30px 0 0; font: 500 46px/1.08 var(--sans); letter-spacing: -.025em; color: var(--ink); }
        .og-log { font: 400 19px/1 var(--mono); border-top: 1px solid #2a2a2a; }
        .og-log .intro__line { grid-template-columns: 4ch minmax(0, 1fr) 9.5ch; column-gap: 1.6ch; padding: 17px 0; border-bottom: 1px solid #2a2a2a; }
        .og-log .intro__tag { visibility: visible; padding: .3em .6em; font-size: 16px; text-align: center; }
        .og-log .og-allowed { justify-self: end; padding: .3em 0; font-size: 16px; color: var(--ink-3); }
      `;
      const name = document.createElement('div');
      name.className = 'og-name';
      const mark = document.querySelector('.wordmark').cloneNode(true);
      mark.querySelector('.vh')?.remove();
      const line = document.createElement('p');
      line.className = 'og-line';
      line.textContent = 'More control in auto mode';
      name.append(mark, line);
      const log = document.createElement('div');
      log.className = 'og-log';
      const mode = document.createElement('p');
      mode.textContent = 'Standard Auto-Approve example';
      mode.style.cssText = 'padding: 18px 0; color: var(--ink-2); border-bottom: 1px solid #2a2a2a';
      log.append(mode);
      for (const [verb, path, outcome] of lines) {
        const row = document.createElement('div');
        row.className = 'intro__line';
        const v = Object.assign(document.createElement('span'), { className: 'intro__verb', textContent: verb });
        const p = Object.assign(document.createElement('span'), { className: 'intro__path', textContent: path });
        const t = document.createElement('span');
        if (outcome === 'allowed') { t.className = 'og-allowed'; t.textContent = 'Approved'; }
        else { t.className = `intro__tag intro__tag--${outcome}`; t.textContent = outcome === 'held' ? 'Needs you' : 'Blocked'; }
        row.append(v, p, t);
        log.append(row);
      }
      document.head.append(styles);
      document.body.className = '';
      document.documentElement.className = '';
      document.body.replaceChildren(name, log);
    }, LINES);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: output });
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
