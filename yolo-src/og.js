// Builds the share image from the page's own parts, so the two can never drift apart.
// usage: node og.js <page url> <out.png> <hook> <line>
const { chromium } = require('playwright');
(async () => {
  const [url, out, hook, line] = process.argv.slice(2);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.evaluate(({ hook, line }) => {
    const q = (s) => document.querySelector(s);
    const stage = q('.stage').cloneNode(true);
    const brand = q('.nav .brand').cloneNode(true);
    stage.querySelector('.win').remove();
    stage.querySelector('.plan').remove();
    stage.querySelector('.pop__foot').remove();
    stage.querySelector('.mb-left').replaceChildren();
    stage.removeAttribute('role'); stage.removeAttribute('aria-label');
    const css = document.createElement('style');
    css.textContent = `
      html, body { width: 1200px; height: 630px; overflow: hidden; }
      body { position: relative; background: var(--bg); }
      .og-left { position: absolute; left: 72px; top: 64px; width: 620px; }
      .og-left .brand { display: flex; gap: 13px; }
      .og-left .brand__tile { width: 34px; height: 40px; border-radius: 0; }
      .og-left .brand__tile svg { width: 34px; height: 34px; }
      .og-left .brand__word { font-size: 34px; }
      .og-hook { margin-top: 64px; font: 400 92px/.96 var(--sans); letter-spacing: -.045em; text-wrap: balance; color: var(--ink); }
      .og-line { margin-top: 28px; max-width: 580px; font-size: 27px; line-height: 1.32; letter-spacing: -.01em; color: var(--ink-2); text-wrap: balance; }
      .og-foot { position: absolute; left: 72px; bottom: 62px; font: 400 20px/1 var(--mono); letter-spacing: -.03em; color: var(--ink-3); }
      .og-stage { position: absolute; right: 64px; top: 64px; width: 400px; height: 502px; }
      .og-stage .stage { zoom: 1.14; width: calc(400px / 1.14); height: calc(502px / 1.14); border-radius: 16px; }
      .og-stage .desk { display: block; padding: 28px 24px 0; }
      .og-stage .pop { width: auto; }
      .og-stage .pop::before { left: var(--og-caret, 50%); right: auto; }
      .og-note { position: absolute; left: 0; right: 0; bottom: 13px; text-align: center; font: 400 13px/1 var(--mono); letter-spacing: -.02em; color: var(--ink); opacity: .72; }
    `;
    const left = document.createElement('div'); left.className = 'og-left';
    const h = document.createElement('p'); h.className = 'og-hook'; h.textContent = hook;
    const l = document.createElement('p'); l.className = 'og-line'; l.textContent = line;
    left.append(brand, h, l);
    const foot = document.createElement('p'); foot.className = 'og-foot'; foot.textContent = 'millenniumresearch.ai/yolo';
    const note = document.createElement('p'); note.className = 'og-note'; note.textContent = 'Illustration';
    const right = document.createElement('div'); right.className = 'og-stage'; right.append(stage, note);
    document.body.replaceChildren(q('body > svg'), css, left, foot, right);
    // hang the popover's pointer under the mark in the menu bar
    const mark = stage.querySelector('.mb-yolo').getBoundingClientRect();
    const pop = stage.querySelector('.pop').getBoundingClientRect();
    const zoom = 1.14;
    stage.style.setProperty('--og-caret', (((mark.left + mark.width / 2) - pop.left) / zoom - 6) + 'px');
  }, { hook, line });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(200);
  const fit = await p.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s).getBoundingClientRect(); return [Math.round(e.left), Math.round(e.top), Math.round(e.right), Math.round(e.bottom)]; };
    return { hook: r('.og-hook'), line: r('.og-line'), foot: r('.og-foot'), stage: r('.og-stage'), pop: r('.og-stage .pop'), note: r('.og-note') };
  });
  await p.screenshot({ path: out, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log(out, JSON.stringify(fit));
  await b.close();
})();
