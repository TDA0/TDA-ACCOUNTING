'use strict';
// The parts of the site used one after another: what is chosen in one form, or changed on one page, holds on the others.
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, submitForm, clickIn, textOf, until } = require('./support/app');

let device;
afterEach(async () => { if (device) await device.close(); device = null; });
after(shutdown);

const CASH = { id: 'a1', name: 'Cash', type: 'cash', currency: 'USD', startingBalance: 200 };
const LIRA = { id: 'a3', name: 'Lira', type: 'cash', currency: 'LBP', startingBalance: 9000000 };
const entry = (id, over = {}) => ({ id, date: '2026-12-20', type: 'expense', currency: 'USD', amount: 10, category: 'Food', note: id, accountId: 'a1', rate: 90000, receipt: null, ...over });
const rule = (over = {}) => ({
  id: 'r1', name: 'Gym', type: 'expense', amount: 500, currency: 'USD', category: 'Health', accountId: 'a1',
  frequency: 'monthly', startDate: '2026-12-10', nextDate: '2026-12-10', endDate: null, active: true, ...over,
});
// It is 26 December 2026 in every test.
async function open({ lists = [CASH, LIRA], ...data } = {}) {
  const all = { entries: [], recurring: [], bills: [], birthdays: [], budgets: { overallUSD: 0, overallLBP: 0, categories: [] }, accounts: { list: lists, legacyMigrated: true, startingCashAdded: true }, ...data };
  const opened = await openSample({ storage: Object.fromEntries(Object.entries(all).map(([key, value]) => ['accounting:' + key, JSON.stringify(value)])) });
  device = opened.device;
  return opened.page;
}
const saved = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('accounting:' + k)), key);
const goTo = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
const says = (page, words) => until(async () => (await textOf(page, '#toast')).includes(words), words);
// It is on a tab of the notifications window.
const badgeShown = (page) => page.evaluate(() => document.getElementById('rem-tab-badge').style.display !== 'none');
const press = (page, selector) => clickIn(page, selector);
async function edit(page, id) {
  await goTo(page, 'list');
  await press(page, `.toggle-actions-btn[data-id="${id}"]`);
  await press(page, `.edit-btn[data-id="${id}"]`);
}
async function deleteCategory(page, name) {
  await goTo(page, 'categories');
  const row = `#cat-list-expense [data-name="${name}"]`;
  await press(page, `${row} .cat-toggle`);
  await press(page, `${row} .cat-del`);
  await press(page, `${row} .cat-del`);
  // Entries may still have its name, so it can stay on the page apart from the list.
  await until(async () => !(await saved(page, 'categories')).expense.includes(name), 'the category to go');
}

test('the category chosen in New Entry is still chosen after visiting another page', async () => {
  const page = await open();
  await goTo(page, 'add');
  await page.selectOption('#f-category', 'Rent');
  await goTo(page, 'accounts');
  await goTo(page, 'add');
  assert.equal(await page.inputValue('#f-category'), 'Rent');
  // Pressing the type that is already chosen changes nothing either.
  await press(page, '.type-toggle [data-type="expense"]');
  assert.equal(await page.inputValue('#f-category'), 'Rent');
  // Adding a category, or giving this one another name, keeps it chosen.
  await goTo(page, 'categories');
  await submitForm(page, { 'cat-new-expense': 'Books' }, 'cat-add-expense');
  await until(async () => (await saved(page, 'categories')).expense.includes('Books'), 'the category');
  await press(page, '#cat-list-expense [data-name="Rent"] .cat-toggle');
  await press(page, '#cat-list-expense [data-name="Rent"] .cat-edit');
  await page.fill('.cat-edit-input', 'Home');
  await press(page, '.cat-save');
  await until(async () => (await saved(page, 'categories')).expense.includes('Home'), 'the new name');
  await goTo(page, 'add');
  assert.equal(await page.inputValue('#f-category'), 'Home');
});

test('editing something whose category was deleted keeps its category', async () => {
  const bill = { id: 'b1', name: 'Doctor', amount: 5, currency: 'USD', category: 'Health', frequency: 'monthly', dueDay: 28, createdAt: '2026-01-01', paidPeriods: {} };
  const page = await open({ entries: [entry('e1', { category: 'Health' })], recurring: [rule({ nextDate: '2027-01-10' })], bills: [bill] });
  await deleteCategory(page, 'Health');

  await edit(page, 'e1');
  assert.equal(await page.inputValue('#f-category'), 'Health');
  await goTo(page, 'accounts');
  await goTo(page, 'add');
  await submitForm(page, { 'f-amount': '12' }, 'btn-add');
  await says(page, 'Entry updated');
  assert.deepEqual((await saved(page, 'entries')).map((e) => [e.amount, e.category]), [[12, 'Health']]);

  await goTo(page, 'recurring');
  await press(page, '#rec-list .rec-open');
  await press(page, '#rec-list .rec-edit');
  await submitForm(page, { 'rec-amount': '6' }, 'btn-rec-add');
  await says(page, 'Recurring transaction updated');
  assert.equal((await saved(page, 'recurring'))[0].category, 'Health');

  await goTo(page, 'bills');
  await press(page, '#bill-list .bill-edit-btn');
  await goTo(page, 'accounts');
  await goTo(page, 'bills');
  await submitForm(page, { 'bill-amount': '7' }, 'btn-bill-add');
  await says(page, 'Bill updated');
  assert.equal((await saved(page, 'bills'))[0].category, 'Health');
  // New ones can't use it any more.
  for (const id of ['f-category', 'rec-category', 'bill-category']) {
    assert.equal(await page.locator(`#${id} option[value="Health"]`).count(), 0, id);
  }
});

test('a transfer offers an account added while its form was open', async () => {
  const page = await open();
  await goTo(page, 'add');
  await press(page, '.type-toggle [data-type="transfer"]');
  await page.fill('#f-amount', '20');
  await goTo(page, 'accounts');
  await submitForm(page, { 'acct-new-name': 'Savings', 'acct-new-currency': 'USD', 'acct-new-balance': '1' }, 'acct-add-btn');
  await until(async () => (await saved(page, 'accounts')).list.length === 3, 'the account');
  await goTo(page, 'add');
  assert.match(await textOf(page, '#f-to-account'), /Savings/);
  assert.equal(await page.inputValue('#f-to-account'), 'a3'); // what was chosen stays
  assert.equal(await page.inputValue('#f-amount'), '20');
});

test('an entry that is no longer a transfer has nothing to do with the second account', async () => {
  const page = await open({ entries: [entry('t1', { type: 'transfer', category: 'Transfer', toAccountId: 'a3', toCurrency: 'LBP', toAmount: 900000 })] });
  await edit(page, 't1');
  await press(page, '.type-toggle [data-type="expense"]');
  await submitForm(page, { 'f-amount': '10' }, 'btn-add');
  await says(page, 'Entry updated');
  const [e] = await saved(page, 'entries');
  assert.equal(e.type, 'expense');
  assert.equal('toAccountId' in e || 'toAmount' in e || 'toCurrency' in e, false);
});

test('of the entries of one day, the last one added comes first', async () => {
  const page = await open({ entries: [entry('m1first'), entry('m2second'), entry('m3old', { date: '2026-12-01' })] });
  const order = () => page.$$eval('#ledger-list .ledger-row .n', (rows) => rows.map((r) => r.textContent.trim()));
  await goTo(page, 'list');
  assert.deepEqual(await order(), ['m2second', 'm1first', 'm3old']);
  await page.evaluate(() => { const s = document.getElementById('list-sort'); s.value = 'oldest'; s.dispatchEvent(new Event('change')); });
  assert.deepEqual(await order(), ['m3old', 'm1first', 'm2second']);
});

test('a bill added after its due day is not overdue, and is paid today', async () => {
  const page = await open();
  await goTo(page, 'bills');
  await submitForm(page, { 'bill-name': 'Net', 'bill-amount': '20', 'bill-due-day': '5' }, 'btn-bill-add');
  await until(async () => (await saved(page, 'bills')).length === 1, 'the bill');
  await goTo(page, 'overview');
  assert.doesNotMatch(await textOf(page, '#ov-reminders-list'), /overdue/);
  await goTo(page, 'bills');
  await press(page, '#bill-list .bill-toggle-btn');
  await press(page, '#btn-pay-bill');
  await until(async () => (await saved(page, 'entries')).length === 1, 'the payment');
  assert.equal((await saved(page, 'entries'))[0].date, '2026-12-26');
});

test('a waiting payment and its reminder follow what happens to the money', async () => {
  const page = await open({ entries: [entry('big', { amount: 150 })], recurring: [rule({ amount: 100 })] });
  const waiting = () => textOf(page, '#rec-list');
  await goTo(page, 'recurring');
  assert.match(await waiting(), /Waiting until there is enough money/);
  assert.equal(await textOf(page, '#rem-tab-badge'), '1');
  // Deleting the expense gives the money back.
  await goTo(page, 'list');
  await press(page, '.toggle-actions-btn[data-id="big"]');
  await press(page, '.del-btn[data-id="big"]');
  await press(page, '.del-btn[data-id="big"]');
  await until(async () => (await saved(page, 'entries')).some((e) => e.recurringId === 'r1'), 'the waiting payment');
  await goTo(page, 'recurring');
  assert.doesNotMatch(await waiting(), /Waiting until/);
  assert.equal(await badgeShown(page), false);
});

test('a budget passed by an entry shows on the reminder badge at once', async () => {
  const page = await open({ budgets: { overallUSD: 50, overallLBP: 0, categories: [] } });
  assert.equal(await badgeShown(page), false);
  await submitForm(page, { 'f-amount': '60' }, 'btn-add');
  await until(() => badgeShown(page), 'the badge');
});

test('a recurring payment past its end date is finished, not due', async () => {
  const page = await open({ recurring: [rule({ amount: 10, startDate: '2026-11-28', nextDate: '2026-12-28', endDate: '2026-12-20' })] });
  await goTo(page, 'overview');
  assert.doesNotMatch(await textOf(page, '#ov-reminders-list'), /Gym/);
  await goTo(page, 'recurring');
  assert.match(await textOf(page, '#rec-list'), /Finished/);
  assert.doesNotMatch(await textOf(page, '#rec-list'), /Next/);
  await press(page, '#rec-list .rec-open');
  await press(page, '#rec-list .rec-toggle-active');
  await until(async () => (await saved(page, 'recurring'))[0].active === false, 'the pause');
  await press(page, '#rec-list .rec-open');
  await press(page, '#rec-list .rec-toggle-active');
  await says(page, 'This one has ended');
  assert.equal((await saved(page, 'recurring'))[0].active, false);
});

test('the balance at the foot of the page follows an entry added, changed or deleted', async () => {
  const page = await open();
  const footer = () => textOf(page, '#footer-stat-net-usd');
  const reads = (amount) => until(async () => (await footer()) === amount, `${amount} at the foot of the page`);
  assert.equal(await footer(), '$200.00');
  await goTo(page, 'add');
  await submitForm(page, { 'f-amount': '30', 'f-note': 'one' }, 'btn-add');
  await reads('$170.00');
  const { id } = (await saved(page, 'entries'))[0];
  await edit(page, id);
  await submitForm(page, { 'f-amount': '50' }, 'btn-add');
  await reads('$150.00');
  await goTo(page, 'list');
  await press(page, `.toggle-actions-btn[data-id="${id}"]`);
  await press(page, `.del-btn[data-id="${id}"]`);
  await press(page, `.del-btn[data-id="${id}"]`);
  await reads('$200.00');
});

test('linking old income to an account pays what was waiting for that money', async () => {
  const page = await open({ entries: [entry('pay', { type: 'income', amount: 400, accountId: null })], recurring: [rule()] });
  await goTo(page, 'accounts');
  assert.equal(await badgeShown(page), true);
  await press(page, '#link-apply');
  await press(page, '#confirm-ok');
  await until(async () => (await saved(page, 'entries')).some((e) => e.recurringId === 'r1'), 'the waiting payment');
  await until(async () => (await textOf(page, '#acct-tiles-USD .acct-balance')) === '$100.00', 'the account to show what is left');
  assert.equal(await badgeShown(page), false);
});

test('a new account shows its balance after the payment that was waiting for it', async () => {
  const page = await open({ lists: [LIRA], recurring: [rule({ accountId: 'gone', amount: 80 })] });
  await goTo(page, 'accounts');
  await submitForm(page, { 'acct-new-name': 'Bank', 'acct-new-currency': 'USD', 'acct-new-balance': '100' }, 'acct-add-btn');
  await until(async () => (await saved(page, 'entries')).length === 1, 'the waiting payment');
  await until(async () => (await textOf(page, '#acct-tiles-USD .acct-balance')) === '$20.00', 'the account to show what is left');
});

test('the days to come start at the first payment again when an earlier one is added, unless a day was picked', async () => {
  const page = await open({ recurring: [rule({ startDate: '2027-01-05', nextDate: '2027-01-05', amount: 5 })] });
  const day = () => page.inputValue('#rec-days-slider');
  const add = (name, start) => submitForm(page, { 'rec-name': name, 'rec-amount': '1', 'rec-account': 'a1', 'rec-start': start }, 'btn-rec-add');
  await goTo(page, 'recurring');
  assert.equal(await day(), '10');
  await add('Sooner', '2027-01-01');
  await until(async () => (await day()) === '6', 'the earlier payment');
  await page.evaluate(() => { const s = document.getElementById('rec-days-slider'); s.value = '10'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await add('Soonest', '2026-12-28');
  await until(async () => (await textOf(page, '#rec-list')).includes('Soonest'), 'the third one');
  assert.equal(await day(), '10');
});

test('a payment due in two days has the right Arabic word for two', async () => {
  const soon = rule({ startDate: '2026-12-28', nextDate: '2026-12-28', amount: 5 });
  const opened = await openSample({ lang: 'ar', storage: { 'accounting:recurring': JSON.stringify([soon]), 'accounting:bills': '[]' } });
  device = opened.device;
  assert.match(await textOf(opened.page, '#ov-reminders-list'), /\$5\.00[^\n]*خلال يومين\./);
});
