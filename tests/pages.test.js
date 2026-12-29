'use strict';
// Every page on a phone, a tablet and a computer: it opens, fits the screen,
// names its controls and leaves the browser console clean.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');
const layoutProblems = require('./support/layout-check');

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

// Real ledgers hold billions of pounds, long names and busy days.
for (const [name, width, lang, text] of [
  ['a phone', 360, 'en', 1], ['a phone', 360, 'ar', 1], ['a phone', 360, 'fr', 1], ['a small phone', 320, 'fr', 1],
  ['a phone with larger text', 393, 'en', 1.3], ['a phone with larger text', 393, 'ar', 1.25],
  ['a small tablet', 768, 'ar', 1], ['a tablet', 820, 'fr', 1], ['a computer', 1280, 'en', 1],
]) {
  test(`large amounts and long names stay in place on ${name} (${width}px, ${lang})`, async () => {
    const { device, page } = await openSample({ lang, viewport: { width, height: 800 }, large: true });
    if (text !== 1) await page.addStyleTag({ content: `html { font-size: ${text * 100}% }` });
    const found = [];
    const check = async (where) => { for (const p of await page.evaluate(layoutProblems)) found.push(`${where}: ${p}`); };
    for (const tab of TABS) {
      await clickIn(page, `.tab-btn[data-tab="${tab}"]`);
      await check(tab);
      if (tab === 'overview') { await clickIn(page, '#ov-chart-presets button:nth-child(4)'); await check('overview, 12 months'); }
      if (tab === 'list') { await clickIn(page, '#ledger-list .toggle-actions-btn'); await check('entries, editing'); }
      if (tab === 'accounts') { await clickIn(page, '#acct-list .acct-toggle'); await clickIn(page, '#acct-add-toggle'); await check('accounts, editing and adding'); }
      if (tab === 'bills') { await clickIn(page, '#bill-form-toggle'); await check('bills, adding'); }
      if (tab === 'recurring') { await clickIn(page, '#rec-form-toggle'); await clickIn(page, '#panel-recurring .rec-open'); await check('recurring, editing'); }
      if (tab === 'categories') {
        await clickIn(page, '#cat-list-expense .cat-toggle');
        await clickIn(page, '#cat-add-toggle');
        await check('categories, details and adding');
        await clickIn(page, '.cat-edit');
        await check('categories, renaming');
        await clickIn(page, '#cat-kind [data-kind="income"]');
        await check('categories, income');
      }
      if (tab === 'budgets') {
        await clickIn(page, '#budget-cat-list .budget-item:last-child .budget-toggle');
        await check('budgets, one budget opened');
        for (const button of ['.budget-edit', '#budget-add-toggle', '#budget-overall-toggle']) await clickIn(page, button);
        await check('budgets, everything open');
      }
      if (tab === 'stats') { await clickIn(page, '#cal-grid-wrap .cal-cell.has-data'); await check('stats, a day of the calendar'); }
      if (tab === 'tracker') {
        await clickIn(page, '#birthday-toggle');
        await check('calendar, birthdays');
        await clickIn(page, '#actcal-bulk-toggle');
        await page.evaluate(() => scrollTo(0, 0)); // the bar stays on the screen while the days scroll behind it
        await check('calendar, choosing days');
        await clickIn(page, '#actcal-bulk-toggle');
        await clickIn(page, '.actcal-cell[data-date="2026-12-21"]');
        await check('calendar day');
        await page.keyboard.press('Escape');
      }
    }
    assert.deepEqual(found, []);
    await device.close();
  });
}

test('the footer fits a small phone before its font has loaded', async () => {
  for (const lang of ['en', 'ar', 'fr']) {
    const { device, page } = await openSample({ lang, viewport: { width: 320, height: 740 }, large: true });
    await page.addStyleTag({ content: '.site-footer, .site-footer * { font-family: "DejaVu Sans", sans-serif !important }' });
    const problems = await page.evaluate(layoutProblems);
    assert.deepEqual(problems.filter((p) => p.includes('footer')), [], lang);
    await device.close();
  }
});

test('both calendars start on Monday and fill their last week', async () => {
  const { device, page } = await openSample({ viewport: SIZES.phone, large: true });
  for (const [tab, grid, weekday, cell] of [['tracker', '#actcal-grid-wrap', '.actcal-weekday', '.actcal-cell'], ['stats', '#cal-grid-wrap', '.cal-weekday', '.cal-cell']]) {
    await clickIn(page, `.tab-btn[data-tab="${tab}"]`);
    assert.equal(await page.locator(`${grid} ${weekday}`).first().textContent(), 'Mon');
    assert.equal(await page.locator(`${grid} ${cell}`).count(), 35);
    // 1 December 2026 is a Tuesday.
    assert.equal(await page.locator(`${grid} ${cell}`).nth(1).getAttribute('data-date'), '2026-12-01');
  }
  await device.close();
});

test('the phone menu and dialogs work from the keyboard', async () => {
  const { device, page } = await openSample({ viewport: SIZES.phone });
  await page.focus('#btn-fab-quickadd');
  await page.keyboard.press('Enter');
  await until(() => page.locator('#modal-quickadd').isVisible(), 'the Quick add dialog');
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
