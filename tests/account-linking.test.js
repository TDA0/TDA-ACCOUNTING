'use strict';
// Entries saved without an account: linking them all at once, taking it back,
// setting what an account holds now, and the account a new entry gets.
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, submitForm, clickIn, textOf, until, pause } = require('./support/app');
const layoutProblems = require('./support/layout-check');

const ALICE = 'alice@example.test';
const entry = (id, type, currency, amount, over = {}) =>
  ({ id, date: '2026-03-04', type, currency, amount, category: 'Other', note: id, accountId: null, rate: 90000, receipt: null, ...over });
// Two cash accounts, with only one entry linked to either.
const ledger = (over = {}) => ({
  entries: [
    entry('salary', 'salary', 'USD', 640),
    entry('food', 'expense', 'USD', 40.5),
    entry('swap', 'transfer', 'USD', 300, { toAccountId: null, toCurrency: 'LBP', toAmount: 26850000 }),
    entry('fuel', 'expense', 'LBP', 23000000, { accountId: 'lbp' }),
    entry('bread', 'expense', 'LBP', 150000),
    entry('gone', 'income', 'USD', 10, { accountId: 'deleted-account' }),
  ],
  recurring: [], bills: [],
  categories: { expense: ['Food', 'Other'], income: ['Business'] },
  accounts: {
    list: [
      { id: 'usd', name: 'Cash USD', type: 'cash', currency: 'USD', startingBalance: 0 },
      { id: 'lbp', name: 'Cash LBP', type: 'cash', currency: 'LBP', startingBalance: 0 },
    ],
    legacyMigrated: true, startingCashAdded: true,
  },
  profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
  ...over,
});

const funded = (over) => {
  const data = ledger(over);
  data.accounts.list[0].startingBalance = 1000;
  data.accounts.list[1].startingBalance = 50000000;
  return data;
};

let server, alice, devices;
beforeEach(() => { server = new FakeSupabase(); alice = server.addUser(ALICE); devices = []; });
afterEach(async () => { for (const d of devices) await d.close(); });
after(shutdown);

const value = (key) => server.value(alice.id, key);
const byId = () => Object.fromEntries(value('entries').map((e) => [e.id, e]));
const tab = (page, name) => clickIn(page, `.tab-btn[data-tab="${name}"]`);
async function open(data) {
  if (data) server.seed(alice.id, data);
  const device = await openDevice(server);
  devices.push(device);
  const page = await login(device, ALICE);
  await tab(page, 'accounts');
  return page;
}
const balances = (page) => page.$$eval('#acct-list .acct-item', (rows) => rows.map((r) => r.querySelector('.acct-balance')?.textContent));
const preview = (page) => page.$$eval('.link-preview-row', (rows) => rows.map((r) =>
  [r.dataset.id, r.querySelector('.link-now').textContent, r.querySelector('.link-after').textContent]));
const total = async (page) => [await textOf(page, '#footer-stat-net-usd'), await textOf(page, '#footer-stat-net-lbp')];
async function link(page) {
  await page.click('#link-apply');
  await page.click('#confirm-ok');
}
const linked = () => until(async () => value('entries').every((e) => ['usd', 'lbp'].includes(e.accountId)), 'every entry to be linked');

test('the preview shows the exact result, nothing is saved before confirming, and only accounts change', async () => {
  const page = await open(ledger());
  const before = value('entries');
  assert.deepEqual(await balances(page), ['$0.00', '-23,000,000.00 LBP']);
  assert.deepEqual(await preview(page), [
    ['usd', '$0.00', '$309.50'], ['lbp', '-23,000,000.00 LBP', '3,700,000.00 LBP'],
  ]);
  const totals = await total(page);
  assert.deepEqual(totals, ['$0.00', '-23,000,000.00 LBP'], 'the balance is the total of the accounts');
  const after = ['$309.50', '3,700,000.00 LBP'];
  assert.equal(await textOf(page, '#link-total'), after.join(' · '));

  await page.click('#link-apply');
  await page.click('#confirm-cancel');
  await pause(300);
  assert.deepEqual(value('entries'), before);

  await link(page);
  await linked();
  await until(async () => (await balances(page))[0] === '$309.50', 'the new balances');
  assert.deepEqual(await balances(page), after);
  assert.deepEqual(await total(page), after, 'the balance follows the accounts');
  assert.equal(byId().swap.accountId, 'usd');
  assert.equal(byId().swap.toAccountId, 'lbp');
  const without = (list) => list.map((e) => ({ ...e, accountId: 0, toAccountId: 0 }));
  assert.deepEqual(without(value('entries')), without(before));
  assert.equal('toAccountId' in byId().food, false, 'only transfers have a second account');

  await tab(page, 'overview');
  assert.equal(await page.locator('#ov-kpi-balance-unlinked').isVisible(), false);
  await tab(page, 'accounts');
  await page.click('#link-undo');
  await until(async () => (await balances(page))[0] === '$0.00', 'the undo');
  assert.deepEqual(value('entries'), before);
});

test('one currency can be left alone, and so can entries of deleted accounts', async () => {
  const page = await open(ledger());
  await page.selectOption('#link-to-LBP', '');
  await page.uncheck('#link-deleted');
  assert.deepEqual(await preview(page), [['usd', '$0.00', '$299.50']]);
  await link(page);
  await until(async () => byId().food.accountId === 'usd', 'the link');
  assert.equal(byId().bread.accountId, null);
  assert.equal(byId().swap.toAccountId, null);
  assert.equal(byId().gone.accountId, 'deleted-account');
});

test('with several accounts in a currency nothing is picked for the user', async () => {
  const data = ledger();
  data.accounts.list.push({ id: 'bank', name: 'Bank', type: 'bank', currency: 'USD', startingBalance: 5 });
  const page = await open(data);
  assert.equal(await page.inputValue('#link-to-USD'), '');
  await page.selectOption('#link-to-USD', 'bank');
  assert.deepEqual((await preview(page)).find((r) => r[0] === 'bank'), ['bank', '$5.00', '$314.50']);
});

test('a failed save changes nothing, and can be tried again', async () => {
  const page = await open(ledger());
  const before = value('entries');
  server.fail = (r) => r.method !== 'GET' && r.key === 'entries' && 'offline';
  await link(page);
  await until(async () => /Could not save/.test(await textOf(page, 'body')), 'the warning');
  assert.deepEqual(await balances(page), ['$0.00', '-23,000,000.00 LBP']);
  assert.deepEqual(value('entries'), before);
  assert.equal(await page.isVisible('#link-undo'), false);
  server.fail = null;
  await link(page);
  await linked();
});

test('entries changed on another device meanwhile keep that change', async () => {
  const page = await open(funded());
  const other = await open();
  await tab(other, 'add');
  await submitForm(other, { 'f-amount': '7', 'f-note': 'new one' }, 'btn-add');
  await until(async () => value('entries').length === 7, 'the entry from the other device');
  await link(page);
  await until(async () => byId().salary.accountId === 'usd', 'the link');
  assert.equal(value('entries').length, 7);
  await until(async () => (await balances(page))[0] === '$1,302.50', 'both changes on screen');
});

test('typing what an account holds now sets its starting balance', async () => {
  const page = await open(ledger());
  await page.click('.acct-item[data-id="lbp"] .acct-toggle');
  await page.click('.acct-item[data-id="lbp"] .acct-edit');
  assert.equal(await page.inputValue('.acct-edit-now'), '-23,000,000');
  await page.fill('.acct-edit-now', '1500000');
  assert.equal(await page.inputValue('.acct-edit-balance'), '24,500,000');
  await page.click('.acct-save');
  await until(async () => (await balances(page))[1] === '1,500,000.00 LBP', 'the new balance');
  assert.equal(value('accounts').list[1].startingBalance, 24500000);
});

test('a new entry goes to the only account in its currency unless another is chosen', async () => {
  const page = await open(funded({ entries: [] }));
  const add = async (note, steps) => {
    await tab(page, 'add');
    await steps();
    await page.fill('#f-note', note);
    await page.click('#btn-add');
    await until(async () => byId()[Object.keys(byId()).find((id) => byId()[id].note === note)], note);
    await until(async () => await page.inputValue('#f-amount') === '', 'an empty form');
    return value('entries').find((e) => e.note === note);
  };
  const usd = await add('dollars', () => page.fill('#f-amount', '5'));
  assert.deepEqual([usd.currency, usd.accountId], ['USD', 'usd']);
  const lbp = await add('pounds', async () => { await page.selectOption('#f-currency', 'LBP'); await page.fill('#f-amount', '90000'); });
  assert.deepEqual([lbp.currency, lbp.accountId], ['LBP', 'lbp']);
  const swap = await add('swap', async () => {
    await clickIn(page, '.type-toggle [data-type="transfer"]');
    await page.selectOption('#f-currency', 'LBP');
    await page.fill('#f-amount', '900000');
    await page.fill('#f-to-amount', '10');
  });
  assert.deepEqual([swap.currency, swap.accountId, swap.toCurrency, swap.toAccountId], ['LBP', 'lbp', 'USD', 'usd']);
});

test('an old entry without an account asks for one when it is edited, and never picks one by itself', async () => {
  const page = await open(funded());
  await tab(page, 'list');
  for (const id of ['food', 'swap']) {
    await clickIn(page, `.toggle-actions-btn[data-id="${id}"]`);
    await clickIn(page, `.edit-btn[data-id="${id}"]`);
    await page.fill('#f-note', id + ' edited');
    await page.click('#btn-add');
    await until(async () => /Choose (an|the) account/.test(await textOf(page, '#toast')), 'the question for ' + id);
    assert.equal(byId()[id].note, id);
    await page.selectOption('#f-account', 'usd');
    if (id === 'swap') await page.selectOption('#f-to-account', 'lbp');
    await page.click('#btn-add');
    await until(async () => byId()[id].note === id + ' edited', 'the edit of ' + id);
    await until(async () => await page.inputValue('#f-amount') === '', 'an empty form');
    await tab(page, 'list');
    assert.equal(byId()[id].accountId, 'usd');
  }
  assert.equal(byId().swap.toAccountId, 'lbp');
  assert.equal(byId().salary.accountId, null, 'entries that were not opened stay as they were');
});

test('Quick Add keeps the amount in the currency shown', async () => {
  const page = await open(funded({ entries: [] }));
  const quick = async (note, currency, amount) => {
    await clickIn(page, '#btn-fab-quickadd');
    // The dialog moves the focus to the amount shortly after opening.
    await until(() => page.evaluate(() => document.activeElement.id === 'qa-amount'), 'the amount field');
    await page.selectOption('#qa-currency', currency);
    await page.fill('#qa-amount', amount);
    await clickIn(page, '#qa-note-toggle');
    await page.fill('#qa-note', note);
    await page.click('#qa-save');
    await until(async () => (value('entries') || []).some((e) => e.note === note), note);
    await page.waitForSelector('#modal-quickadd', { state: 'hidden' });
    return value('entries').find((e) => e.note === note);
  };
  const lbp = await quick('pounds', 'LBP', '500000');
  assert.deepEqual([lbp.currency, lbp.amount, lbp.accountId], ['LBP', 500000, 'lbp']);
  const usd = await quick('dollars', 'USD', '3');
  assert.deepEqual([usd.currency, usd.amount, usd.accountId], ['USD', 3, 'usd']);
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`the linking card and the edit form fit a phone (${lang})`, async () => {
    const { device, page } = await openSample({ lang, large: true, viewport: { width: 320, height: 740 } });
    devices.push(device);
    await tab(page, 'accounts');
    assert.equal(await page.isVisible('#link-card'), true);
    await clickIn(page, '.acct-toggle');
    await clickIn(page, '.acct-edit');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    if (lang !== 'en') {
      const words = await page.evaluate(() => [...document.querySelectorAll('#link-card :is(h2,p,label,button,.hint), .acct-edit-form span')]
        .filter((el) => el.offsetParent).map((el) => el.innerText).join('\n'));
      assert.doesNotMatch(words, /account|entries|balance|link|backup/i);
    }
  });
}
