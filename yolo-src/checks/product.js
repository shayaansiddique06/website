// Product examples, marquee motion and session review on narrow and wide screens.
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');

const compatibility = [
  ['Claude Code', 'CLI'], ['Codex', 'CLI'], ['Antigravity', 'CLI'], ['GitHub Copilot', 'CLI'],
  ['Grok Build', 'CLI planner'], ['Chrome', 'Browser'], ['Safari', 'Browser']
];
const base = process.env.YOLO_BASE || 'http://localhost:8765';
const engine = process.argv[2] || 'chromium';

(async () => {
  const browser = await ({ chromium, webkit })[engine].launch();
  try {
    for (const width of [390, 1440]) {
      for (const reduce of [false, true]) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion: reduce ? 'reduce' : 'no-preference',
          javaScriptEnabled: !reduce
        });
        const page = await context.newPage();
        await page.goto(base + '/yolo/', { waitUntil: 'networkidle' });
        const body = await page.locator('body').innerText();
        const header = page.getByRole('banner');
        const publisher = header.getByRole('link', { name: /Millennium Research/i });
        assert.equal(await header.getByRole('link').count(), 1);
        assert.equal(await publisher.getAttribute('href'), 'https://www.millenniumresearch.ai/');
        assert.ok(await publisher.evaluate(link => {
          const box = link.getBoundingClientRect();
          return (box.left + box.right) / 2 > innerWidth / 2;
        }), 'publisher link must be on the right');
        assert.equal(await header.locator('.brand').count(), 0);
        const headline = page.getByRole('heading', { level: 1 });
        assert.equal(await headline.count(), 1);
        assert.equal((await headline.innerText()).trim(), 'YOLO');
        const hero = page.getByRole('region', { name: 'YOLO', exact: true });
        for (const text of [
          'You only live once. Don’t spend it blindly clicking “Approve.”',
          'YOLO lets your coding agent run the tests, blocks it from reading your keys, and asks you before a force push.'
        ]) {
          assert.ok(await hero.getByText(text, { exact: true }).isVisible());
        }
        assert.doesNotMatch(body, /f\*ck\s+full access/i);
        const permissionCheck = page.locator('.permission-check');
        const requests = [
          ['SSH key', 'Blocked'], ['Project test', 'Allowed'], ['Force push', 'Needs you']
        ];
        assert.equal(await permissionCheck.getByRole('radio').count(), requests.length);
        const firstRequest = permissionCheck.getByRole('radio', { name: requests[0][0], exact: true });
        assert.equal(await firstRequest.isChecked(), true);
        await firstRequest.focus();
        for (const [index, [request, decision]] of requests.entries()) {
          if (index > 0) await page.keyboard.press('ArrowRight');
          const selected = permissionCheck.getByRole('radio', { name: request, exact: true });
          assert.equal(await selected.isChecked(), true);
          const description = await selected.evaluate(input => input.ariaDescribedByElements.map(el => el.textContent.trim()));
          assert.equal(description[0], decision, 'the selected request must announce its decision');
          assert.ok(description[1]?.length > 10, 'the selected request should explain its decision');
          assert.equal(await permissionCheck.getByText(decision, { exact: true }).filter({ visible: true }).count(), 1);
        }
        const features = page.locator('.features .feature');
        assert.equal(await features.count(), 4);
        const purchaseExample = page.getByRole('region', { name: 'Would you approve this purchase?' });
        const phoneCopy = await purchaseExample.innerText();
        assert.match(phoneCopy, /simulated phone request/i);
        assert.match(phoneCopy, /Codex.*\$1,200 USD.*compute credits.*Acme Compute.*Storefront/);
        assert.match(phoneCopy, /one-time charge.*approve or deny/i);
        assert.doesNotMatch(body, /\b(?:1\s*password|one\s*password|in development)\b/i);
        assert.equal(await page.locator('.features .feature__body').count(), 0);
        for (const section of ['.hero', '.get']) {
          const privacy = page.locator(section).getByRole('link', { name: 'Waitlist privacy', exact: true });
          assert.equal(await privacy.getAttribute('href'), '/yolo/privacy/');
          assert.ok(await privacy.isVisible());
        }
        assert.doesNotMatch(body, /\b(?:free plan|pro plan|private build today)\b/i);
        assert.equal(await page.locator('#questions, .faq, .hero .join__note').count(), 0);
        assert.doesNotMatch(body, /12[ -]hours?|twelve[ -]hours?|an illustration with example data/i);
        assert.match(await page.locator('.hero .facts').innerText(), /Apple silicon/i);
        assert.match(await page.locator('#spending-title').innerText(), /pause new turns/i);
        const budget = await page.locator('.budget-example').innerText();
        assert.match(budget, /warn[\s\S]*\$4,000\b/i);
        assert.match(budget, /pause[\s\S]*\$5,000\b/i);
        assert.match(await page.locator('#scanner-title').innerText(), /skill/i);
        const scanner = page.locator('#scanner-title').locator('..');
        const warning = await scanner.locator('.scan-example').innerText();
        assert.match(await scanner.innerText(), /GitHub/i);
        assert.match(warning, /hidden (instructions|comments)/i);
        assert.match(warning, /chat.*outside server/i);
        const study = scanner.getByRole('link', { name: /case study/i });
        assert.equal(await study.getAttribute('href'), 'https://arxiv.org/html/2601.10338v1#S4.SS5.SSS2');
        assert.doesNotMatch(warning, /SKILL\.md:\d+|read the user.s private SSH key/i);

        const logos = page.locator('.agents');
        await logos.scrollIntoViewIfNeeded();
        assert.match(await logos.locator('#agents-label').innerText(), /works with/i);
        assert.match(await logos.locator('.agents__surfaces').innerText(), /desktop.*CLI.*browser/i);
        const entries = await logos.getByRole('listitem').allTextContents();
        assert.equal(entries.length, compatibility.length);
        for (const [name, surface] of compatibility) {
          assert.ok(entries.some(entry => entry.includes(name) && entry.toLowerCase().includes(surface.toLowerCase())), name + ' ' + surface);
        }
        assert.deepEqual(await logos.locator('.agents__set[aria-hidden="true"] li').allTextContents(), entries);

        const position = () => logos.locator('.agents__track').evaluate(track => track.getBoundingClientRect().x);
        const first = await position();
        await page.waitForTimeout(220);
        if (reduce) {
          assert.equal(await position(), first, 'logos move with reduced motion enabled');
          assert.equal(await logos.locator('.agents__set[aria-hidden="true"]').isVisible(), false);
          const allFit = await logos.locator('.agents__set').first().locator('li').evaluateAll(items =>
            items.every(item => { const r = item.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; })
          );
          assert.ok(allFit, 'a motion-free agent logo is outside the viewport');
        } else {
          assert.notEqual(await position(), first, 'logos did not move');
          const sets = await logos.locator('.agents__set').evaluateAll(lists => lists.map(list => {
            const rect = list.getBoundingClientRect();
            return { left: rect.left, right: rect.right, width: rect.width };
          }));
          const view = await logos.locator('.agents__window').boundingBox();
          assert.ok(Math.abs(sets[0].width - sets[1].width) < 1, 'loop copies differ in width');
          assert.ok(Math.abs(sets[0].right - sets[1].left) < 1, 'gap between loop copies');
          assert.ok(sets[0].width >= view.width - 1, 'end of loop can leave the row empty');
          await logos.locator('.agents__window').hover();
          const paused = await position();
          await page.waitForTimeout(180);
          assert.equal(await position(), paused, 'logos moved during hover');
        }

        const report = page.locator('.demo-report');
        const summary = report.locator('summary');
        assert.match(await summary.innerText(), /2 files edited/i);
        await summary.focus();
        await page.keyboard.press('Enter');
        const undoButtons = report.getByRole('checkbox');
        assert.equal(await undoButtons.count(), 2);
        // On macOS, WebKit uses Option+Tab to include all form controls.
        const nextControl = engine === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
        await page.keyboard.press(nextControl);
        assert.equal(await undoButtons.first().evaluate(el => el === document.activeElement), true);
        await page.keyboard.press('Space');
        assert.equal(await undoButtons.first().isChecked(), true);
        assert.equal(await undoButtons.last().isChecked(), false);
        assert.equal(await report.getByText('Undone', { exact: true }).filter({ visible: true }).count(), 1);
        await summary.focus();
        await page.keyboard.press('Enter');
        assert.equal(await undoButtons.count(), 0, 'collapsed example controls remain accessible');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        console.log(`passed ${engine} ${width}px: ${reduce ? 'reduced motion without scripts' : 'animated'}, logos, examples and session report`);
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
