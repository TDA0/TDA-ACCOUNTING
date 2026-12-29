'use strict';
// A transfer or exchange can cost a fee: an expense of the account the money left.
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, submitForm, clickIn, textOf, until } = require('./support/app');
const layoutProblems = require('./support/layout-check');

const ALICE = 'alice@example.test';
const account = (id, currency, startingBalance) => ({ id, name: id, type: 'cash', currency, startingBalance });
let server, alice, devices;
beforeEach(() => { server = new FakeSupabase(); alice = server.addUser(ALICE); devices = []; });
afterEach(async () => { for (const d of devices) await d.close(); });
after(shutdown);
const value = (key) => server.value(alice.id, key);
const says = (page, words) => until(async () => (await textOf(page, '#toast')).includes(words), words);

async function open() {
  server.seed(alice.id, {
    entries: [], recurring: [], bills: [], categories: { expense: ['Other'], income: ['Business'] },
    accounts: { list: [account('Cash', 'USD', 100), account('Whish', 'USD', 0), account('Lira', 'LBP', 0)], legacyMigrated: true, startingCashAdded: true },
    profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
  });
  const device = await openDevice(server, { motion: false });
  devices.push(device);
  return login(device, ALICE);
}
async function balances(page) {
  await clickIn(page, '.tab-btn[data-tab="accounts"]');
  return page.$$eval('#acct-list .acct-item', (rows) => rows.map((r) => Number(r.querySelector('.acct-balance').textContent.replace(/[^0-9.-]/g, ''))));
}
const fees = () => value('entries').filter((e) => e.type === 'expense');
async function send(page, fields) {
  await clickIn(page, '.tab-btn[data-tab="add"]');
  await clickIn(page, '.type-toggle [data-type="transfer"]');
  await submitForm(page, { 'f-to-account': 'Whish', ...fields }, 'btn-add');
}
async function press(page, kind, id) {
  await clickIn(page, '.tab-btn[data-tab="list"]');
  await clickIn(page, `.toggle-actions-btn[data-id="${id}"]`);
  await clickIn(page, `.${kind}[data-id="${id}"]`);
}

test('a fee leaves the sending account on top of the amount and counts as an expense', async () => {
  const page = await open();
  assert.equal(await page.isVisible('#f-fee'), false);
  await send(page, { 'f-amount': '50', 'f-fee': '1.5' });
  await until(() => value('entries').length === 2, 'the transfer and its fee');
  const transfer = value('entries').find((e) => e.type === 'transfer');
  assert.equal(transfer.toAmount, 50);
  assert.deepEqual(fees().map((e) => [e.id, e.amount, e.currency, e.accountId, e.category, e.date]), [[transfer.id + '-fee', 1.5, 'USD', 'Cash', 'Fees', transfer.date]]);
  await until(async () => (await page.inputValue('#f-fee')) === '', 'the form to empty after the answer');
  assert.deepEqual(await balances(page), [48.5, 50, 0]);
  await clickIn(page, '.tab-btn[data-tab="list"]');
  assert.match(await textOf(page, `.ledger-row[data-id="${transfer.id}"]`), /Fee \$1\.50/);
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.match(await textOf(page, '#ov-kpi-expense'), /\$1\.50/);

  // Editing shows it, changes it, and takes it out again.
  await press(page, 'edit-btn', transfer.id);
  assert.equal(await page.inputValue('#f-fee'), '1.5');
  await submitForm(page, { 'f-fee': '50' }, 'btn-add'); // all that is there
  await until(() => fees()[0]?.amount === 50, 'the new fee');
  assert.equal(fees().length, 1);
  await press(page, 'edit-btn', transfer.id);
  await submitForm(page, { 'f-fee': '' }, 'btn-add');
  await until(() => value('entries').length === 1, 'no fee');
  assert.deepEqual(await balances(page), [50, 50, 0]);
});

test('the amount and the fee together must be in the account', async () => {
  const page = await open();
  await send(page, { 'f-amount': '99.5', 'f-fee': '1' });
  await says(page, 'Not enough money for the amount and the fee. Cash has $100.00');
  assert.deepEqual(value('entries'), []);
});

test('deleting a transfer, or turning it into an expense, takes its fee along', async () => {
  const page = await open();
  await send(page, { 'f-amount': '10', 'f-fee': '1' });
  await until(() => value('entries').length === 2, 'the first');
  const first = value('entries').find((e) => e.type === 'transfer').id;
  await press(page, 'edit-btn', first);
  await clickIn(page, '.type-toggle [data-type="expense"]');
  await submitForm(page, { 'f-amount': '10' }, 'btn-add');
  await until(() => value('entries').length === 1, 'one expense');
  await send(page, { 'f-amount': '20', 'f-fee': '2' });
  await until(() => value('entries').length === 3, 'the second');
  const second = value('entries').find((e) => e.type === 'transfer').id;
  await press(page, 'del-btn', second);
  await clickIn(page, `.del-btn[data-id="${second}"]`);
  await until(() => value('entries').length === 1, 'both gone');
  assert.deepEqual(await balances(page), [90, 0, 0]);
});

test('the rate in the form is kept with the fee, also when the transfer is edited', async () => {
  const page = await open();
  await send(page, { 'f-amount': '10', 'f-fee': '1', 'f-rate': '89000' });
  await until(() => fees().length === 1, 'the fee');
  assert.equal(fees()[0].rate, 89000);
  await press(page, 'edit-btn', value('entries').find((e) => e.type === 'transfer').id);
  assert.equal(await page.inputValue('#f-rate'), '89,000');
  await submitForm(page, { 'f-fee': '2' }, 'btn-add');
  await until(() => fees()[0].amount === 2, 'the new fee');
  assert.equal(fees()[0].rate, 89000);
});

test('a fee turned into something else stands on its own', async () => {
  const page = await open();
  await send(page, { 'f-amount': '10', 'f-fee': '1' });
  await until(() => fees().length === 1, 'the fee');
  const transfer = value('entries').find((e) => e.type === 'transfer').id;
  await press(page, 'edit-btn', transfer + '-fee');
  await clickIn(page, '.type-toggle [data-type="income"]');
  await submitForm(page, { 'f-amount': '3' }, 'btn-add');
  await until(() => value('entries').some((e) => e.type === 'income'), 'the income');
  await press(page, 'edit-btn', transfer);
  assert.equal(await page.inputValue('#f-fee'), '');
  await submitForm(page, { 'f-fee': '2' }, 'btn-add');
  await until(() => value('entries').length === 3, 'a new fee');
  await press(page, 'del-btn', transfer);
  await clickIn(page, `.del-btn[data-id="${transfer}"]`);
  await until(() => value('entries').length === 1, 'only the income');
  assert.equal(value('entries')[0].type, 'income');
});

test('deleting a fee or its transfer also reaches the open form', async () => {
  const page = await open();
  await send(page, { 'f-amount': '10', 'f-fee': '1' });
  await until(() => fees().length === 1, 'the fee');
  const transfer = value('entries').find((e) => e.type === 'transfer').id;
  await press(page, 'edit-btn', transfer);
  await press(page, 'del-btn', transfer + '-fee');
  await clickIn(page, `.del-btn[data-id="${transfer}-fee"]`);
  await until(async () => (await page.inputValue('#f-fee')) === '', 'the field to be emptied');
  await submitForm(page, { 'f-fee': '1' }, 'btn-add');
  await until(() => value('entries').length === 2, 'the fee again');
  await press(page, 'edit-btn', transfer + '-fee');
  await press(page, 'del-btn', transfer);
  await clickIn(page, `.del-btn[data-id="${transfer}"]`);
  await until(async () => (await textOf(page, '#add-form-title')) === 'New entry', 'an empty form');
  assert.deepEqual(value('entries'), []);
});

test('a failed change leaves the transfer and its fee as they were', async () => {
  const page = await open();
  await send(page, { 'f-amount': '10', 'f-fee': '1' });
  await until(() => value('entries').length === 2, 'the transfer');
  const id = value('entries').find((e) => e.type === 'transfer').id;
  await press(page, 'edit-btn', id);
  server.fail = () => true;
  await submitForm(page, { 'f-amount': '20', 'f-fee': '5' }, 'btn-add');
  await says(page, 'Could not save');
  server.fail = null;
  await until(async () => (await balances(page))[0] === 89, 'the old balance');
  await submitForm(page, {}, 'btn-add');
  await until(async () => (await balances(page))[0] === 75, 'the new balance');
  assert.equal(fees().length, 1);
});

test('Quick add saves an exchange with its fee; a failed save leaves neither, and trying again saves each once', async () => {
  const page = await open();
  await clickIn(page, '#btn-fab-quickadd');
  assert.equal(await page.isVisible('#qa-fee'), false);
  await clickIn(page, '[data-qatype="transfer"]');
  server.fail = () => true;
  await submitForm(page, { 'qa-amount': '20', 'qa-to-amount': '1800000', 'qa-fee': '2' }, 'qa-save');
  await until(() => page.evaluate(() => document.getElementById('toast').textContent.includes('Could not save')), 'the answer');
  assert.deepEqual(await balances(page), [100, 0, 0]);
  server.fail = null;
  await clickIn(page, '#qa-save');
  await until(() => value('entries').length === 2, 'the exchange and its fee');
  await until(async () => (await balances(page))[0] === 78, 'the balances');
  assert.deepEqual(await balances(page), [78, 0, 1800000]);
  // The next one starts without a fee.
  await clickIn(page, '#btn-fab-quickadd');
  assert.equal(await page.inputValue('#qa-fee'), '');
});

test('the fee fields fit a phone, a computer and every language', async () => {
  for (const [lang, width] of [['en', 1280], ['ar', 360], ['fr', 320]]) {
    const { device, page } = await openSample({ lang, viewport: { width, height: 800 } });
    devices.push(device);
    await clickIn(page, '.tab-btn[data-tab="add"]');
    await clickIn(page, '.type-toggle [data-type="transfer"]');
    assert.deepEqual(await page.evaluate(layoutProblems), [], `${lang} form`);
    await clickIn(page, '#btn-fab-quickadd');
    await clickIn(page, '[data-qatype="transfer"]');
    assert.deepEqual(await page.evaluate(layoutProblems), [], `${lang} Quick add`);
  }
});
