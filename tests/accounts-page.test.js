'use strict';
// The Accounts page: the total and the shares, the line of each account, and what an open account shows.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf, submitForm } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const account = (id, name, currency, startingBalance, type = 'cash') => ({ id, name, type, currency, startingBalance });
const LIST = [
  account('u1', 'Cash USD', 'USD', 600), account('l1', 'Cash LBP', 'LBP', 0), account('u2', 'Whish USD', 'USD', 300, 'digital_wallet'),
  account('u3', 'TopUp USD', 'USD', 0, 'other'), account('u4', 'Card', 'USD', -50, 'credit_card'),
];
const entry = (id, date, amount, more) => ({ id, date, amount, type: 'expense', currency: 'USD', category: 'Food', note: '', accountId: 'u1', rate: 89500, ...more });
const ENTRIES = [
  entry('1', '2026-12-24', 50), entry('2', '2026-12-20', 20, { type: 'income', category: 'Gift' }), entry('3', '2026-11-29', 5),
  entry('4', '2026-12-22', 100, { type: 'transfer', category: 'Transfer', toAccountId: 'l1', toCurrency: 'LBP', toAmount: 8950000 }),
  entry('5', '2026-10-01', 7), entry('6', '2026-12-21', 9, { accountId: 'u2' }),
];
async function openAccounts({ accounts = LIST, entries = ENTRIES, ...options } = {}) {
  const { device, page } = await openSample({ ...options, ...(!options.large && { storage: {
    'accounting:entries': JSON.stringify(entries),
    'accounting:accounts': JSON.stringify({ list: accounts, legacyMigrated: true, startingCash: true }),
  } }) });
  await clickIn(page, '.tab-btn[data-tab="accounts"]');
  return { device, page };
}
const tile = (id) => `.acct-item[data-id="${id}"]`;
const words = (page, selector) => page.$$eval(selector, (all) => all.map((el) => el.textContent.trim().replace(/\s+/g, ' ')));

test('the total, the accounts per currency and their shares', async () => {
  const { device, page } = await openAccounts();
  assert.equal(await textOf(page, '#acct-total-usd'), '$699.00');
  assert.equal(await textOf(page, '#acct-total-lbp'), '8,950,000.00 LBP');
  assert.equal(await textOf(page, '#acct-count'), '5 accounts');
  assert.deepEqual(await words(page, '#acct-tiles-USD .acct-name'), ['Cash USD', 'Whish USD', 'TopUp USD', 'Card']);
  assert.deepEqual(await words(page, '#acct-tiles-LBP .acct-name'), ['Cash LBP']);
  assert.equal(await textOf(page, '#acct-sum-USD'), '$699.00');
  // An account without money has no part, and one below zero is said to be left out.
  assert.deepEqual(await words(page, '#acct-shares-USD li'), ['Cash USD 61%', 'Whish USD 39%']);
  assert.equal(await page.isVisible('#acct-shares-note'), true);
  await device.close();
});

test('past five accounts the smallest share one part', async () => {
  const accounts = [100, 200, 300, 400, 500, 600, 700].map((n, i) => account('u' + i, 'A' + i, 'USD', n)).concat(account('l1', 'L', 'LBP', 0));
  const { device, page } = await openAccounts({ accounts, entries: [] });
  assert.deepEqual(await words(page, '#acct-shares-USD li'), ['A3 14%', 'A4 18%', 'A5 21%', 'A6 25%', 'Other accounts 21%']);
  assert.equal(await page.isVisible('#acct-shares-LBP'), false);
  await device.close();
});

test('each account says what changed in 30 days, on its line too', async () => {
  const { device, page } = await openAccounts();
  // From 593: 5 went out on the third of the 30 days. The highest was 608, the lowest is today's 458.
  assert.equal(await textOf(page, `${tile('u1')} .acct-balance`), '$458.00');
  assert.equal(await textOf(page, `${tile('u1')} .acct-change`), '-$135.00 in 30 days');
  assert.equal(await textOf(page, `${tile('l1')} .acct-change`), '+8,950,000.00 LBP in 30 days');
  assert.equal(await textOf(page, `${tile('u3')} .acct-change`), 'No change in 30 days');
  assert.match(await page.getAttribute(`${tile('u1')} .account-line__stroke`, 'd'), /^M0 10L3\.45 10L6\.9 13\.33L.*L100 100$/);
  await device.close();
});

test('pressing an account opens this month and its latest entries, and pressing again closes it', async () => {
  const { device, page } = await openAccounts();
  const shown = () => page.isVisible(`${tile('u1')} .acct-more`);
  assert.equal(await shown(), false);
  await page.click(`${tile('u1')} .acct-toggle`);
  assert.equal(await shown(), true);
  assert.equal(await page.getAttribute(`${tile('u1')} .acct-toggle`, 'aria-expanded'), 'true');
  assert.deepEqual(await words(page, `${tile('u1')} .acct-month dd:not(.track)`), ['$20.00', '$150.00']);
  assert.deepEqual(await words(page, `${tile('u1')} .ov-entry__what`), [
    'Food -$50.00 expense · Thu, Dec 24', 'Transfer -$100.00 To Cash LBP · Tue, Dec 22', 'Gift +$20.00 income · Sun, Dec 20', 'Food -$5.00 expense · Sun, Nov 29']);
  await page.click(`${tile('l1')} .acct-toggle`);
  assert.deepEqual(await words(page, `${tile('l1')} .ov-entry__what`), ['Transfer +8,950,000.00 LBP From Cash USD · Tue, Dec 22']);
  await page.click(`${tile('u1')} .acct-toggle`);
  await until(async () => !(await shown()), 'the account to close');
  // The next visit starts with every account closed.
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  await clickIn(page, '.tab-btn[data-tab="accounts"]');
  assert.equal(await page.isVisible(`${tile('l1')} .acct-more`), false);
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('the buttons of an account start with that account', async () => {
  const { device, page } = await openAccounts();
  const chosen = (row) => page.$$eval(`#${row} .on`, (all) => all.map((el) => el.dataset.acct));
  await page.click(`${tile('u2')} .acct-toggle`);
  await page.click(`${tile('u2')} .acct-new`);
  assert.deepEqual(await chosen('qa-account-row'), ['u2']);
  await page.fill('#qa-amount', '12');
  await page.click('#qa-save');
  await until(async () => (await textOf(page, `${tile('u2')} .acct-balance`)) === '$279.00', 'the new balance');
  assert.equal(await page.isVisible(`${tile('u2')} .acct-more`), true); // still open, with the new entry in it
  assert.match((await words(page, `${tile('u2')} .ov-entry__what`))[0], /-\$12\.00/);
  await page.click(`${tile('l1')} .acct-toggle`);
  await page.click(`${tile('l1')} .acct-move`);
  assert.deepEqual([await chosen('qa-account-row'), await chosen('qa-to-account-row')], [['l1'], ['u1']]);
  assert.deepEqual([await page.inputValue('#qa-currency'), await page.inputValue('#qa-to-currency')], ['LBP', 'USD']);
  await page.keyboard.press('Escape');
  // All entries of the account, without a filter left from before.
  await page.evaluate(() => { document.getElementById('list-search').value = 'nothing like this'; });
  await page.click(`${tile('u1')} .acct-toggle`);
  await page.click(`${tile('u1')} .acct-all`);
  assert.equal(await page.isVisible('#panel-list'), true);
  assert.equal(await page.inputValue('#list-account-filter'), 'u1');
  assert.equal(await page.locator('#ledger-list .ledger-row').count(), 5);
  await device.close();
});

test('what is being typed stays while the page is drawn again, and an empty name is asked for', async () => {
  const { device, page } = await openAccounts();
  await page.click(`${tile('u1')} .acct-toggle`);
  await page.click(`${tile('u1')} .acct-edit`);
  await page.fill(`${tile('u1')} .acct-edit-name`, 'Wallet');
  await submitForm(page, { 'acct-new-name': 'Bank', 'acct-new-currency': 'USD', 'acct-new-balance': '5' }, 'acct-add-btn');
  await until(async () => (await page.locator('#acct-tiles-USD .acct-item').count()) === 5, 'the new account');
  assert.equal(await page.inputValue(`${tile('u1')} .acct-edit-name`), 'Wallet');
  await page.fill(`${tile('u1')} .acct-edit-name`, ' ');
  await page.click(`${tile('u1')} .acct-save`);
  assert.equal(await page.isVisible(`${tile('u1')} .acct-edit-name`), true);
  assert.equal(await textOf(page, `${tile('u1')} .acct-name`), 'Cash USD');
  await page.fill(`${tile('u1')} .acct-edit-name`, 'Wallet');
  await page.keyboard.press('Enter');
  await until(async () => (await textOf(page, `${tile('u1')} .acct-name`)) === 'Wallet', 'the new name');
  assert.equal(await page.isVisible(`${tile('u1')} .acct-more`), false);
  await page.click(`${tile('u1')} .acct-toggle`);
  await page.click(`${tile('u1')} .acct-edit`);
  await page.click(`${tile('u1')} .acct-cancel`);
  assert.equal(await page.isVisible(`${tile('u1')} .acct-latest`), true);
  await device.close();
});

test('an account opens, closes and is deleted in steps', async () => {
  const { device, page } = await openAccounts({ motion: true, viewport: PHONE });
  const rest = () => until(() => page.evaluate(() => document.getAnimations().every((a) => a.playState !== 'running')), 'the page to rest');
  const heights = (press) => page.evaluate(async ([row, selector]) => {
    const el = document.querySelector(row), seen = [el.offsetHeight];
    document.querySelector(`${row} ${selector}`).click();
    const start = performance.now();
    do { await new Promise(requestAnimationFrame); seen.push(el.offsetHeight); } while (performance.now() - start < 700);
    return seen;
  }, [tile('u2'), press]);
  await rest();
  const opening = await heights('.acct-toggle');
  assert.ok(opening.at(-1) > opening[0] + 200, 'it opened');
  assert.ok(opening.some((h) => h > opening[0] + 20 && h < opening.at(-1) - 20), 'opening passes through heights between');
  await rest();
  const closing = await heights('.acct-toggle');
  assert.equal(closing.at(-1), opening[0]);
  assert.ok(closing.some((h) => h > opening[0] + 20 && h < closing[0] - 20), 'closing passes through heights between');
  await clickIn(page, `${tile('u2')} .acct-toggle`);
  await rest();
  await clickIn(page, `${tile('u2')} .acct-del`);
  assert.equal(await textOf(page, `${tile('u2')} .acct-del`), 'Confirm?');
  await clickIn(page, `${tile('u2')} .acct-del`);
  await until(async () => (await page.locator(tile('u2')).count()) === 0, 'the account to go');
  assert.deepEqual(page.problems, []);
  await device.close();
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`an open account and its form fit every screen (${lang})`, async () => {
    const { device, page } = await openAccounts({ lang, large: true });
    const found = [];
    const check = async (what) => { for (const p of await page.evaluate(layoutProblems)) found.push(`${what}: ${p}`); };
    for (const width of [320, 360, 393, 700, 800, 1000, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await clickIn(page, '.tab-btn[data-tab="accounts"]');
      await page.$$eval('.acct-toggle', (all) => all.forEach((b) => b.click()));
      await check(`${width}, open`);
      await page.$$eval('.acct-edit', (all) => all.forEach((b) => b.click()));
      await check(`${width}, form`);
    }
    if (lang === 'ar') {
      await clickIn(page, '.tab-btn[data-tab="accounts"]');
      await clickIn(page, '.acct-toggle');
      const english = await page.evaluate(() => [...document.querySelectorAll('#panel-accounts :is(h2, h3, dt, p, button, .hlbl, .acct-change, .acct-meta)')]
        .filter((el) => el.checkVisibility() && !el.children.length && /[a-z]{4}/i.test(el.textContent.replace(/USD|LBP/g, ''))).map((el) => el.textContent));
      assert.deepEqual(english, []);
    }
    assert.deepEqual(found, []);
    await device.close();
  });
}
