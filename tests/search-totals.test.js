'use strict';
// Searching on Entries: how many entries were found and what they add up to,
// for each month, each year and all together.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, clickIn } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
const entry = (id, date, type, amount, currency, more) => ({ id, date, type, amount, currency, category: 'Fuel', note: '', accountId: null, rate: 90000, ...more });
const ENTRIES = [
  entry('a', '2026-12-20', 'expense', 20, 'USD'),
  entry('b', '2026-12-02', 'expense', 900000, 'LBP'),
  entry('c', '2026-11-15', 'expense', 10.5, 'USD'),
  entry('d', '2026-11-10', 'income', 100, 'USD'),
  entry('e', '2025-12-10', 'expense', 1000000, 'LBP', { rate: 50000 }), // its own older rate
  entry('f', '2025-03-01', 'salary', 500, 'USD', { note: 'fuel allowance', category: 'Salary' }),
  entry('g', '2026-12-05', 'transfer', 70, 'USD', { note: 'fuel money', category: 'Transfer', toCurrency: 'USD', toAmount: 70 }),
  entry('h', '2026-12-06', 'expense', 999, 'USD', { category: 'Rent' }),
];
const withEntries = (entries, more) => openSample({ ...more, storage: { 'accounting:entries': JSON.stringify(entries) } });
const search = (page, text) => page.fill('#list-search', text);
const openList = (page) => clickIn(page, '.tab-btn[data-tab="list"]');
const read = (page) => page.evaluate(() => {
  const words = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  const lines = (el) => [...el.querySelectorAll('.totals-line')].map(words);
  return {
    all: lines(document.querySelector('.totals-all')),
    note: document.querySelector('.totals-note')?.textContent,
    years: [...document.querySelectorAll('.totals-year')].map((y) => ({
      year: words(y.querySelector('h3')), open: y.open, lines: lines(y.querySelector('summary')),
      months: [...y.querySelectorAll('li')].map((m) => [words(m.querySelector('h4')), ...lines(m)]),
    })),
  };
});


test('a search shows count and sum by month, by year and overall', async () => {
  const { device, page } = await withEntries(ENTRIES);
  await openList(page);
  assert.equal(await page.locator('#list-totals').isVisible(), false, 'nothing without a search');
  await search(page, 'fuel');
  assert.deepEqual(await read(page), {
    all: ['Expenses 4 entries $30.50 1,900,000.00 LBP ≈ $60.50 together', 'Income 2 entries $600.00'],
    note: '1 transfer, not counted as income or expense',
    years: [
      { year: '2026', open: true, lines: ['Expenses 3 entries $30.50 900,000.00 LBP ≈ $40.50', 'Income 1 entry $100.00'], months: [
        ['December 2026', 'Expenses 2 entries $20.00 900,000.00 LBP ≈ $30.00'],
        ['November 2026', 'Expenses 1 entry $10.50', 'Income 1 entry $100.00'],
      ] },
      { year: '2025', open: false, lines: ['Expenses 1 entry 1,000,000.00 LBP ≈ $20.00', 'Income 1 entry $500.00'], months: [
        ['December 2025', 'Expenses 1 entry 1,000,000.00 LBP ≈ $20.00'],
        ['March 2025', 'Income 1 entry $500.00'],
      ] },
    ],
  });
  await search(page, 'nothing like this');
  assert.equal(await page.locator('#list-totals').isVisible(), false);
  await search(page, '');
  assert.equal(await page.locator('#list-totals').isVisible(), false);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('filters narrow the totals, and an opened year stays open', async () => {
  const { device, page } = await withEntries(ENTRIES);
  await openList(page);
  await page.evaluate(() => { const s = document.getElementById('list-type-filter'); s.value = 'expense'; s.dispatchEvent(new Event('change')); });
  let shown = await read(page);
  assert.deepEqual(shown.all, ['Expenses 5 entries $1,029.50 1,900,000.00 LBP ≈ $1,059.50 together']);
  assert.equal(shown.note, undefined);
  await clickIn(page, '.totals-year[data-year="2025"] summary');
  await clickIn(page, '.totals-year[data-year="2026"] summary');
  await search(page, 'fuel');
  await clickIn(page, '#ledger-list .toggle-actions-btn');
  shown = await read(page);
  assert.deepEqual(shown.years.map((y) => [y.year, y.open]), [['2026', false], ['2025', true]]);
  await clickIn(page, '#list-clear-filter');
  assert.equal(await page.locator('#list-totals').isVisible(), false);
  await device.close();
});

test('every match is counted, also those not shown yet, and in any order', async () => {
  const many = Array.from({ length: 130 }, (_, i) => entry('m' + i, `2026-${String(i % 12 + 1).padStart(2, '0')}-05`, 'expense', 1.1, 'USD'));
  const { device, page } = await withEntries(many);
  await openList(page);
  await search(page, 'fuel');
  assert.equal(await page.locator('#ledger-list .ledger-row').count(), 50);
  await page.selectOption('#list-sort', 'amount-high');
  const { all, years } = await read(page);
  assert.deepEqual(all, ['Expenses 130 entries $143.00']);
  assert.equal(years[0].months.length, 12);
  await device.close();
});

test('deleting a found entry lowers the totals', async () => {
  const { device, page } = await withEntries(ENTRIES);
  await openList(page);
  await search(page, 'fuel');
  await clickIn(page, '.ledger-row[data-id="a"] .toggle-actions-btn');
  await clickIn(page, '.ledger-row[data-id="a"] .del-btn');
  await clickIn(page, '.ledger-row[data-id="a"] .del-btn');
  await page.locator('.ledger-row[data-id="a"]').waitFor({ state: 'detached' });
  assert.equal((await read(page)).all[0], 'Expenses 3 entries $10.50 1,900,000.00 LBP ≈ $40.50 together');
  await device.close();
});

for (const [width, lang, text] of [[320, 'fr', 1], [360, 'en', 1], [360, 'ar', 1], [393, 'ar', 1.25], [820, 'fr', 1], [1280, 'en', 1]]) {
  test(`totals of large amounts fit at ${width}px (${lang}) and are translated`, async () => {
    const { device, page } = await openSample({ lang, viewport: { width, height: 800 }, large: true });
    if (text !== 1) await page.addStyleTag({ content: `html { font-size: ${text * 100}% }` });
    await openList(page);
    await search(page, '-');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    const words = await page.locator('#list-totals').textContent();
    if (lang !== 'en') assert.doesNotMatch(words, /found|together|Expenses|Income|entr(y|ies)\b|transfer|December/);
    if (process.env.KEEP_FILES) await page.screenshot({ path: `${process.env.KEEP_FILES}/totals-${width}-${lang}.png` });
    assert.deepEqual([...page.problems, ...page.consoleErrors], []);
    await device.close();
  });
}
