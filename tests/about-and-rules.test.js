'use strict';
// About us and Rules and terms: they open from the footer and from the sign-in
// page, lead to each other, and read well in each language on any screen.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDevice, openSample, shutdown, visible, clickIn } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);

const rulesOpen = (page) => page.locator('#modal-rules .rule[open]').count();

test('the rules can be read before signing in', async () => {
  const device = await openDevice({ handle: async () => ({ status: 500, body: {} }) }, { motion: false });
  const page = await device.newTab();
  await page.click('#auth-rules');
  assert.equal(await visible(page, 'modal-rules'), true);
  await page.locator('#modal-rules summary').first().click();
  await page.locator('#modal-rules .rule__text').first().waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  assert.equal(await visible(page, 'modal-rules'), false);
  assert.equal(await visible(page, 'auth-screen'), true);
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('one button opens and closes every section', async () => {
  const { device, page } = await openSample();
  await page.click('#btn-footer-rules');
  const all = await page.locator('#modal-rules .rule').count();
  assert.ok(all > 10);
  assert.equal(await rulesOpen(page), 0);
  await page.click('#rules-open-all');
  assert.equal(await rulesOpen(page), all);
  assert.equal(await page.locator('#rules-open-all').textContent(), 'Close all sections');
  await page.locator('#modal-rules summary').first().click();
  await page.getByRole('button', { name: 'Open all sections' }).click();
  assert.equal(await rulesOpen(page), all);
  await page.click('#rules-open-all');
  assert.equal(await rulesOpen(page), 0);
  await device.close();
});

test('with less motion a section is open at once', async () => {
  const { device, page } = await openSample();
  await page.click('#btn-footer-rules');
  const heights = await page.evaluate(async () => {
    const rule = document.querySelector('#modal-rules .rule');
    rule.open = true;
    const seen = [];
    for (let i = 0; i < 4; i++) { await new Promise(requestAnimationFrame); seen.push(rule.offsetHeight); }
    return seen;
  });
  assert.deepEqual(heights, heights.map(() => heights.at(-1)));
  assert.ok(heights[0] > 100);
  await device.close();
});

test('About us leads to the rules, and both lead to support', async () => {
  const { device, page } = await openSample();
  await page.click('#btn-footer-about');
  await page.click('#about-rules');
  assert.deepEqual([await visible(page, 'modal-about'), await visible(page, 'modal-rules')], [false, true]);
  await page.click('#rules-contact');
  assert.deepEqual([await visible(page, 'modal-rules'), await visible(page, 'modal-contact')], [false, true]);
  assert.equal(await page.locator('#contact-modal-title').textContent(), 'Contact support');
  await page.click('#modal-contact-close');
  await page.click('#btn-footer-about');
  await page.click('#about-contact');
  assert.deepEqual([await visible(page, 'modal-about'), await visible(page, 'modal-contact')], [false, true]);
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`both windows fit every screen (${lang})`, async () => {
    const { device, page } = await openSample({ lang, viewport: { width: 320, height: 700 } });
    for (const width of [320, 390, 820, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const name of ['about', 'rules']) {
        await clickIn(page, `#btn-footer-${name}`);
        await page.evaluate(() => document.querySelectorAll('.rule').forEach((rule) => { rule.open = true; }));
        assert.deepEqual(await page.evaluate(layoutProblems), [], `${name} at ${width}px`);
        if (process.env.KEEP_FILES) {
          await page.evaluate(() => { document.querySelector('.modal-overlay.open .modal-box').style.maxHeight = 'none'; });
          await page.locator(`#modal-${name} .modal-box`).screenshot({ path: `${process.env.KEEP_FILES}/${name}-${lang}-${width}.png` }).catch(() => {});
        }
        await clickIn(page, `#modal-${name}-close`);
      }
    }
    await device.close();
  });
}
