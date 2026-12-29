'use strict';
// The New entry page: buttons in the place of closed lists, the summary that follows what is
// typed, turning a transfer around, receipts, what stays filled in, and its movement.
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, clickIn, submitForm, textOf, until } = require('./support/app');
const layoutProblems = require('./support/layout-check');

let device;
afterEach(async () => { if (device) await device.close(); device = null; });
after(shutdown);

const account = (id, name, currency, startingBalance) => ({ id, name, type: 'cash', currency, startingBalance });
const LISTS = [account('usd', 'Cash', 'USD', 500), account('lbp', 'Cash', 'LBP', 9000000), account('whish', 'Whish', 'USD', 80), account('whish-l', 'Whish', 'LBP', 0)];
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function open({ entries = [], ...options } = {}) {
  const all = { entries, recurring: [], bills: [], birthdays: [], budgets: { overallUSD: 0, overallLBP: 0, categories: [] }, accounts: { list: LISTS, legacyMigrated: true, startingCashAdded: true } };
  const opened = await openSample({ ...options, storage: Object.fromEntries(Object.entries(all).map(([key, value]) => ['accounting:' + key, JSON.stringify(value)])) });
  device = opened.device;
  await clickIn(opened.page, '.tab-btn[data-tab="add"]');
  return opened.page;
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:entries')));
const count = (page, n) => until(async () => (await saved(page)).length === n, `${n} entries`);
const press = (page, list, value) => page.click(`#${list}-choices [data-value="${value}"]`);
const offered = (page, list) => page.$$eval(`#${list}-choices button`, (all) => all.filter((b) => !b.hidden).map((b) => b.dataset.value));
const chosen = (page, list) => page.$$eval(`#${list}-choices button.on`, (all) => all.filter((b) => !b.hidden).map((b) => b.dataset.value));
const row = (page, id) => page.evaluate((i) => { const el = document.getElementById('ticket-' + i); return el.parentElement.hidden ? null : el.textContent; }, id);

test('the buttons choose what is saved, and only accounts in the chosen currency are offered', async () => {
  const page = await open();
  assert.deepEqual([await offered(page, 'f-account'), await chosen(page, 'f-account')], [['usd', 'whish'], ['usd']]);
  await press(page, 'f-account', 'whish');
  await press(page, 'f-currency', 'LBP');
  assert.deepEqual([await offered(page, 'f-account'), await chosen(page, 'f-account')], [['lbp', 'whish-l'], ['lbp']]);
  await press(page, 'f-category', 'Rent');
  await page.fill('#f-amount', '250000');
  await page.click('#f-day-chips [data-back="1"]');
  await page.click('#btn-add');
  await count(page, 1);
  const [e] = await saved(page);
  assert.deepEqual([e.type, e.currency, e.amount, e.accountId, e.category, e.date], ['expense', 'LBP', 250000, 'lbp', 'Rent', '2026-12-25']);
  // Everything starts over.
  await until(async () => (await chosen(page, 'f-account'))[0] === 'usd', 'the empty form');
  assert.deepEqual([await chosen(page, 'f-currency'), await chosen(page, 'f-category'), await textOf(page, '#ticket-amount')], [['USD'], ['Food'], '$0.00']);
});

test('the summary follows the form and says what stays in the account', async () => {
  const page = await open();
  assert.equal(await textOf(page, '#ticket-after'), 'Enter an amount');
  await page.fill('#f-amount', '120.5');
  await page.fill('#f-note', '<b>Lunch</b>');
  assert.equal(await textOf(page, '#ticket-amount'), '-$120.50');
  assert.equal(await textOf(page, '#ticket-after'), 'After this entry: $379.50');
  assert.deepEqual([await row(page, 'date'), await row(page, 'account'), await row(page, 'category'), await row(page, 'note'), await row(page, 'to-account')], ['Today', 'Cash', 'Food', '<b>Lunch</b>', null]);
  await page.click('.type-toggle [data-type="salary"]');
  assert.deepEqual([await textOf(page, '#ticket-amount'), await textOf(page, '#f-account-after'), await row(page, 'category')], ['+$120.50', 'After this entry: $620.50', null]);
  await page.click('.type-toggle [data-type="expense"]');
  await page.fill('#f-amount', '501');
  assert.match(await textOf(page, '#f-account-after'), /^Not enough money\. Cash has \$500\.00/);
  assert.equal(await textOf(page, '#ticket-after'), 'Not enough money in this account');
  await page.click('.type-toggle [data-type="transfer"]');
  await page.fill('#f-amount', '100');
  await page.fill('#f-to-amount', '8950000');
  await page.fill('#f-fee', '2');
  assert.equal(await textOf(page, '#f-account-after'), 'After this entry: $398.00');
  assert.equal(await textOf(page, '#f-to-account-after'), 'After this entry: 17,950,000.00 LBP');
  assert.deepEqual([await row(page, 'fee'), await row(page, 'received')], ['$2.00', '8,950,000.00 LBP']);
});

test('changing an entry counts from the balance without it', async () => {
  const page = await open({ entries: [{ id: 'e1', date: '2026-12-24', type: 'expense', currency: 'USD', amount: 100, category: 'Food', note: '', accountId: 'usd', rate: 90000, receipt: null }] });
  await clickIn(page, '.tab-btn[data-tab="list"]');
  await clickIn(page, '.toggle-actions-btn[data-id="e1"]');
  await clickIn(page, '.edit-btn[data-id="e1"]');
  assert.equal(await textOf(page, '#ticket-after'), 'After this entry: $400.00');
  await page.fill('#f-amount', '60');
  assert.equal(await textOf(page, '#ticket-after'), 'After this entry: $440.00');
  await submitForm(page, {}, 'btn-add');
  await until(async () => (await saved(page))[0].amount === 60, 'the change');
});

test('a transfer can be turned around', async () => {
  const page = await open();
  await page.click('.type-toggle [data-type="transfer"]');
  await page.fill('#f-amount', '20');
  await page.fill('#f-to-amount', '1790000');
  await page.click('#btn-swap-sides');
  assert.deepEqual([await page.inputValue('#f-amount'), await page.inputValue('#f-to-amount')], ['1,790,000', '20']);
  assert.deepEqual([await chosen(page, 'f-currency'), await chosen(page, 'f-account'), await chosen(page, 'f-to-currency'), await chosen(page, 'f-to-account')], [['LBP'], ['lbp'], ['USD'], ['usd']]);
  await page.click('#btn-add');
  await count(page, 1);
  const [e] = await saved(page);
  assert.deepEqual([e.currency, e.amount, e.accountId, e.toCurrency, e.toAmount, e.toAccountId], ['LBP', 1790000, 'lbp', 'USD', 20, 'usd']);
  // Between two accounts in one currency there is one amount.
  await page.click('.type-toggle [data-type="transfer"]');
  await press(page, 'f-to-currency', 'USD');
  await press(page, 'f-to-account', 'whish');
  assert.equal(await page.isVisible('#f-to-amount'), false);
  await page.fill('#f-amount', '15');
  await page.click('#btn-swap-sides');
  assert.equal(await page.inputValue('#f-amount'), '15');
  await page.click('#btn-add');
  await count(page, 2);
  const last = (await saved(page)).at(-1);
  assert.deepEqual([last.accountId, last.toAccountId, last.toAmount], ['whish', 'usd', 15]);
});

test('what is ticked stays filled in for the next entry', async () => {
  const page = await open();
  for (const name of ['type', 'account', 'category', 'note']) await page.click(`.keep-chip:has(#keep-${name})`);
  await page.click('.type-toggle [data-type="income"]');
  await press(page, 'f-account', 'whish');
  await press(page, 'f-category', 'Gift');
  await submitForm(page, { 'f-amount': '10', 'f-note': 'From Sara' }, 'btn-add');
  await count(page, 1);
  await until(async () => (await page.inputValue('#f-amount')) === '', 'the next entry');
  assert.deepEqual([await chosen(page, 'f-account'), await chosen(page, 'f-category'), await page.inputValue('#f-note')], [['whish'], ['Gift'], 'From Sara']);
  assert.equal(await page.getAttribute('#panel-add', 'data-kind'), 'income');
  await page.click('#btn-clear-form');
  assert.deepEqual([await chosen(page, 'f-account'), await page.inputValue('#f-note')], [['usd'], '']);
});

test('a receipt shows its picture, can be dropped on the page, and is saved', async () => {
  const page = await open();
  await page.setInputFiles('#f-receipt-input', { name: 'lunch.png', mimeType: 'image/png', buffer: PHOTO });
  await page.waitForSelector('#f-receipt-picture img');
  assert.equal(await row(page, 'receipt'), 'lunch.png');
  await page.click('#btn-receipt-remove');
  assert.deepEqual([await page.isVisible('#f-receipt-picture img'), await row(page, 'receipt')], [false, null]);
  await page.evaluate((b64) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'dropped.png', { type: 'image/png' }));
    for (const kind of ['dragover', 'drop']) document.getElementById('f-receipt-drop').dispatchEvent(new DragEvent(kind, { dataTransfer: data, bubbles: true, cancelable: true }));
  }, PHOTO.toString('base64'));
  await page.waitForSelector('#f-receipt-picture img');
  await submitForm(page, { 'f-amount': '9' }, 'btn-add');
  await count(page, 1);
  assert.equal((await saved(page))[0].receipt.name, 'dropped.png');
});

test('the Add button stays in reach on a phone, also while changing an entry', async () => {
  const PHONE = { width: 360, height: 740 };
  const page = await open({ viewport: PHONE });
  const place = () => page.evaluate(() => {
    const [bar, below] = ['#entry-ticket', '.bottom-bar'].map((s) => document.querySelector(s).getBoundingClientRect());
    return bar.top > 0 && bar.bottom <= below.top;
  });
  for (const y of [0, 300, 600]) { await page.evaluate((top) => scrollTo(0, top), y); assert.equal(await place(), true, `scrolled ${y}px`); }
  await submitForm(page, { 'f-amount': '10' }, 'btn-add');
  await count(page, 1);
  await clickIn(page, '.tab-btn[data-tab="list"]');
  await clickIn(page, '#ledger-list .toggle-actions-btn');
  await clickIn(page, '#ledger-list .edit-btn');
  assert.equal(await page.isVisible('#btn-cancel-edit'), true);
  assert.equal(await place(), true);
  assert.deepEqual(await page.evaluate(layoutProblems), []);
});

test('with movement on, a saved entry is torn off and leaves nothing behind', async () => {
  const page = await open({ motion: true });
  await page.fill('#f-amount', '12');
  await page.click('#btn-add');
  await page.waitForSelector('.ticket--torn');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#btn-add').length), 1);
  await until(() => page.evaluate(() => !document.querySelector('.ticket--torn')), 'the slip to go');
  assert.equal((await saved(page)).length, 1);
  assert.equal(await textOf(page, '#ticket-amount'), '$0.00');
  // A missing amount is pointed at.
  await page.click('#btn-add');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'f-amount');
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
});

for (const [width, lang] of [[320, 'fr'], [360, 'ar'], [820, 'fr'], [1100, 'ar'], [1366, 'en']]) {
  test(`every type fits with large amounts (${lang}, ${width}px)`, async () => {
    const opened = await openSample({ lang, large: true, viewport: { width, height: 800 } });
    device = opened.device;
    const { page } = opened;
    await clickIn(page, '.tab-btn[data-tab="add"]');
    for (const type of ['expense', 'income', 'salary', 'transfer']) {
      await clickIn(page, `.type-toggle [data-type="${type}"]`);
      for (const currency of ['USD', 'LBP']) {
        await clickIn(page, `#f-currency-choices [data-value="${currency}"]`);
        await page.fill('#f-amount', '1234567890.50');
        if (type === 'transfer') { await page.fill('#f-to-amount', '1234567890.50'); await page.fill('#f-fee', '5'); }
        assert.deepEqual(await page.evaluate(layoutProblems), [], `${type}, ${currency}`);
        // The whole amount can be read in its field.
        assert.ok(await page.evaluate(() => { const el = document.getElementById('f-amount'); return el.scrollWidth <= el.clientWidth + 1; }), `${type}, ${currency}: the amount fits`);
      }
    }
  });
}

test('an entry saved while its receipt is still being read waits for it, and another form never gets it', async () => {
  const page = await open();
  // Reading takes until the test lets it go on.
  await page.evaluate(() => {
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (file) { window.goOn = () => read.call(this, file); };
  });
  const attach = (name, buffer = PHOTO) => page.setInputFiles('#f-receipt-input', { name, mimeType: 'image/png', buffer });
  await attach('late.png');
  await submitForm(page, { 'f-amount': '9' }, 'btn-add');
  await page.waitForTimeout(200);
  assert.equal((await saved(page)).length, 0);
  await page.evaluate(() => window.goOn());
  await count(page, 1);
  assert.equal((await saved(page))[0].receipt.name, 'late.png');
  await until(async () => (await page.inputValue('#f-amount')) === '', 'the empty form');

  await attach('dropped.png');
  await page.click('#btn-clear-form');
  await page.evaluate(() => window.goOn());
  await page.waitForTimeout(300);
  assert.equal(await row(page, 'receipt'), null);

  // A file that cannot be read stops the save, so the entry is not kept without it unnoticed.
  await attach('broken.png', Buffer.from('no picture'));
  await submitForm(page, { 'f-amount': '7' }, 'btn-add');
  await page.evaluate(() => window.goOn());
  await until(async () => /Could not read that file/.test(await textOf(page, '#toast')), 'the message');
  assert.deepEqual([(await saved(page)).length, await page.inputValue('#f-amount')], [1, '7']);
  await page.click('#btn-add');
  await count(page, 2);
});
