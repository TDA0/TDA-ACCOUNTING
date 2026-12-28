'use strict';
// Quick Add: every type it offers is saved as the full form would save it.

const { test, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, clickIn, textOf, until } = require('./support/app');
const layoutProblems = require('./support/layout-check');

const EMAIL = 'amal@example.com';
const USD = { id: 'usd', name: 'Cash USD', type: 'cash', currency: 'USD', startingBalance: 500 };
const LBP = { id: 'lbp', name: 'Cash LBP', type: 'cash', currency: 'LBP', startingBalance: 0 };
const BANK = { id: 'bank', name: 'Bank', type: 'bank', currency: 'USD', startingBalance: 0 };

let server, user;
const devices = [];
afterEach(async () => { for (const d of devices.splice(0)) await d.close(); });
after(shutdown);

async function open(list, viewport) {
  server = new FakeSupabase();
  user = server.addUser(EMAIL);
  server.seed(user.id, {
    entries: [], recurring: [], bills: [],
    categories: { expense: ['Food', 'Other'], income: ['Business'] },
    accounts: { list, legacyMigrated: true, startingCashAdded: true },
    profile: { username: 'Amal', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
  });
  const device = await openDevice(server, { viewport, motion: false });
  devices.push(device);
  return login(device, EMAIL);
}
const entries = () => server.value(user.id, 'entries') || [];
const type = (page, name) => clickIn(page, `[data-qatype="${name}"]`);
const account = (page, row, id) => clickIn(page, `#${row} [data-acct="${id}"]`);
const chosen = (page, row) => page.evaluate((r) => document.querySelector(`#${r} .on`).dataset.acct, row);
async function openQuick(page, name) {
  await clickIn(page, '#btn-fab-quickadd');
  // The dialog moves the focus to the amount shortly after opening.
  await until(() => page.evaluate(() => document.activeElement.id === 'qa-amount'), 'the amount field');
  await type(page, name);
}
async function saved(page, count) {
  await page.waitForSelector('#modal-quickadd', { state: 'hidden' });
  await until(() => entries().length === count, 'the entry to be stored');
  return entries().at(-1);
}
async function refused(page, message) {
  await page.click('#qa-save');
  await until(async () => (await textOf(page, '#toast')).includes(message), message);
  assert.equal(entries().length, 0);
}

test('a salary is saved without asking for a category', async () => {
  const page = await open([USD, LBP]);
  await openQuick(page, 'salary');
  assert.equal(await page.isVisible('#qa-category-grid'), false);
  assert.equal(await page.isVisible('#qa-to-amount'), false);
  await page.fill('#qa-amount', '1200');
  await page.click('#qa-save');
  const e = await saved(page, 1);
  assert.deepEqual([e.type, e.category, e.currency, e.amount, e.accountId], ['salary', 'Salary', 'USD', 1200, 'usd']);
  assert.ok(e.rate > 0);
});

test('an exchange moves both accounts, in either direction', async () => {
  const page = await open([USD, LBP]);
  await openQuick(page, 'transfer');
  assert.deepEqual([await chosen(page, 'qa-account-row'), await chosen(page, 'qa-to-account-row')], ['usd', 'lbp']);
  await page.fill('#qa-amount', '100');
  await page.press('#qa-amount', 'Enter'); // goes on to the received amount
  await page.keyboard.type('8950000');
  assert.match(await textOf(page, '#qa-rate'), /89,500 LBP per \$1/);
  await page.keyboard.press('Enter');
  const out = await saved(page, 1);
  assert.deepEqual([out.type, out.category, out.currency, out.amount, out.accountId, out.toCurrency, out.toAmount, out.toAccountId],
    ['transfer', 'Transfer', 'USD', 100, 'usd', 'LBP', 8950000, 'lbp']);

  await openQuick(page, 'transfer');
  await page.selectOption('#qa-currency', 'LBP');
  assert.equal(await page.inputValue('#qa-to-currency'), 'USD');
  await page.fill('#qa-amount', '900000');
  await page.fill('#qa-to-amount', '10');
  await page.click('#qa-save');
  const back = await saved(page, 2);
  assert.deepEqual([back.currency, back.accountId, back.toCurrency, back.toAmount, back.toAccountId], ['LBP', 'lbp', 'USD', 10, 'usd']);
  await clickIn(page, '.tab-btn[data-tab="accounts"]');
  const shown = await textOf(page, '#panel-accounts');
  assert.match(shown, /\$410\.00/);
  assert.match(shown, /8,050,000/);
});

test('a transfer between two accounts in one currency needs one amount', async () => {
  const page = await open([USD, BANK, LBP]);
  await openQuick(page, 'transfer');
  await account(page, 'qa-account-row', 'usd');
  await account(page, 'qa-to-account-row', 'bank');
  await page.fill('#qa-amount', '450');
  assert.equal(await page.inputValue('#qa-to-amount'), '450');
  await page.click('#qa-save');
  const e = await saved(page, 1);
  assert.deepEqual([e.accountId, e.toAccountId, e.currency, e.amount, e.toCurrency, e.toAmount], ['usd', 'bank', 'USD', 450, 'USD', 450]);
});

test('an incomplete transfer is refused and the window stays open', async () => {
  const page = await open([{ ...USD, type: 'other' }, BANK, LBP]);
  await openQuick(page, 'transfer');
  await refused(page, 'Choose the account'); // two in USD and neither is cash, so none is chosen yet
  await account(page, 'qa-account-row', 'usd');
  await refused(page, 'greater than 0');
  await page.fill('#qa-amount', '20');
  await refused(page, 'received amount');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'qa-to-amount');
  await account(page, 'qa-account-row', 'bank');
  await account(page, 'qa-to-account-row', 'bank');
  await refused(page, 'two different accounts');
  // Back to an exchange: the copied amount must not stay as pounds.
  await page.selectOption('#qa-to-currency', 'LBP');
  assert.equal(await page.inputValue('#qa-to-amount'), '');
  assert.equal(await page.inputValue('#qa-amount'), '20');
});

test('a failed save keeps a transfer as typed, and trying again stores it once', async () => {
  const page = await open([USD, LBP]);
  await openQuick(page, 'transfer');
  await page.fill('#qa-amount', '10');
  await page.fill('#qa-to-amount', '895000');
  server.fail = (r) => r.method !== 'GET' && r.key === 'entries' && 'offline';
  await page.click('#qa-save');
  await until(async () => (await textOf(page, '#toast')).includes('Could not save'), 'the message');
  await until(async () => (await textOf(page, '#qa-save')) === 'Save Transfer', 'the save to end');
  assert.equal(await page.inputValue('#qa-to-amount'), '895,000');
  server.fail = null;
  await page.click('#qa-save');
  await saved(page, 1);
});

for (const lang of ['en', 'ar', 'fr']) for (const width of [320, 390, 1280]) {
  test(`every type fits and is translated (${lang}, ${width}px)`, async () => {
    const { device, page } = await openSample({ lang, large: true, viewport: { width, height: 740 } });
    devices.push(device);
    await openQuick(page, 'expense');
    for (const name of ['expense', 'income', 'salary', 'transfer']) {
      await type(page, name);
      await page.fill('#qa-amount', '1000');
      if (name === 'transfer') await page.fill('#qa-to-amount', '89500000');
      assert.deepEqual(await page.evaluate(layoutProblems), [], name);
      if (lang !== 'en') {
        const words = await page.evaluate(() => [...document.querySelectorAll('#modal-quickadd :is(h2, p, button, b):not([data-saved], .qa-chip, .qa-acct-chip, .qa-acct-chip *)')]
          .filter((el) => el.checkVisibility()).map((el) => el.innerText).join('\n'));
        assert.doesNotMatch(words, /quick add|save|salary|you |account|per \$/i);
      }
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${lang}-${width}-${name}.png` });
    }
    assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  });
}
