// Contrast, measured two ways:
//  1. the palette pairs the design relies on (WCAG 2 relative luminance);
//  2. every piece of text on the rendered page, against whatever is really painted behind it (backgrounds and
//     washes composited), at rest and with each caption held, at 1440 and 390, plus the form's states.
// usage: node contrast.js <base url>
const { chromium } = require('playwright');
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
const lum = ([r, g, b]) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const over = (top, a, under) => top.map((c, i) => c * a + under[i] * (1 - a));
(async () => {
  const base = process.argv[2];
  const b = await chromium.launch();
  const ctx0 = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const p0 = await ctx0.newPage();
  await p0.goto(base + '/yolo/', { waitUntil: 'networkidle' });
  const T = await p0.evaluate(() => { const cs = getComputedStyle(document.documentElement); const o = {}; for (const n of ['bg', 'bg-2', 'bg-3', 'bg-4', 'bg-5', 'ink', 'ink-2', 'ink-3', 'ink-4', 'line', 'line-2', 'field', 'peach', 'peach-2']) o[n] = cs.getPropertyValue('--' + n).trim(); return o; });
  await ctx0.close();
  console.log('tokens', JSON.stringify(T));
  const c = n => hex(T[n]);
  const wash4 = over(c('peach'), .13, c('bg-4')), wash3 = over(c('peach'), .13, c('bg-3')), menubar = over(c('ink'), .035, c('bg-2'));
  const pairs = [
    ['ink on bg (headline, titles)', c('ink'), c('bg'), 4.5],
    ['ink-2 on bg (value sentence, answers)', c('ink-2'), c('bg'), 4.5],
    ['ink-3 on bg (notes, captions, links)', c('ink-3'), c('bg'), 4.5],
    ['ink-3 on bg-2 (closing card note)', c('ink-3'), c('bg-2'), 4.5],
    ['ink-3 on bg-3 (placeholder; tool lines)', c('ink-3'), c('bg-3'), 4.5],
    ['ink-3 on bg-4 (popover labels)', c('ink-3'), c('bg-4'), 4.5],
    ['ink-3 on the menu bar', c('ink-3'), menubar, 4.5],
    ['ink-4 on bg-3 (window chrome)', c('ink-4'), c('bg-3'), 4.5],
    ['ink-2 on bg-5 (bubbles)', c('ink-2'), c('bg-5'), 4.5],
    ['peach on bg (held caption label)', c('peach'), c('bg'), 4.5],
    ['peach on bg-3 (lit, worker window)', c('peach'), c('bg-3'), 4.5],
    ['peach on bg-4 (lit, popover; Undo)', c('peach'), c('bg-4'), 4.5],
    ['peach on washed popover row', c('peach'), wash4, 4.5],
    ['peach on washed answer row', c('peach'), wash3, 4.5],
    ['peach on bg-5 (lit, bubble credit)', c('peach'), c('bg-5'), 4.5],
    ['peach-2 on bg-3 (settled, worker window)', c('peach-2'), c('bg-3'), 4.5],
    ['peach-2 on bg-4 (settled, popover)', c('peach-2'), c('bg-4'), 4.5],
    ['peach-2 on bg-5 (settled, bubble credit)', c('peach-2'), c('bg-5'), 4.5],
    ['bg on peach (button label, lit tags)', c('bg'), c('peach'), 4.5],
    ['bg on ink (button label on hover)', c('bg'), c('ink'), 4.5],
    ['bg on peach-2 (busy button, settled tag)', c('bg'), c('peach-2'), 4.5],
    ['bg-4 on peach-2 (settled popover tag)', c('bg-4'), c('peach-2'), 4.5],
    ['field on bg (input border, outside)', c('field'), c('bg'), 3],
    ['field on bg-3 (input border, inside)', c('field'), c('bg-3'), 3],
    ['field on bg-2 (closing card input border)', c('field'), c('bg-2'), 3],
    ['ink on bg (focus ring)', c('ink'), c('bg'), 3],
    ['ink on bg-2 (focus ring in the card)', c('ink'), c('bg-2'), 3],
    ['peach on bg (button edge; invalid border)', c('peach'), c('bg'), 3],
    ['peach on bg-2 (button edge in the card)', c('peach'), c('bg-2'), 3],
    ['line on bg (decorative hairline)', c('line'), c('bg'), 0],
    ['line-2 on bg (decorative hairline)', c('line-2'), c('bg'), 0],
  ];
  let bad = 0;
  for (const [n, f, g, need] of pairs) { const r = ratio(f, g); const ok = r >= need; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + r.toFixed(2).padStart(5) + ':1  ' + n + (need ? '' : '  (not needed to read or use anything)')); }

  // every text on the page as rendered
  const audit = (p) => p.evaluate(() => {
    const parse = s => { let m = s.match(/rgba?\(([^)]+)\)/); if (m) { const v = m[1].split(/[ ,/]+/).map(parseFloat); return { c: v.slice(0, 3), a: v.length > 3 ? v[3] : 1 }; } m = s.match(/color\(srgb ([^)]+)\)/); if (m) { const v = m[1].split(/[ ,/]+/).map(parseFloat); return { c: v.slice(0, 3).map(x => x * 255), a: v.length > 3 ? v[3] : 1 }; } return null; };
    const lin = c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
    const lum = ([r, g, b]) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
    const over = (top, a, under) => top.map((c, i) => c * a + under[i] * (1 - a));
    const rows = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (seen.has(el)) continue; seen.add(el);
      if (el.closest('.vh, .hp, .skip, script, style, noscript, .wordmark, [hidden]')) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      let shown = true, op = 1;
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') shown = false; op *= parseFloat(s.opacity); }
      if (!shown || op < .05) continue;
      // what is painted behind: every ancestor's background, and any covering ::before plate, bottom up
      const layers = [];
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
        const before = getComputedStyle(e, '::before');
        if (before.content !== 'none' && before.position === 'absolute' && parseFloat(before.opacity) > 0 && before.top === '0px' && before.left === '0px' && before.right === '0px' && before.bottom === '0px') { const pb = parse(before.backgroundColor); if (pb && pb.a > 0) layers.push({ c: pb.c, a: pb.a * parseFloat(before.opacity) }); }
        const bg = parse(getComputedStyle(e).backgroundColor);
        if (bg && bg.a > 0) { layers.push(bg); if (bg.a === 1) break; }
      }
      let under = [11, 10, 9];
      for (let i = layers.length - 1; i >= 0; i--) under = over(layers[i].c, layers[i].a, under);
      const fg = parse(cs.color);
      const ink = over(fg.c, fg.a * Math.min(1, op), under);
      const a = lum(ink), g = lum(under);
      const ratio = (Math.max(a, g) + .05) / (Math.min(a, g) + .05);
      const px = parseFloat(cs.fontSize);
      const need = px >= 24 ? 3 : 4.5;
      rows.push({ ratio: +ratio.toFixed(2), need, px, text: n.textContent.trim().slice(0, 34), cls: (el.className && el.className.baseVal === undefined ? el.className : '') || el.tagName.toLowerCase(), color: cs.color, under: 'rgb(' + under.map(v => Math.round(v)).join(', ') + ')', inStage: !!el.closest('.stage') });
    }
    return rows;
  });
  const report = (label, rows) => {
    const fails = rows.filter(r => r.ratio < r.need);
    const low = [...rows].sort((x, y) => x.ratio - y.ratio)[0];
    const lowStage = rows.filter(r => r.inStage).sort((x, y) => x.ratio - y.ratio)[0];
    bad += fails.length;
    console.log((fails.length ? 'FAIL ' : 'ok   ') + label + ': ' + rows.length + ' texts, lowest ' + low.ratio + ':1 (' + low.text + ')' + (lowStage ? ', lowest in the illustration ' + lowStage.ratio + ':1 (' + lowStage.text + ')' : ''));
    for (const f of fails) console.log('       ' + f.ratio + ':1 needs ' + f.need + '  "' + f.text + '"  .' + f.cls + '  ' + f.color + ' on ' + f.under + '  ' + f.px + 'px');
  };
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.route('**/functions/v1/**', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false}' }));
    await p.goto(base + '/yolo/', { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    report(`${w} at rest`, await audit(p));
    for (const n of [1, 2, 3, 4]) { await p.evaluate(i => { document.getElementById('demo-' + i).checked = true; }, n); await p.waitForTimeout(60); report(`${w} caption ${n} held`, await audit(p)); }
    await p.evaluate(() => { document.getElementById('demo-auto').checked = true; });
    for (const d of await p.$$('.faq details')) await d.evaluate(e => { e.open = true; });
    report(`${w} every question open`, await audit(p));
    await p.fill('#email-1', 'not an address'); await p.click('.hero .btn'); await p.waitForTimeout(250);
    report(`${w} invalid address`, await audit(p));
    await p.fill('#email-1', 'dev@example.com'); await p.click('.hero .btn'); await p.waitForTimeout(600);
    report(`${w} request failed`, await audit(p));
    await p.unroute('**/functions/v1/**');
    await p.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
    await p.click('.hero .btn'); await p.waitForTimeout(900);
    report(`${w} joined`, await audit(p));
    await ctx.close();
  }
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.route('**/functions/v1/**', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false}', headers: { 'access-control-allow-origin': '*' } }));
    await p.goto(base + '/yolo/leave/?t=0b1d5a2e-3c4f-4a6b-8c7d-9e0f1a2b3c4d', { waitUntil: 'networkidle' });
    await p.click('[data-remove]'); await p.waitForTimeout(300);
    report('remove page, after a failed press', await audit(p));
    await ctx.close();
  }
  await b.close();
  console.log(bad ? bad + ' below the line' : 'all pairs and all rendered text meet AA');
})().catch(e => { console.error(e); process.exit(1); });
