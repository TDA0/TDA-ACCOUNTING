'use strict';
// Every page on a phone, a tablet and a computer: it opens, fits the screen,
// names its controls and leaves the browser console clean.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');

after(shutdown);

const TABS = ['overview', 'add', 'list', 'recurring', 'categories', 'accounts', 'budgets', 'bills', 'tracker', 'stats', 'report', 'settings', 'profile'];
const SIZES = {
  phone: { width: 360, height: 740 },
  tablet: { width: 820, height: 1180 },
  computer: { width: 1440, height: 900 },
};
const problemsOnPage = (page) => page.evaluate(() => {
  const found = [];
  const shown = (el) => el.getClientRects().length > 0;
  if (document.documentElement.scrollWidth > innerWidth + 1) found.push(`wider than the screen (${document.documentElement.scrollWidth}px)`);
  for (const el of document.querySelectorAll('input:not([type="hidden"]), select, textarea')) {
    if (shown(el) && !el.labels?.length && !el.getAttribute('aria-label')) found.push('field without a label: ' + (el.id || el.className));
  }
  for (const el of document.querySelectorAll('button, a[href]')) {
    if (shown(el) && !el.textContent.trim() && !el.getAttribute('aria-label')) found.push('button without a name: ' + (el.id || el.className));
  }
  return found;
});

for (const [size, viewport] of Object.entries(SIZES)) {
  for (const lang of ['en', 'ar', 'fr']) {
    test(`every page works on a ${size} (${lang})`, async () => {
      const { device, page } = await openSample({ lang, viewport });
      const found = [];
      for (const tab of TABS) {
        await clickIn(page, `.tab-btn[data-tab="${tab}"]`);
        assert.equal(await page.locator('.panel.active').count(), 1);
        assert.equal(await page.locator('.panel.active h1').isVisible(), true, `${tab} shows its title`);
        for (const problem of await problemsOnPage(page)) found.push(`${tab}: ${problem}`);
      }
      assert.deepEqual(found, []);
      assert.deepEqual([...page.problems, ...page.consoleErrors], []);
      await device.close();
    });
  }
}

test('the phone menu and dialogs work from the keyboard', async () => {
  const { device, page } = await openSample({ viewport: SIZES.phone });
  await page.focus('#btn-fab-quickadd');
  await page.keyboard.press('Enter');
  await until(() => page.locator('#modal-quickadd').isVisible(), 'the Quick Add dialog');
  assert.equal(await page.evaluate(() => document.getElementById('modal-quickadd').contains(document.activeElement)), true);
  await page.keyboard.press('Escape');
  await until(async () => !(await page.locator('#modal-quickadd').isVisible()), 'the dialog to close');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-fab-quickadd');
  await device.close();
});

test('Settings: dark mode is kept after a reload', async () => {
  const { device, page } = await openSample({ viewport: SIZES.computer });
  await clickIn(page, '.tab-btn[data-tab="settings"]');
  await clickIn(page, '#setting-darkmode-toggle');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await page.reload();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await device.close();
});

test('deleting a bill asks first', async () => {
  const { device, page } = await openSample({ viewport: SIZES.computer });
  await clickIn(page, '.tab-btn[data-tab="bills"]');
  const bills = () => page.locator('#panel-bills .bill-del-btn').count();
  const before = await bills();
  await page.locator('#panel-bills .bill-del-btn').first().click();
  await page.click('#confirm-cancel');
  assert.equal(await bills(), before);
  await page.locator('#panel-bills .bill-del-btn').first().click();
  await page.click('#confirm-ok');
  await until(async () => (await bills()) === before - 1, 'the bill to go');
  await device.close();
});
