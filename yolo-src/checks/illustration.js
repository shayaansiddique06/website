// The demo runs by default and each of its four captions selects a real frame without scripts.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.env.YOLO_BASE || 'http://localhost:8765';
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1440]) {
      for (const scripts of [true, false]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, javaScriptEnabled: scripts });
        const page = await context.newPage();
        await page.goto(base + '/yolo/', { waitUntil: 'networkidle' });
        const demo = page.locator('.demo');
        assert.equal(await demo.locator('.demo__under, .demo__note, .dpause, #demo-pause').count(), 0);
        assert.doesNotMatch(await demo.innerText(), /^\s*(?:pause|play)\s*$/im);
        const stage = demo.locator('.stage');
        await stage.scrollIntoViewIfNeeded();
        const names = await demo.locator('.demo__r').evaluateAll(inputs => inputs.map(input => ({
          spoken: input.getAttribute('aria-label'), visible: input.nextElementSibling.querySelector('i').textContent.trim()
        })));
        assert.equal(names.length, 4);
        assert.ok(names.every(name => name.visible && name.spoken.startsWith(name.visible)));
        const auto = demo.locator('#demo-auto');
        assert.equal(await auto.isChecked(), true);

        // Sample the rendered picture, which also works when a visitor disables JavaScript.
        const initial = await stage.screenshot();
        await page.waitForTimeout(900);
        assert.ok(!initial.equals(await stage.screenshot()), 'the overview should animate');
        const caption = demo.locator('.dstep--2');
        await caption.locator('.dstep__body').click();
        assert.equal(await demo.locator('#demo-2').isChecked(), true);
        const frames = await stage.evaluate(el => [1, 2, 3, 4].map(n =>
          getComputedStyle(el.querySelector('.ev.s' + n)).opacity
        ));
        assert.deepEqual(frames, ['1', '1', '0', '0'], 'the second caption should hold the credential-block frame');
        await caption.locator('.dstep__off').click();
        assert.equal(await auto.isChecked(), true);
        await demo.locator('.dstep--4 .dstep__body').click();
        const row = stage.locator('.tool').filter({ hasText: 'git push --force' });
        const command = row.locator('.held__t');
        // Removing the command's ellipsis mask must not reveal any clipped letter tails.
        const masked = await row.screenshot({ animations: 'disabled' });
        await command.evaluate(el => { el.style.overflow = 'visible'; });
        const unmasked = await row.screenshot({ animations: 'disabled' });
        assert.ok(masked.equals(unmasked), 'the command mask clips ink in git push --force');
        console.log(`passed illustration at ${width}px, scripts ${scripts ? 'enabled' : 'disabled'}`);
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
