'use strict';
// Calendar totals on Statistics: income and expenses stand apart for every day,
// month and year. They are never taken from each other.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, clickIn } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
const entry = (id, date, type, amount, currency, more) => ({ id, date, type, amount, currency, category: 'Fuel', note: '', accountId: null, rate: 90000, ...more });
const ENTRIES = [
  entry('a', '2026-12-04', 'income', 600, 'USD'),
  entry('b', '2026-12-04', 'expense', 18.25, 'USD'),
  entry('c', '2026-12-04', 'expense', 27500000, 'LBP'),
  entry('d', '2026-12-04', 'income', 125000000, 'LBP'),
  entry('e', '2026-12-03', 'expense', 20, 'USD'), // equal amounts in and out used to show $0
  entry('f', '2026-12-03', 'salary', 20, 'USD', { category: 'Salary' }),
  entry('g', '2026-12-19', 'expense', 0.5, 'USD'), // used to show -$0 on a phone
  entry('h', '2026-12-22', 'transfer', 70, 'USD', { category: 'Transfer', toCurrency: 'USD', toAmount: 70 }),
  entry('i', '2026-12-23', 'transfer', 10, 'USD', { category: 'Transfer', toCurrency: 'LBP', toAmount: 900000 }),
  entry('j', '2026-12-24', 'expense', 400000, 'LBP'),
  entry('k', '2026-03-01', 'income', 100, 'USD'),
  entry('l', '2025-03-01', 'expense', 40, 'USD'),
];
const WIDEST = [
  entry('m', '2026-12-25', 'income', 98765.43, 'USD'),
  entry('n', '2026-12-25', 'expense', 9999.5, 'USD'),
  entry('o', '2026-12-25', 'income', 1234567890, 'LBP'),
  entry('p', '2026-12-25', 'expense', 88800000, 'LBP'),
];
const open = async (more, entries = ENTRIES) => {
  const opened = await openSample({ viewport: { width: 360, height: 800 }, ...more, storage: { 'accounting:entries': JSON.stringify(entries) } });
  await clickIn(opened.page, '.tab-btn[data-tab="stats"]');
  return opened;
};
// What is seen in each cell that has something, by its name.
const cells = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cal-grid-wrap .has-data')].map((c) => {
  const [name, ...amounts] = [...c.children].map((el) => el.innerText.trim());
  return [name, amounts.join(' ')];
})));
const lines = (page, box) => page.evaluate((s) => [...document.querySelectorAll(s + ' .cal-sum')].map((l) => [l.firstElementChild, ...l.querySelectorAll('.cal-sum-amt')].map((c) => c.textContent).join(' ')), box);

test('each day shows income and expenses apart, in USD and LBP', async () => {
  const { device, page } = await open();
  // On a phone $ marks dollars and the word LBP is left out; the note below says so.
  assert.deepEqual(await cells(page), { 3: '+$20 -$20', 4: '+$600 +125M -$18 -27.5M', 19: '-$0.50', 22: '—', 23: '—', 24: '-400K' });
  assert.equal(await page.locator('.cal-unit-note').isVisible(), true);
  assert.deepEqual(await lines(page, '#cal-totals'), ['Total income $620.00 125,000,000.00 LBP', 'Total expenses $38.75 27,900,000.00 LBP']);
  await clickIn(page, '#cal-grid-wrap [data-date="2026-12-04"]');
  assert.deepEqual(await lines(page, '#cal-day-detail'), ['Income $600.00 125,000,000.00 LBP', 'Expenses $18.25 27,500,000.00 LBP']);
  assert.match(await page.locator('#cal-day-detail').innerText(), /4 entries/);
  await clickIn(page, '#cal-grid-wrap [data-date="2026-12-22"]');
  assert.match(await page.locator('#cal-day-detail').innerText(), /1 transfer, not counted as income or expense/);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('months and years show income and expenses apart too', async () => {
  const { device, page } = await open();
  await clickIn(page, '[data-calscope="month"]');
  assert.deepEqual(await cells(page), { Mar: '+$100.00', Dec: '+$620.00 +125M LBP -$38.75 -27.9M LBP' });
  assert.deepEqual(await lines(page, '#cal-totals'), ['Total income $720.00 125,000,000.00 LBP', 'Total expenses $38.75 27,900,000.00 LBP']);
  await clickIn(page, '[data-calscope="year"]');
  assert.deepEqual(await cells(page), { 2025: '-$40.00', 2026: '+$720.00 +125M LBP -$38.75 -27.9M LBP' });
  await clickIn(page, '#cal-grid-wrap .has-data');
  assert.match(await page.locator('#cal-day-detail').innerText(), /Year 2025/);
  await device.close();
});

test('both amounts fit a small phone in every language', async () => {
  for (const lang of ['en', 'ar', 'fr']) for (const width of [320, 360, 768]) {
    const { device, page } = await open({ lang, viewport: { width, height: 800 } }, [...ENTRIES, ...WIDEST]);
    for (const scope of ['day', 'month', 'year']) {
      await clickIn(page, `[data-calscope="${scope}"]`);
      await clickIn(page, '#cal-grid-wrap .has-data');
      if (lang !== 'en') assert.doesNotMatch(await page.locator('#cal-totals, #cal-day-detail').allInnerTexts().then((t) => t.join(' ')), /income|expenses|entr(y|ies)/i);
      assert.deepEqual(await page.evaluate(layoutProblems), [], `${lang} ${width} ${scope}`);
    }
    await device.close();
  }
});
