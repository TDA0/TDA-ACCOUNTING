'use strict';
// Bills, accounts and recurring rules saved through the (fake) database: they
// must arrive complete, survive a second device, and never be half saved.
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, shutdown, login, submitForm, clickIn, textOf, until, pause } = require('./support/app');

const ALICE = 'alice@example.test';
const now = new Date();
const TODAY = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
const PERIOD = TODAY.slice(0, 7);

const rent = (over = {}) => ({
  id: 'rent', name: 'Rent', frequency: 'monthly', dueDay: null, dueMonth: null, currency: 'USD', amount: 30,
  category: '', createdAt: '2026-01-01', paidPeriods: {}, ...over,
});
const payment = { id: 'pay', date: TODAY, type: 'expense', currency: 'USD', amount: 30, category: 'Other', note: 'Rent', accountId: 'bank', billId: 'rent', billPeriod: PERIOD, rate: 90000 };
const ledger = (over = {}) => ({
  entries: [], recurring: [], bills: [rent()],
  categories: { expense: ['Food', 'Other'], income: ['Business'] },
  accounts: {
    list: [
      { id: 'bank', name: 'Bank', type: 'bank', currency: 'USD', startingBalance: 100 },
      { id: 'lira', name: 'Lira', type: 'cash', currency: 'LBP', startingBalance: 1000000 },
    ],
    legacyMigrated: true, startingCashAdded: true,
  },
  profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
  ...over,
});

let server, alice, devices;
beforeEach(() => { server = new FakeSupabase(); alice = server.addUser(ALICE); devices = []; });
afterEach(async () => { for (const d of devices) await d.close(); });
after(shutdown);

async function open() {
  const device = await openDevice(server);
  devices.push(device);
  const page = await login(device, ALICE);
  return page;
}
const value = (key) => server.value(alice.id, key);
const saved = (key, check, what) => until(async () => { const v = value(key); return v && check(v); }, what);
const total = (page) => textOf(page, '#footer-stat-net-usd');
const payWindowOpen = (page) => page.evaluate(() => document.getElementById('modal-pay-bill').classList.contains('open'));
async function toggle(page) {
  await page.waitForSelector('#bill-list .bill-toggle-btn', { state: 'attached' });
  await clickIn(page, '#bill-list .bill-toggle-btn');
  if (await payWindowOpen(page)) await clickIn(page, '#btn-pay-bill');
}
// Other settings, such as fuel prices, save themselves in the background.
const billsAndEntries = () => ({ bills: value('bills'), entries: value('entries') });

test('a bill paid from an account is stored, and another device sees the same balances', async () => {
  server.seed(alice.id, ledger({ bills: [] }));
  const a = await open();
  await submitForm(a, { 'bill-name': 'Internet', 'bill-amount': '45', 'bill-account': 'bank' }, 'btn-bill-add');
  await saved('bills', (l) => l.length === 1, 'the bill');
  assert.equal(value('bills')[0].accountId, 'bank');
  await toggle(a);
  await saved('bills', (l) => l[0].paidPeriods[PERIOD] === true, 'the payment');
  assert.deepEqual(value('entries').map((e) => [e.accountId, e.amount, e.billPeriod]), [['bank', 45, PERIOD]]);

  const b = await open();
  assert.equal(await total(b), '$55.00');
  await clickIn(b, '.tab-btn[data-tab="accounts"]');
  assert.match(await textOf(b, '#acct-list .acct-item[data-id="bank"]'), /\$55\.00/);
  await toggle(b);
  await saved('bills', (l) => l[0].paidPeriods[PERIOD] === false, 'the undo');
  assert.deepEqual(value('entries'), []);
  await until(async () => await total(b) === '$100.00', 'the total to go back up'); // drawn after the save
});

test('a negative opening balance and a recurring rule are stored as entered', async () => {
  server.seed(alice.id, ledger());
  const page = await open();
  await submitForm(page, { 'acct-new-name': 'Card', 'acct-new-type': 'credit_card', 'acct-new-balance': '-500' }, 'acct-add-btn');
  await saved('accounts', (v) => v.list.length === 3, 'the account');
  assert.equal(value('accounts').list[2].startingBalance, -500);
  await submitForm(page, { 'rec-name': 'Generator', 'rec-amount': '200000', 'rec-currency': 'LBP', 'rec-account': 'lira', 'rec-frequency': 'yearly' }, 'btn-rec-add');
  await saved('recurring', (l) => l.length === 1 && l[0].nextDate > TODAY, 'the rule');
  assert.equal(value('recurring')[0].accountId, 'lira');
  assert.deepEqual(value('entries').map((e) => [e.currency, e.amount, e.accountId]), [['LBP', 200000, 'lira']]);
});

for (const kind of ['offline', 'error']) {
  test(`paying a bill when its payment cannot be saved (${kind}) leaves it unpaid`, async () => {
    server.seed(alice.id, ledger());
    const page = await open();
    const before = billsAndEntries();
    server.fail = (r) => r.method !== 'GET' && r.key === 'entries' && kind;
    await toggle(page);
    await until(async () => /Could not save/.test(await textOf(page, 'body')), 'the warning');
    await until(async () => /Mark paid/.test(await textOf(page, '#bill-list')), 'the bill to go back to unpaid');
    assert.deepEqual(billsAndEntries(), before);
    assert.equal(await total(page), '$100.00');
    assert.equal(await payWindowOpen(page), true); // nothing has to be typed again

    server.fail = null;
    await clickIn(page, '#btn-pay-bill');
    await saved('bills', (l) => l[0].paidPeriods[PERIOD] === true, 'the second try');
    assert.equal(value('entries').length, 1);
  });
}

test('undoing a payment that cannot be removed leaves the bill paid', async () => {
  server.seed(alice.id, ledger({ entries: [payment], bills: [rent({ accountId: 'bank', paidPeriods: { [PERIOD]: true } })] }));
  const page = await open();
  const before = billsAndEntries();
  server.fail = (r) => r.method !== 'GET' && r.key === 'entries' && 'error';
  await toggle(page);
  await until(async () => /Could not save/.test(await textOf(page, 'body')), 'the warning');
  await pause(500); // time for a wrong follow-up save of the bill to arrive
  await until(async () => /Mark unpaid/.test(await textOf(page, '#bill-list')), 'the bill to go back to paid');
  assert.deepEqual(billsAndEntries(), before);
  assert.equal(await total(page), '$70.00');
});

test('a double click on Mark paid pays once', async () => {
  server.seed(alice.id, ledger());
  const page = await open();
  await clickIn(page, '#bill-list .bill-toggle-btn');
  await page.evaluate(() => { const b = document.getElementById('btn-pay-bill'); b.click(); b.click(); });
  await saved('bills', (l) => l[0].paidPeriods[PERIOD] === true, 'the payment');
  await until(async () => /Mark unpaid/.test(await textOf(page, '#bill-list')), 'the bill to show as paid');
  assert.equal(value('entries').length, 1);
});

test('account set on one device and payment made on the other are both kept', async () => {
  server.seed(alice.id, ledger());
  const a = await open();
  const b = await open();
  await clickIn(a, '#bill-list .bill-edit-btn');
  await submitForm(a, { 'bill-account': 'bank' }, 'btn-bill-add');
  await saved('bills', (l) => l[0].accountId === 'bank', 'the account');
  await toggle(b);
  await saved('bills', (l) => l[0].paidPeriods[PERIOD] === true, 'the payment');
  assert.equal(value('bills')[0].accountId, 'bank');
  assert.equal(value('entries')[0].accountId, 'bank');
});
