// Nothing outside the viewport, nothing cut, and the headline clear of the request example and form.
// Three passes: as most phones and Macs draw the page; with a scrollbar that takes up room (Windows,
// Linux, a Mac with a mouse); and with that scrollbar and the web fonts missing.
const { chromium } = require('playwright');
const OUT = process.env.YOLO_SHOTS || require('path').join(__dirname, 'shots') + '/';
const ALL = [1920, 1440, 1280, 1100, 1099, 1024, 1023, 900, 860, 859, 768, 720, 719, 600, 430, 414, 390, 375, 360, 359, 320];
const SOME = [1920, 1440, 1280, 1262, 1248, 1100, 1024, 1023, 900, 720, 719, 600, 390, 320];
const BAR = { ignoreDefaultArgs: ['--hide-scrollbars'] };
(async () => {
  for (const pass of [{ name: '', launch: {}, widths: ALL }, { name: 'bar', launch: BAR, widths: SOME }, { name: 'bar-nofont', launch: BAR, widths: SOME, nofont: true }]) {
    const b = await chromium.launch(pass.launch);
    for (const w of pass.widths) {
      const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      const p = await ctx.newPage();
      if (pass.nofont) await p.route('**/*.woff2', r => r.abort());
      await p.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/', { waitUntil: 'networkidle' });
      if (!pass.nofont) await p.evaluate(() => document.fonts.ready);
      const r = await p.evaluate(() => {
        const de = document.documentElement;
        const out = { bar: innerWidth - de.clientWidth, sw: de.scrollWidth, cw: de.clientWidth, sh: de.scrollHeight, wide: [], clipped: [] };
        for (const e of document.querySelectorAll('body *')) {
          const cs = getComputedStyle(e);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const r = e.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if (e.closest('.hp, .vh, .skip, .demo__r, .demo__auto, svg[width="0"]')) continue;
          if (r.right > de.clientWidth + 0.5 || r.left < -0.5) { if (!e.closest('.stage')) out.wide.push(e.className || e.tagName); }
          // text that does not fit its own box
          if (e.children.length === 0 && e.textContent.trim() && (e.scrollWidth > e.clientWidth + 1) && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis') out.clipped.push((e.className || e.tagName) + ':' + e.textContent.trim().slice(0, 24));
        }
        const hook = document.querySelector('.hook').getBoundingClientRect();
        const panel = document.querySelector('.permission-check').getBoundingClientRect();
        const headlineText = document.createRange();
        headlineText.selectNodeContents(document.querySelector('.hook__t'));
        out.headlineOverlapsExample = [...headlineText.getClientRects()].some(rect =>
          rect.width > 0 && rect.height > 0 && rect.right > panel.left + 1 &&
          rect.left < panel.right - 1 && rect.bottom > panel.top + 1 && rect.top < panel.bottom - 1
        );
        const form = document.querySelector('.join__row').getBoundingClientRect();
        const stage = document.querySelector('.stage').getBoundingClientRect();
        out.hookLines = Math.round(hook.height / parseFloat(getComputedStyle(document.querySelector('.hook')).lineHeight));
        out.hookPx = Math.round(parseFloat(getComputedStyle(document.querySelector('.hook')).fontSize));
        out.formClear = Math.round(form.top - hook.bottom);
        out.formBottom = Math.round(form.bottom); out.stageTop = Math.round(stage.top); out.stageH = Math.round(stage.height);
        out.wide = [...new Set(out.wide)].slice(0, 6); out.clipped = [...new Set(out.clipped)].slice(0, 6);
        return out;
      });
      console.log(String(w).padStart(4), (pass.name || '-').padEnd(10), JSON.stringify(r));
      if (!pass.name && [1024, 768, 600, 320].includes(w)) await p.screenshot({ path: OUT + `w-${w}.png`, fullPage: true });
      if (pass.name && [1100, 390].includes(w)) await p.screenshot({ path: OUT + `w-${w}-${pass.name}.png` });
      await ctx.close();
    }
    await b.close();
  }
})();
