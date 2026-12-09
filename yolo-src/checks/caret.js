// Measures, at a list of widths: how far the popover's caret is from the menu-bar mark, whether the four caption
// sentences start on one line, the width of the email fields, and whether anything pokes out of the page.
// usage: node caret.js <url> [widths]
const { chromium } = require('playwright');
(async () => {
  const url = process.argv[2];
  const widths = (process.argv[3] || '320,360,390,414,480,560,640,720,768,860,900,1024,1100,1180,1248,1280,1366,1440,1680,1920').split(',').map(Number);
  const b = await chromium.launch();
  for (const w of widths) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.goto(url, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    const m = await p.evaluate(() => {
      const q = s => document.querySelector(s), bx = e => e.getBoundingClientRect();
      const mark = bx(q('.mb-yolo')), pop = bx(q('.pop'));
      const cs = getComputedStyle(q('.pop'), '::before');
      // the caret is a 12px square turned 45 degrees: its centre is its box centre
      let cx;
      if (cs.left !== 'auto' && cs.right !== 'auto') cx = pop.left + parseFloat(cs.left) + 6; else cx = NaN;
      const caps = [...document.querySelectorAll('.dstep__body > span')].map(e => Math.round(bx(e).top * 10) / 10);
      const heads = [...document.querySelectorAll('.dstep b')].map(e => Math.round(bx(e).height));
      const inputs = [...document.querySelectorAll('.join__input')].map(e => Math.round(bx(e).width));
      const btns = [...document.querySelectorAll('.join .btn')].map(e => Math.round(bx(e).width));
      const hook = bx(q('.wordmark svg')), stage = bx(q('.stage'));
      const cut = [...document.querySelectorAll('.stage code, .stage .tool > span:not(.env):not(.held), .stage .side__item, .held__t, .stage .msg, .stage .st, .stage .pop__title')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'none' && e.offsetParent).map(e => e.textContent.trim().slice(0, 24));
      return { off: Math.round((cx - (mark.left + mark.width / 2)) * 10) / 10, caps, heads, inputs, btns, sx: document.documentElement.scrollWidth, hook: [Math.round(hook.left), Math.round(hook.right)], stage: [Math.round(stage.left), Math.round(stage.right)], cut };
    });
    const rows = [...new Set(m.caps)].length;
    console.log(String(w).padStart(5), 'caret off', String(m.off).padStart(6), '| caption tops', rows === 1 ? 'level' : JSON.stringify(m.caps), '| head h', m.heads.join('/'), '| inputs', m.inputs.join('/'), 'btn', m.btns.join('/'), '| scrollW', m.sx, m.sx > w ? 'OVERFLOW' : '', '| cut', JSON.stringify(m.cut));
    await ctx.close();
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
