'use strict';
// An expense or transfer is refused when the account holds less than the amount.
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, ready, submitForm, clickIn, textOf, until, pause } = require('./support/app');
const layoutProblems = require('./support/layout-check');

const ALICE = 'alice@example.test';
const TODAY = new Date().toISOString().slice(0, 10);
const account = (id, currency, startingBalance, over = {}) => ({ id, name: id, type: 'cash', currency, startingBalance, ...over });
const entry = (id, over = {}) => ({ id, date: '2026-03-04', type: 'expense', currency: 'USD', amount: 10, category: 'Other', note: id, accountId: 'Wallet', rate: 90000, receipt: null, ...over });
const rule = (id, over = {}) => ({
  id, name: id, type: 'expense', amount: 80, currency: 'USD', category: 'Other', accountId: 'Wallet',
  frequency: 'monthly', startDate: TODAY, nextDate: TODAY, endDate: null, active: true, ...over,
});

let server, alice, devices;
beforeEach(() => { server = new FakeSupabase(); alice = server.addUser(ALICE); devices = []; });
afterEach(async () => { for (const d of devices) await d.close(); });
after(shutdown);
const value = (key) => server.value(alice.id, key);
const says = (page, words) => until(async () => (await textOf(page, '#toast')).includes(words), words);

async function open({ list = [account('Wallet', 'USD', 50), account('Lira', 'LBP', 1000000)], ...data } = {}) {
  server.seed(alice.id, {
    entries: [], recurring: [], bills: [], categories: { expense: ['Other'], income: ['Business'] },
    accounts: { list, legacyMigrated: true, startingCashAdded: true },
    profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] }, ...data,
  });
  const device = await openDevice(server);
  devices.push(device);
  return login(device, ALICE);
}
async function refused(page, press, holds) {
  const before = value('entries');
  await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
  await press();
  await says(page, `Not enough money. ${holds}`);
  await pause(100);
  assert.deepEqual(value('entries'), before);
}
const type = (page, name) => clickIn(page, `.type-toggle [data-type="${name}"]`);

test('the entry form refuses more than the account holds, and takes all of it', async () => {
  const page = await open();
  await refused(page, () => submitForm(page, { 'f-amount': '50.01' }, 'btn-add'), 'Wallet has $50.00');
  assert.equal(await page.inputValue('#f-amount'), '50.01', 'what was typed is still there');
  await submitForm(page, { 'f-amount': '50' }, 'btn-add');
  await until(() => value('entries').length === 1, 'the expense');
  await until(async () => (await page.inputValue('#f-amount')) === '', 'the form to be ready again'); // until then a press is ignored
  await refused(page, () => submitForm(page, { 'f-amount': '1' }, 'btn-add'), 'Wallet has $0.00');
  // Money coming in is never refused.
  await type(page, 'income');
  await submitForm(page, { 'f-amount': '5' }, 'btn-add');
  await until(() => value('entries').length === 2, 'the income');
});

test('transfers and Quick add follow the same rule', async () => {
  const page = await open();
  await type(page, 'transfer');
  await refused(page, () => submitForm(page, { 'f-amount': '60', 'f-to-amount': '5000000' }, 'btn-add'), 'Wallet has $50.00');
  await clickIn(page, '#btn-fab-quickadd');
  await refused(page, () => submitForm(page, { 'qa-amount': '60' }, 'qa-save'), 'Wallet has $50.00');
  await clickIn(page, '[data-qatype="transfer"]');
  await refused(page, () => submitForm(page, { 'qa-amount': '60', 'qa-to-amount': '5000000' }, 'qa-save'), 'Wallet has $50.00');
  assert.equal(await page.isVisible('#modal-quickadd'), true);
  await submitForm(page, { 'qa-amount': '40' }, 'qa-save');
  await until(() => value('entries').length === 1, 'the transfer');
});

test('a bill is only paid when every account it uses holds its part', async () => {
  const page = await open({ bills: [{ id: 'b1', name: 'Internet', amount: 60, currency: 'USD', category: '', frequency: 'monthly', dueDay: 5, paidPeriods: {}, createdAt: '2026-01-01' }] });
  await clickIn(page, '.bill-toggle-btn[data-id="b1"]');
  await refused(page, () => clickIn(page, '#btn-pay-bill'), 'Wallet has $50.00');
  assert.deepEqual(value('bills')[0].paidPeriods, {});
  assert.equal(await page.isVisible('#modal-pay-bill'), true);
  await clickIn(page, '[data-pay="USD LBP"]');
  await submitForm(page, { 'pay-rate': '100000', 'pay-usd': '50' }, 'btn-pay-bill');
  await until(() => value('entries').length === 2, 'both parts');
});

test('an old entry can be corrected in an account below zero, but not made larger', async () => {
  const page = await open({ list: [account('Wallet', 'USD', 0), account('Lira', 'LBP', 0)], entries: [entry('old')] });
  const edit = async (values) => {
    await clickIn(page, '.toggle-actions-btn[data-id="old"]').catch(() => {});
    await clickIn(page, '.edit-btn[data-id="old"]');
    await submitForm(page, values, 'btn-add');
  };
  await edit({ 'f-note': 'better note', 'f-amount': '9' });
  await until(() => value('entries')[0].amount === 9, 'the correction');
  await refused(page, () => edit({ 'f-amount': '12' }), 'Wallet has $0.00');
});

test('a credit card may go below zero', async () => {
  const page = await open({ list: [account('Visa', 'USD', 0, { type: 'credit_card' }), account('Lira', 'LBP', 0)] });
  await submitForm(page, { 'f-amount': '30' }, 'btn-add');
  await until(() => value('entries').length === 1, 'the expense');
});

test('a recurring payment waits until the money is there, and is then added by itself', async () => {
  const page = await open({ recurring: [rule('Rent'), rule('Small', { amount: 20 })] });
  assert.deepEqual(value('entries').map((e) => e.note), ['Small']);
  assert.equal(value('recurring').find((r) => r.id === 'Rent').nextDate, TODAY);
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.match(await textOf(page, '#ov-reminders-list'), /Rent \(\$80\.00\) is waiting until Wallet has enough money/);
  await clickIn(page, '.tab-btn[data-tab="recurring"]');
  assert.match(await textOf(page, '#rec-list'), /Waiting until there is enough money/);
  await type(page, 'income');
  await submitForm(page, { 'f-amount': '100' }, 'btn-add');
  await until(() => value('entries').length === 3, 'the rent');
  await until(() => value('recurring').find((r) => r.id === 'Rent').nextDate > TODAY, 'the next date');
  await page.reload();
  await ready(page);
  await pause(200);
  assert.deepEqual(value('entries').map((e) => e.note).sort(), ['', 'Rent', 'Small']);
});

test('a salary and the rent it pays can fall due on the same day', async () => {
  await open({ recurring: [rule('Rent'), rule('Pay', { type: 'income', amount: 500 })] });
  assert.deepEqual(value('entries').map((e) => e.note).sort(), ['Pay', 'Rent']);
});

test('choosing an account shows its balance in every money form', async () => {
  const page = await open({ list: [account('Wallet', 'USD', 50), account('Bank', 'USD', -20.5), account('Lira', 'LBP', 1000000)],
    bills: [{ id: 'b1', name: 'Internet', amount: 60, currency: 'USD', category: '', frequency: 'monthly', dueDay: 5, paidPeriods: {}, createdAt: '2026-01-01' }] });
  // New entry and Quick add show the balance on the account itself, the other forms on a line under their list.
  const chosen = (row) => textOf(page, `#${row} .on b`);
  const line = (id) => textOf(page, `#${id}-balance`);
  await clickIn(page, '#btn-fab-quickadd');
  await clickIn(page, '[data-qatype="transfer"]');
  assert.equal(await chosen('qa-account-row'), '$50.00', 'it starts with the cash account');
  for (const [id, says] of [['Wallet', '$50.00'], ['Bank', '-$20.50'], ['Lira', '1,000,000.00 LBP']]) {
    for (const row of ['qa-account-row', 'qa-to-account-row']) {
      await clickIn(page, `#${row} [data-acct="${id}"]`);
      assert.equal(await chosen(row), says);
    }
  }
  await clickIn(page, '#modal-quickadd-close');
  await clickIn(page, '.bill-toggle-btn[data-id="b1"]');
  await type(page, 'transfer');
  for (const id of ['f-account', 'f-to-account', 'rec-account', 'bill-account', 'pay-usd-account']) {
    await page.evaluate((i) => { const el = document.getElementById(i); el.value = 'Wallet'; el.dispatchEvent(new Event('change', { bubbles: true })); }, id);
    if (id.startsWith('f-')) assert.equal(await chosen(id + '-choices'), '$50.00', id);
    else assert.equal(await line(id), 'Balance: $50.00', id);
  }
});

for (const lang of ['ar', 'fr']) {
  test(`the refusal is translated and fits a phone (${lang})`, async () => {
    const { device, page } = await openSample({ lang, viewport: { width: 320, height: 700 } });
    devices.push(device);
    await clickIn(page, '#btn-fab-quickadd');
    await clickIn(page, '#qa-account-row [data-acct="a1"]');
    await submitForm(page, { 'qa-amount': '90000' }, 'qa-save');
    await until(async () => /\d/.test(await textOf(page, '#toast')), 'the refusal');
    await until(async () => !/Not enough/.test(await textOf(page, '#toast')), 'the translation');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    const box = await page.locator('#toast').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320, JSON.stringify(box));
  });
}
