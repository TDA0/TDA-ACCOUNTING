'use strict';
// Bills: paid in USD, in LBP or part in each, and starting on a chosen date.

const { test, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, submitForm, clickIn, textOf, until } = require('./support/app');
const layoutProblems = require('./support/layout-check');

const EMAIL = 'amal@example.com';
const RATE = 90000;
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const PERIOD = day(0).slice(0, 7);
const bill = (over = {}) => ({
  id: 'rent', name: 'Rent', frequency: 'monthly', dueDay: null, dueMonth: null, currency: 'USD', amount: 100,
  category: '', createdAt: '2026-01-01', paidPeriods: {}, ...over,
});

let server, user;
const devices = [];
afterEach(async () => { for (const d of devices.splice(0)) await d.close(); });
after(shutdown);

async function open(bills) {
  server = new FakeSupabase();
  user = server.addUser(EMAIL);
  server.seed(user.id, {
    entries: [], recurring: [], bills,
    categories: { expense: ['Food', 'Other'], income: ['Business'] },
    accounts: { list: [
      { id: 'usd', name: 'Cash USD', type: 'cash', currency: 'USD', startingBalance: 500 },
      { id: 'lbp', name: 'Cash LBP', type: 'cash', currency: 'LBP', startingBalance: 50000000 },
    ], legacyMigrated: true, startingCashAdded: true },
    profile: { username: 'Amal', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
    exchangeRateSetting: { rate: RATE },
  });
  const device = await openDevice(server, { motion: false });
  devices.push(device);
  const page = await login(device, EMAIL);
  await clickIn(page, '.tab-btn[data-tab="bills"]');
  return page;
}
const value = (key) => server.value(user.id, key) || [];
const payments = () => value('entries').map((e) => [e.currency, e.amount, e.accountId, e.rate, e.billId, e.billPeriod]);
const status = (page) => textOf(page, '#pay-bill-status');
const amounts = (page) => page.evaluate(() => ['pay-usd', 'pay-lbp'].map((id) => document.getElementById(id).value));
async function openWindow(page, currencies) {
  await page.click('#bill-list .bill-toggle-btn');
  await page.waitForSelector('#modal-pay-bill', { state: 'visible' });
  if (currencies) await page.click(`[data-pay="${currencies}"]`);
}
async function pay(page) {
  await page.click('#btn-pay-bill');
  await page.waitForSelector('#modal-pay-bill', { state: 'hidden' });
  await until(() => value('bills')[0].paidPeriods[PERIOD] === true, 'the payment');
}
async function balances(page) {
  await clickIn(page, '.tab-btn[data-tab="accounts"]');
  const list = await page.$$eval('#acct-list .acct-item', (rows) => rows.map((r) => Number(r.querySelector('.acct-balance').textContent.replace(/[^0-9.-]/g, ''))));
  await clickIn(page, '.tab-btn[data-tab="bills"]');
  return list;
}

test('a bill opens ready to be paid in its own currency', async () => {
  const page = await open([bill()]);
  await openWindow(page);
  assert.equal(await page.inputValue('#pay-usd'), '100');
  assert.equal(await page.isVisible('#pay-lbp'), false);
  assert.equal(await page.isVisible('#pay-rate'), false);
  await pay(page);
  assert.deepEqual(payments(), [['USD', 100, 'usd', RATE, 'rent', PERIOD]]);
  assert.equal(await page.locator('.bill-row-paid').count(), 0); // nothing special to say
});

test('a USD bill paid in LBP uses the rate shown and the LBP account', async () => {
  const page = await open([bill()]);
  await openWindow(page, 'LBP');
  assert.equal(await page.inputValue('#pay-lbp'), '9,000,000');
  await page.fill('#pay-rate', '89500');
  assert.equal(await page.inputValue('#pay-lbp'), '8,950,000');
  assert.equal(await status(page), 'This covers the whole bill.');
  await pay(page);
  assert.deepEqual(payments(), [['LBP', 8950000, 'lbp', 89500, 'rent', PERIOD]]);
  assert.equal(await textOf(page, '.bill-row-paid'), 'Paid with 8,950,000.00 LBP');
  assert.deepEqual(await balances(page), [500, 41050000]);
});

test('an LBP bill paid in USD', async () => {
  const page = await open([bill({ currency: 'LBP', amount: 1000000 })]);
  await openWindow(page, 'USD');
  assert.equal(await page.inputValue('#pay-usd'), '11.11');
  assert.equal(await status(page), 'This covers the whole bill.');
  await pay(page);
  assert.deepEqual(payments(), [['USD', 11.11, 'usd', RATE, 'rent', PERIOD]]);
});

test('a bill paid part in USD and part in LBP lowers both accounts, and unpaid restores both', async () => {
  const page = await open([bill()]);
  await openWindow(page, 'USD LBP');
  assert.deepEqual(await amounts(page), ['', '']);
  await page.fill('#pay-usd', '60');
  assert.deepEqual(await amounts(page), ['60', '3,600,000']);
  assert.equal(await status(page), 'This covers the whole bill.');
  await page.fill('#pay-lbp', '3000000'); // both by hand: nothing is changed for them
  assert.deepEqual(await amounts(page), ['60', '3,000,000']);
  assert.equal(await status(page), 'This is $6.67 less than the bill.');
  await page.fill('#pay-lbp', '3600000');
  await pay(page);
  assert.deepEqual(payments(), [['USD', 60, 'usd', RATE, 'rent', PERIOD], ['LBP', 3600000, 'lbp', RATE, 'rent', PERIOD]]);
  assert.equal(await textOf(page, '.bill-row-paid'), 'Paid with $60.00 + 3,600,000.00 LBP');
  assert.deepEqual(await balances(page), [440, 46400000]);

  await page.click('#bill-list .bill-toggle-btn');
  await until(() => value('entries').length === 0, 'both entries to go');
  await until(() => value('bills')[0].paidPeriods[PERIOD] === false, 'the bill to be unpaid');
  assert.deepEqual(await balances(page), [500, 50000000]);
});

test('an empty amount or rate is refused, and closing the window pays nothing', async () => {
  const page = await open([bill()]);
  await openWindow(page, 'USD LBP');
  await page.click('#btn-pay-bill');
  assert.match(await textOf(page, '#toast'), /Enter an amount greater than 0/);
  await page.fill('#pay-rate', '');
  await page.click('#btn-pay-bill');
  assert.match(await textOf(page, '#toast'), /Enter a valid rate/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#modal-pay-bill', { state: 'hidden' });
  assert.deepEqual(value('entries'), []);
  assert.deepEqual(value('bills')[0].paidPeriods, {});
});

test('when the bill cannot be saved, trying again with other amounts charges it once', async () => {
  const page = await open([bill()]);
  await openWindow(page, 'USD LBP');
  await page.fill('#pay-usd', '60');
  server.fail = (r) => r.method !== 'GET' && r.key === 'bills' && 'error';
  await page.click('#btn-pay-bill');
  await until(async () => /Could not save/.test(await textOf(page, '#toast')), 'the warning');
  assert.equal(await page.isVisible('#modal-pay-bill'), true);
  assert.deepEqual(await amounts(page), ['60', '3,600,000']);
  server.fail = null;
  await page.fill('#pay-usd', '50');
  await pay(page);
  assert.deepEqual(payments().map((p) => p.slice(0, 2)), [['USD', 50], ['LBP', 4500000]]);
});

test('a bill that starts later waits on the Bills page only, until its day', async () => {
  const page = await open([]);
  assert.equal(await page.inputValue('#bill-start'), day(0));
  await submitForm(page, { 'bill-name': 'Gym', 'bill-amount': '20', 'bill-start': day(3) }, 'btn-bill-add');
  await until(() => value('bills').length === 1, 'the bill');
  assert.equal(value('bills')[0].createdAt, day(3));
  await until(async () => /Starting later/.test(await textOf(page, '#bill-list')), 'the later list');
  assert.match(await textOf(page, '#bill-list'), /Gym/);
  assert.equal(await page.locator('#bill-list .bill-toggle-btn').count(), 0);
  assert.doesNotMatch(await textOf(page, '#ov-bills-list'), /Gym/);
  assert.equal(await page.inputValue('#bill-start'), day(0)); // ready for the next bill

  // Its date can be brought forward.
  await page.click('#bill-list .bill-edit-btn');
  assert.equal(await page.inputValue('#bill-start'), day(3));
  await submitForm(page, { 'bill-start': day(0) }, 'btn-bill-add');
  await page.waitForSelector('#bill-list .bill-toggle-btn');
  assert.match(await textOf(page, '#ov-bills-list'), /Gym/);
});

test('the start date cannot be moved past a payment', async () => {
  const page = await open([bill({ paidPeriods: { '2026-02': true } })]);
  await page.click('#bill-list .bill-edit-btn');
  await submitForm(page, { 'bill-start': '2026-03-01' }, 'btn-bill-add');
  assert.match(await textOf(page, '#toast'), /already paid before that date/);
  assert.equal(value('bills')[0].createdAt, '2026-01-01');
  await submitForm(page, { 'bill-start': '2026-02-10' }, 'btn-bill-add');
  await until(() => value('bills')[0].createdAt === '2026-02-10', 'the new date');
});

// The month `n` months from now, as the site stores it.
const month = (n) => { const d = new Date(); const m = new Date(d.getFullYear(), d.getMonth() + n, 1); return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`; };

test('the coming months can be paid ahead, and each one undone', async () => {
  const page = await open([bill({ dueDay: 1, paidPeriods: { [PERIOD]: true } })]);
  for (const n of [1, 2]) {
    await page.click('#bill-list .bill-ahead-btn');
    assert.equal(await page.inputValue('#pay-period'), month(n)); // the first one not paid yet
    await page.click('#btn-pay-bill');
    await page.waitForSelector('#modal-pay-bill', { state: 'hidden' });
  }
  await until(() => value('bills')[0].paidPeriods[month(2)] === true, 'both payments');
  assert.deepEqual(value('entries').map((e) => [e.billPeriod, e.date]), [[month(1), day(0)], [month(2), day(0)]]); // dated the day it was paid
  assert.equal(await page.locator('.bill-ahead li').count(), 2);

  await page.click(`.bill-ahead-undo[data-period="${month(1)}"]`);
  await until(() => value('bills')[0].paidPeriods[month(1)] === false, 'the undo');
  assert.deepEqual(value('entries').map((e) => e.billPeriod), [month(2)]);
  assert.equal(value('bills')[0].paidPeriods[PERIOD], true);
});

test('a later month can be chosen while this one is still unpaid', async () => {
  const page = await open([bill()]);
  await openWindow(page);
  assert.equal(await page.inputValue('#pay-period'), PERIOD);
  await page.selectOption('#pay-period', month(1));
  await page.click('#btn-pay-bill');
  await until(() => value('bills')[0].paidPeriods[month(1)] === true, 'the payment');
  assert.ok(!value('bills')[0].paidPeriods[PERIOD]);
  await page.waitForSelector('.bill-ahead li');
  assert.match(await textOf(page, '#bill-list .bill-toggle-btn'), /Mark paid/);
});

test('daily and yearly bills, and one that starts later, can be paid ahead', async () => {
  const year = new Date().getFullYear();
  const page = await open([
    bill({ id: 'd', frequency: 'daily', paidPeriods: { [day(0)]: true } }),
    bill({ id: 'y', frequency: 'yearly', dueDay: 1, dueMonth: 3, paidPeriods: { [year]: true } }),
    bill({ id: 'later', createdAt: month(2) + '-10' }),
  ]);
  for (const [id, period] of [['d', day(1)], ['y', String(year + 1)], ['later', month(2)]]) {
    await page.click(`.bill-ahead-btn[data-id="${id}"]`);
    assert.equal(await page.inputValue('#pay-period'), period);
    await page.click('#btn-pay-bill');
    await page.waitForSelector('#modal-pay-bill', { state: 'hidden' });
    await until(() => value('bills').find((b) => b.id === id).paidPeriods[period] === true, id);
    await page.waitForSelector(`.bill-ahead-undo[data-id="${id}"]`);
  }
  assert.deepEqual(value('entries').map((e) => e.date), [day(0), day(0), day(0)]);
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`the payment window and a later bill fit a phone and are translated (${lang})`, async () => {
    const { device, page } = await openSample({ lang, large: true, viewport: { width: 360, height: 740 } });
    devices.push(device);
    await clickIn(page, '.tab-btn[data-tab="bills"]');
    await submitForm(page, { 'bill-name': '1', 'bill-amount': '20', 'bill-start': '2099-01-01' }, 'btn-bill-add');
    await page.waitForSelector('#bill-list h3');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    await clickIn(page, '#bill-list .bill-toggle-btn.primary');
    await page.click('[data-pay="USD LBP"]');
    await page.fill('#pay-usd', '7');
    await page.selectOption('#pay-usd-account', 'a1');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    await page.click('#btn-pay-bill');
    await page.waitForSelector('#modal-pay-bill', { state: 'hidden' });
    await clickIn(page, '#bill-list .bill-ahead-btn');
    await page.click('#btn-pay-bill');
    await page.waitForSelector('#modal-pay-bill', { state: 'hidden' });
    await page.waitForSelector('.bill-ahead');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    await clickIn(page, '#bill-list .bill-ahead-btn');
    if (lang === 'ar') {
      const words = await page.evaluate(() => document.getElementById('modal-pay-bill').innerText + document.querySelector('#bill-list h3').textContent
        + document.querySelector('#bill-list h3 ~ .ledger-row .lr-tag').textContent + document.getElementById('bill-start-hint').textContent
        + document.querySelector('.bill-ahead').textContent + document.querySelector('.bill-ahead-btn').textContent);
      const saved = await page.evaluate(() => [document.getElementById('pay-bill-name').textContent,
        ...[...document.querySelectorAll('#modal-pay-bill option[data-saved]')].map((o) => o.textContent)]);
      const left = saved.reduce((text, name) => text.replaceAll(name, ''), words).match(/[A-Za-z]{2,}/g) || [];
      assert.deepEqual(left.filter((w) => !['USD', 'LBP'].includes(w)), []);
    }
  });
}

test('deleting the payment on Entries makes the bill unpaid again, once all of it is gone', async () => {
  const page = await open([bill()]);
  await openWindow(page, 'USD LBP');
  await page.fill('#pay-usd', '40');
  await pay(page);
  assert.equal(value('entries').length, 2);
  const remove = async (left) => {
    const { id } = value('entries')[0];
    await clickIn(page, '.tab-btn[data-tab="list"]');
    await clickIn(page, `.toggle-actions-btn[data-id="${id}"]`);
    await clickIn(page, `.del-btn[data-id="${id}"]`);
    await clickIn(page, `.del-btn[data-id="${id}"]`);
    await until(() => value('entries').length === left, 'the entry to go');
    await page.waitForSelector(`#ledger-list [data-id="${id}"]`, { state: 'detached' });
  };
  await remove(1);
  assert.equal(value('bills')[0].paidPeriods[PERIOD], true);
  await remove(0);
  await until(() => value('bills')[0].paidPeriods[PERIOD] === false, 'the bill to be unpaid');
  await clickIn(page, '.tab-btn[data-tab="bills"]');
  assert.match(await textOf(page, '#bill-list .bill-toggle-btn'), /Mark paid/);
  assert.deepEqual(page.problems, []);
});
