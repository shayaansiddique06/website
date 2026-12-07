const { chromium } = require('playwright');
const OUT = process.env.YOLO_SHOTS || require('path').join(__dirname, 'shots') + '/';
let pass = 0, fail = 0;
const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(extra))); };
(async () => {
  const b = await chromium.launch();
  for (const js of [true, false]) for (const vp of [{ n: 'd', width: 1440, height: 900 }, { n: 'm', width: 390, height: 844 }]) {
    const tag = `${vp.n}${js ? '' : ' no scripts'}`;
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, reducedMotion: 'no-preference', javaScriptEnabled: js });
    const p = await ctx.newPage();
    await p.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/', { waitUntil: 'networkidle' });
    const st = async () => { // animations cannot be read without scripts, so sample pixels instead
      const el = await p.$('.stage'); const a = await el.screenshot(); await p.waitForTimeout(700); const c = await el.screenshot(); return !a.equals(c); };
    const vis = (sel) => p.evaluate((s) => { const e = document.querySelector(s); const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && e.getClientRects().length > 0; }, sel);
    await p.locator('.demo__under').scrollIntoViewIfNeeded();
    await p.evaluate(() => { const r = document.querySelector('.stage').getBoundingClientRect(); scrollBy(0, r.bottom - innerHeight + 60); });
    await p.waitForTimeout(2200);
    check(`${tag}: the loop is moving, and Pause is offered`, (await st()) && await vis('.dpause__on') && !(await vis('.dpause__off')));
    const y0 = await p.evaluate(() => scrollY);
    await p.click('.dpause__on'); await p.waitForTimeout(150);
    check(`${tag}: Pause stops the picture where it is and offers Play`, !(await st()) && await vis('.dpause__off') && !(await vis('.dpause__on')) && await p.evaluate(() => document.getElementById('demo-pause').checked));
    check(`${tag}: pausing did not move the page`, (await p.evaluate(() => scrollY)) === y0, [y0, await p.evaluate(() => scrollY)]);
    await p.screenshot({ path: OUT + `pause-${vp.n}${js ? '' : '-nojs'}.png` });
    await p.click('.dpause__off'); await p.waitForTimeout(150);
    check(`${tag}: Play starts it again`, (await st()) && await p.evaluate(() => document.getElementById('demo-auto').checked) && await vis('.dpause__on'));
    // a held caption hides the control; releasing brings it back
    await p.evaluate(() => document.querySelector('.dstep--2').scrollIntoView({ block: 'center' })); await p.waitForTimeout(150);
    await p.click('.dstep--2 .dstep__body'); await p.waitForTimeout(150);
    check(`${tag}: while a caption is held there is nothing to pause`, !(await vis('.dpause__on')) && !(await vis('.dpause__off')));
    await p.click('.dstep--2'); await p.waitForTimeout(150);
    check(`${tag}: releasing the caption brings Pause back`, await vis('.dpause__on') && await p.evaluate(() => document.getElementById('demo-auto').checked));
    if (js) {
      // keyboard: the group is Play, Pause and the four captions
      await p.focus('#demo-auto'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(150);
      const k = await p.evaluate(() => { const a = document.activeElement; const l = document.querySelector('.dpause__off'); const r = l.getBoundingClientRect(); return { id: a.id, checked: a.checked, outline: getComputedStyle(l).outlineStyle, inView: r.top >= 0 && r.bottom <= innerHeight }; });
      check(`${tag}: arrow up from Play lands on Pause, with a visible ring`, k.id === 'demo-pause' && k.checked && k.outline === 'solid' && k.inView, k);
      await p.keyboard.press('ArrowDown'); await p.waitForTimeout(100);
      check(`${tag}: arrow down returns to Play`, await p.evaluate(() => document.activeElement.id === 'demo-auto' && document.activeElement.checked));
      // Space and Enter switch between the two, from either of them
      const flips = [];
      for (const key of ['Space', 'Space', 'Enter', 'Enter']) { await p.keyboard.press(key); await p.waitForTimeout(100); flips.push(await p.evaluate(() => document.querySelector('input[name=demo]:checked').id)); }
      check(`${tag}: Space and Enter pause and play`, flips.join(' ') === 'demo-pause demo-auto demo-pause demo-auto' && await st(), flips);
      const names = await p.evaluate(() => [...document.querySelectorAll('input[name=demo]')].map(i => i.getAttribute('aria-label')));
      check(`${tag}: every control in the group has a name that starts with its visible words`, names.join(' | ') === 'Pause the illustration | Play the whole illustration | Approvals: hold the illustration on an approval | Credential files: hold the illustration on a blocked credential read | Hand-off: hold the illustration on the hand-off to a planning chat | Review and Undo: hold the illustration on the list of files touched', names);
    }
    await ctx.close();
  }
  // reduced motion: no control
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage(); await p.goto((process.env.YOLO_BASE || 'http://localhost:8765') + '/yolo/', { waitUntil: 'networkidle' });
  check('reduced motion: nothing moves and no Pause is shown', await p.evaluate(() => getComputedStyle(document.querySelector('.dpause')).display === 'none' && document.getAnimations().length === 0));
  await ctx.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
