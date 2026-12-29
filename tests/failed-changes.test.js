'use strict';
// A change that could not be saved must not stay on the page as if it were,
// and what the person typed must still be there for the next try.
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, shutdown, login, submitForm, clickIn, textOf, until, visible } = require('./support/app');

const ALICE = 'alice@example.test';
const entry = (id, over) => ({ id, date: '2026-03-04', type: 'expense', currency: 'USD', amount: 10, category: 'Food', note: id, accountId: 'usd', rate: 90000, ...over });
let server, alice, device, page;
beforeEach(async () => {
  server = new FakeSupabase();
  alice = server.addUser(ALICE);
  server.seed(alice.id, {
    entries: [entry('e1'), entry('e2')],
    recurring: [], accounts: { list: [{ id: 'usd', name: 'Cash USD', type: 'cash', currency: 'USD', startingBalance: 500 }], legacyMigrated: true, startingCashAdded: true },
    bills: [{ id: 'b1', name: 'Internet', amount: 45, currency: 'USD', category: 'Food', frequency: 'monthly', dueDay: 5, paidPeriods: {}, createdAt: '2026-01-01' }],
    categories: { expense: ['Food', 'Other'], income: ['Business'] },
    budgets: { overallUSD: 0, overallLBP: 0, categories: [{ id: 'c1', category: 'Food', usd: 20, lbp: 0 }] },
    exchangeRateSetting: { rate: 89500 },
    profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
  });
  device = await openDevice(server);
  page = await login(device, ALICE);
});
afterEach(async () => {
  assert.deepEqual(page.problems, []);
  await device.close();
});
after(shutdown);

const value = (key) => server.value(alice.id, key);
const toastSays = (words) => until(async () => (await textOf(page, '#toast')).includes(words), words);
const offline = (key) => { server.fail = (r) => r.method !== 'GET' && r.key === key && 'offline'; };
// Delete asks for a second press.
const deleteEntry = async (p, id) => {
  await clickIn(p, `.toggle-actions-btn[data-id="${id}"]`);
  await clickIn(p, `.del-btn[data-id="${id}"]`);
  await clickIn(p, `.del-btn[data-id="${id}"]`);
};
const listed = () => page.evaluate(() => [...document.querySelectorAll('#panel-list .ledger-row')].map((r) => r.dataset.id).sort());

test('a delete that could not be saved puts the entry back, and later saves keep it', async () => {
  offline('entries');
  await deleteEntry(page, 'e1');
  await toastSays('Could not save');
  await until(async () => (await listed()).length === 2, 'the entry to come back');
  server.fail = null;
  await deleteEntry(page, 'e2');
  await until(() => value('entries').length === 1, 'the second delete');
  assert.equal(value('entries')[0].id, 'e1');
});

test('an entry deleted while it is open in the form can still be saved, as a new one', async () => {
  await clickIn(page, '.toggle-actions-btn[data-id="e1"]');
  await clickIn(page, '.edit-btn[data-id="e1"]');
  const second = await openDevice(server);
  await deleteEntry(await login(second, ALICE), 'e1');
  await until(() => value('entries').length === 1, 'the delete on the other page');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await submitForm(page, { 'f-amount': '33' }, 'btn-add');
  await toastSays('Changed on another device');
  assert.equal(await page.inputValue('#f-amount'), '33');
  await clickIn(page, '#btn-add');
  await until(() => value('entries').some((e) => e.amount === 33), 'the entry to be stored');
  await second.close();
});

test('Quick add leaves the full form alone and stays open when the save fails', async () => {
  await submitForm(page, { 'f-amount': '99', 'f-note': 'Half typed' }, 'btn-fab-quickadd');
  offline('entries');
  await submitForm(page, { 'qa-amount': '7' }, 'qa-save');
  await toastSays('Could not save');
  await until(async () => !/Saving/.test(await textOf(page, '#qa-save')), 'the save to end');
  assert.equal(await visible(page, 'modal-quickadd'), true);
  assert.equal(await page.inputValue('#qa-amount'), '7');
  server.fail = null;
  await clickIn(page, '#qa-save');
  await page.waitForSelector('#modal-quickadd', { state: 'hidden' });
  assert.deepEqual(value('entries').map((e) => e.amount).sort((a, b) => a - b), [7, 10, 10]);
  assert.equal(await page.inputValue('#f-amount'), '99');
  assert.equal(await page.inputValue('#f-note'), 'Half typed');
});

test('a category rename that fails half way can be finished by saving it again', async () => {
  const rename = () => page.evaluate(() => {
    const row = () => document.querySelector('#panel-categories .cat-item[data-name="Food"]');
    row().querySelector('.cat-toggle')?.click();
    row().querySelector('.cat-edit')?.click();
    row().querySelector('input').value = 'Groceries';
    row().querySelector('.cat-save').click();
  });
  await clickIn(page, '.tab-btn[data-tab="categories"]');
  offline('bills');
  await rename();
  await toastSays('The new name could not be saved everywhere');
  assert.ok(value('categories').expense.includes('Food'));
  server.fail = null;
  await rename();
  await until(() => value('categories').expense.includes('Groceries'), 'the new name');
  assert.deepEqual(value('entries').map((e) => e.category), ['Groceries', 'Groceries']);
  assert.equal(value('bills')[0].category, 'Groceries');
  assert.equal(value('budgets').categories[0].category, 'Groceries');
});

test('a new default rate reaches the entry form, and a failed one is taken back', async () => {
  offline('exchangeRateSetting');
  await submitForm(page, { 'default-rate-input': '91000' }, 'default-rate-save');
  await toastSays('Could not save');
  assert.match(await textOf(page, '#default-rate-current'), /89,500/);
  server.fail = null;
  await clickIn(page, '#default-rate-save');
  await toastSays('Default exchange rate updated');
  assert.equal(await page.inputValue('#f-rate'), '91,000');
  await submitForm(page, { 'f-amount': '4' }, 'btn-add');
  await until(() => value('entries').length === 3, 'the entry');
  assert.equal(value('entries').find((e) => e.amount === 4).rate, 91000);
  assert.equal(value('exchangeRateSetting').rate, 91000);
});

test('a missing amount is not reported as a failed save, and a wrong due day is refused', async () => {
  await clickIn(page, '#btn-add');
  assert.equal(await textOf(page, '#save-indicator'), 'All changes saved');
  await submitForm(page, { 'bill-name': 'Water', 'bill-amount': '9', 'bill-due-day': '45' }, 'btn-bill-add');
  await toastSays('The due day must be a day from 1 to 31');
  await submitForm(page, { 'bill-due-day': '31' }, 'btn-bill-add');
  await until(() => value('bills').length === 2, 'the bill');
  assert.equal(value('bills').find((b) => b.name === 'Water').dueDay, 31);
});

test('Enter in the password field signs in', async () => {
  const other = await openDevice(server);
  const second = await other.newTab();
  await second.fill('#auth-email', ALICE);
  await second.fill('#auth-password', 'correct horse');
  await second.press('#auth-password', 'Enter');
  await second.waitForSelector('#main-app', { state: 'visible' });
  await other.close();
});
