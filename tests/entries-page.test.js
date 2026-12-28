'use strict';
// Entries: choosing what to see, the months and days of the list, and the entry that opens.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const TALL = { width: 360, height: 1800 }; // the totals of what was found stand above the list
const entry = (id, date, amount, more) => ({ id, date, amount, type: 'expense', currency: 'USD', category: 'Food', note: '', accountId: 'a1', rate: 90000, ...more });
const ENTRIES = [
  entry('a', '2026-12-26', 20, { note: 'Lunch with Food lovers' }),
  entry('b', '2026-12-26', 900000, { currency: 'LBP', category: 'Rent' }),
  entry('c', '2026-12-25', 100, { type: 'salary', category: 'Salary' }),
  entry('d', '2026-12-10', 70, { type: 'transfer', category: 'Transfer', accountId: 'a2', toAccountId: 'a1', toCurrency: 'USD', toAmount: 70 }),
  entry('e', '2026-11-03', 5, { category: '<img src=x onerror=window.hit=1>' }),
  entry('f', '2025-06-01', 8, { category: 'Rent', accountId: null }),
];
async function openEntries({ entries = ENTRIES, ...options } = {}) {
  const { device, page } = await openSample({ ...options, storage: entries ? { 'accounting:entries': JSON.stringify(entries) } : {} });
  await clickIn(page, '.tab-btn[data-tab="list"]');
  return { device, page };
}
const ids = (page) => page.$$eval('#ledger-list .ledger-row', (rows) => rows.map((r) => r.dataset.id).join(''));
const words = (page, selector) => page.$$eval(selector, (all) => all.map((el) => el.textContent.replace(/\s+/g, ' ').trim()));
const marked = (page) => page.evaluate(() => [...(CSS.highlights.get('found') || [])].map(String));
const done = async (device, page) => {
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
};

test('entries stand under their month and day, with what came in and went out', async () => {
  const { device, page } = await openEntries();
  assert.deepEqual(await words(page, '.ledger-month'), ['December 2026 4 entries', 'November 2026 1 entry', 'June 2025 1 entry']);
  assert.deepEqual(await words(page, '.ledger-day__name'), ['Today', 'Yesterday', 'Thu, Dec 10', 'Tue, Nov 3', 'Sun, Jun 1']);
  assert.deepEqual(await words(page, '.month-sums div'), ['Income +$100.00', 'Expenses -$20.00 -900,000.00 LBP', 'Expenses -$5.00', 'Expenses -$8.00']);
  assert.deepEqual(await words(page, '#ledger-list .lr-amt'), ['-900,000.00 LBP', '-$20.00', '+$100.00', '$70.00', '-$5.00', '-$8.00']);
  await page.selectOption('#list-sort', 'amount-low');
  assert.equal(await ids(page), 'efbadc');
  assert.match((await words(page, '.entry__sub'))[1], /Jun 1, 2025/, 'without headings every entry says its day');
  await done(device, page);
});

test('the figures of a month count all of it, also what is not on the page yet', async () => {
  const entries = Array.from({ length: 70 }, (_, i) => entry('m' + i, '2026-12-05', 1));
  const { device, page } = await openEntries({ entries });
  assert.equal(await page.locator('#ledger-list .ledger-row').count(), 50);
  assert.deepEqual(await words(page, '.month-sums div'), ['Expenses -$70.00']);
  await done(device, page);
});

test('types, periods and filters narrow the list, and each one can be taken away', async () => {
  const { device, page } = await openEntries();
  await clickIn(page, '#list-filters-toggle');
  await clickIn(page, '#list-types [data-type="expense"]');
  assert.equal(await ids(page), 'baef');
  assert.equal(await page.getAttribute('#list-types [data-type="expense"]', 'aria-pressed'), 'true');
  await clickIn(page, '#list-periods [data-period="month"]');
  assert.equal(await ids(page), 'ba');
  assert.deepEqual([await page.inputValue('#list-date-start'), await page.inputValue('#list-date-end')], ['2026-12-01', '2026-12-31']);
  await page.selectOption('#list-category-filter', 'Rent');
  assert.equal(await ids(page), 'b');
  assert.equal(await textOf(page, '#list-filters-badge'), '3');
  assert.deepEqual(await words(page, '.filter-chip'), ['From Dec 1, 2026', 'To Dec 31, 2026', 'Rent']);
  await clickIn(page, '.filter-chip[data-clears="list-date-start"]');
  assert.equal(await ids(page), 'bf');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.clears), 'list-date-end', 'the focus stays among the filters');
  for (const [period, expected] of [['lastyear', 'f'], ['before', ''], ['year', 'b']]) {
    await clickIn(page, `#list-periods [data-period="${period}"]`);
    assert.equal(await ids(page), expected, period);
  }
  await clickIn(page, '#list-periods [data-period="year"]');
  assert.equal(await page.inputValue('#list-date-start'), '', 'pressed again, the period is taken away');
  await page.fill('#list-amount-min', '9');
  assert.equal(await ids(page), 'b');
  assert.deepEqual(await words(page, '.filter-chip'), ['Rent', 'Min $9.00']);
  await clickIn(page, '#list-clear-filter');
  assert.equal(await ids(page), 'bacdef');
  assert.equal(await page.locator('#list-chosen').isVisible(), false);
  await page.selectOption('#list-category-filter', ENTRIES[4].category);
  assert.deepEqual(await words(page, '.filter-chip'), [ENTRIES[4].category]);
  assert.equal(await page.evaluate(() => window.hit), undefined);
  await done(device, page);
});

test('a search marks what it found, and is cleared by its button, by Escape and from an empty list', async () => {
  const { device, page } = await openEntries();
  await page.fill('#list-search', 'food');
  assert.deepEqual(await marked(page), ['Food', 'Food']);
  await page.click('#list-search-clear');
  assert.equal(await ids(page), 'bacdef');
  assert.deepEqual(await marked(page), []);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'list-search');
  await page.fill('#list-search', 'zzz');
  assert.match(await textOf(page, '#ledger-list'), /No entries match your filters/);
  await page.click('.list-start-over');
  assert.equal(await ids(page), 'bacdef');
  await page.fill('#list-search', '20.00');
  assert.equal(await ids(page), 'a');
  await page.press('#list-search', 'Escape');
  assert.equal(await ids(page), 'bacdef');
  await done(device, page);
});

test('in Arabic a category is found by its Arabic name too', async () => {
  const { device, page } = await openEntries({ lang: 'ar' });
  for (const name of ['طعام', 'food']) {
    await page.fill('#list-search', name);
    assert.equal(await ids(page), 'a', name);
  }
  await page.fill('#list-search', 'طعام');
  await until(async () => (await marked(page)).join() === 'طعام', 'the mark on the translated name');
  await done(device, page);
});

test('an empty ledger leads to a new entry', async () => {
  const { device, page } = await openEntries({ entries: [] });
  assert.match(await textOf(page, '#ledger-list'), /No entries yet/);
  await clickIn(page, '#ledger-list [data-goto="add"]');
  assert.equal(await page.locator('#panel-add').isVisible(), true);
  await done(device, page);
});

test('pressing an entry opens its details, one at a time, and pressing it again closes them', async () => {
  const { device, page } = await openEntries({ viewport: PHONE, motion: true });
  const open = () => page.$$eval('.entry__more:not([inert])', (all) => all.map((el) => el.closest('.ledger-row').dataset.id).join(''));
  await page.click('.ledger-row[data-id="b"] .t');
  assert.equal(await open(), 'b');
  assert.deepEqual(await words(page, '.entry__facts div'), ['Date Sat, Dec 26, 2026', 'Account Cash', 'Exchange rate 90,000 LBP/$']);
  await clickIn(page, '.toggle-actions-btn[data-id="d"]');
  assert.equal(await open(), 'd');
  assert.equal(await page.getAttribute('.toggle-actions-btn[data-id="d"]', 'aria-expanded'), 'true');
  assert.equal(await page.getAttribute('.toggle-actions-btn[data-id="b"]', 'aria-expanded'), 'false');
  await until(async () => (await page.locator('.entry__more').count()) === 1, 'the first one to fold away');
  assert.match((await words(page, '.entry__facts div')).slice(1).join(), /From Bank,To Cash/);
  await clickIn(page, '.toggle-actions-btn[data-id="d"]');
  await clickIn(page, '.toggle-actions-btn[data-id="d"]'); // changed their mind while it was closing
  await until(async () => (await page.locator('.entry__more').count()) === 1, 'one part only');
  assert.equal(await open(), 'd');
  await clickIn(page, '.toggle-actions-btn[data-id="d"]');
  await until(async () => (await page.locator('.entry__more').count()) === 0, 'it to close');
  await done(device, page);
});

test('the only entry of a day takes the day with it when it is deleted', async () => {
  const { device, page } = await openEntries({ viewport: PHONE, motion: true });
  await clickIn(page, '.toggle-actions-btn[data-id="e"]');
  await clickIn(page, '.del-btn[data-id="e"]');
  assert.equal(await textOf(page, '.del-btn[data-id="e"]'), 'Confirm?');
  await clickIn(page, '.del-btn[data-id="e"]');
  await until(async () => (await ids(page)) === 'bacdf', 'the entry to go');
  assert.deepEqual(await words(page, '.ledger-month'), ['December 2026 4 entries', 'June 2025 1 entry']);
  await done(device, page);
});

test('rows glide to their new places and end where they stand without movement', async () => {
  const [moving, calm] = [await openEntries({ entries: null, viewport: TALL, motion: true }), await openEntries({ entries: null, viewport: TALL })];
  const running = (page) => page.evaluate(() => [...document.querySelectorAll('#ledger-list .ledger-row')].filter((r) => r.getAnimations().length).length);
  const rest = (page) => until(() => page.evaluate(() => !document.getAnimations().length), 'the page to rest');
  const look = (page) => page.$$eval('#ledger-list :is(.card, .ledger-row)', (all) => all.map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join() + getComputedStyle(el).opacity; }));
  await rest(moving.page);
  for (const type of ['income', 'expense', '']) {
    for (const { page } of [moving, calm]) await clickIn(page, `#list-types [data-type="${type}"]`);
    assert.ok(await running(moving.page) > 0, 'rows move');
    assert.equal(await calm.page.evaluate(() => document.getAnimations().length), 0);
    await rest(moving.page);
    assert.deepEqual(await look(moving.page), await look(calm.page), type);
  }
  await done(moving.device, moving.page);
  await done(calm.device, calm.page);
});

for (const [width, lang, text] of [[320, 'fr', 1], [360, 'en', 1], [360, 'ar', 1], [393, 'ar', 1.25], [768, 'fr', 1], [820, 'ar', 1], [1000, 'fr', 1], [1280, 'en', 1]]) {
  test(`filters, chips and an open entry fit at ${width}px (${lang}) and are translated`, async () => {
    const { device, page } = await openSample({ lang, viewport: { width, height: 800 }, large: true });
    if (text !== 1) await page.addStyleTag({ content: `html { font-size: ${text * 100}% }` });
    await clickIn(page, '.tab-btn[data-tab="list"]');
    await clickIn(page, '#list-filters-toggle');
    await clickIn(page, '#list-periods [data-period="year"]');
    await page.fill('#list-amount-min', '5');
    await clickIn(page, '.ledger-row[data-id="big2"] .toggle-actions-btn');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    await page.selectOption('#list-sort', 'amount-high');
    await clickIn(page, '.ledger-row[data-id="big4"] .toggle-actions-btn');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    if (lang !== 'en') assert.equal((await page.locator('#panel-list').innerText()).match(/\b(From|To|All|Last|Today|Expenses|Income|Transfer|Account|Exchange|Edit|Delete|Showing|entr(y|ies))\b/)?.[0], undefined);
    await done(device, page);
  });
}
