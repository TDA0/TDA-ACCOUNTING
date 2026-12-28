'use strict';
// Statistics shows USD and LBP together: every figure in the amounts that were
// entered, side by side, with nothing converted or added across currencies.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, clickIn } = require('./support/app');

after(shutdown);

const entry = (id, date, type, amount, currency, category) => ({ id, date, type, amount, currency, category, note: '', accountId: null, rate: 100000 });
const entries = [
  entry('1', '2026-11-10', 'expense', 50, 'USD', 'Food'),
  entry('2', '2026-11-12', 'expense', 1000000, 'LBP', 'Food'),
  entry('3', '2026-12-07', 'expense', 100, 'USD', 'Rent'),
  entry('4', '2026-12-07', 'expense', 20, 'USD', 'Food'),
  entry('5', '2026-12-09', 'expense', 3000000, 'LBP', 'Food'),
  entry('6', '2026-12-10', 'expense', 500000, 'LBP', 'Transport'),
  entry('7', '2026-12-11', 'income', 800, 'USD', 'Freelance'),
  entry('8', '2026-12-12', 'salary', 9000000, 'LBP', 'Salary'),
];
const openStats = async (list, options = {}) => {
  const opened = await openSample({ viewport: { width: 360, height: 800 }, storage: { 'accounting:entries': JSON.stringify(list) }, ...options });
  await clickIn(opened.page, '.tab-btn[data-tab="stats"]');
  await clickIn(opened.page, '#stats-scope-toggle [data-scope="month"]');
  return opened;
};
const boxes = (page, where) => page.evaluate((selector) => Object.fromEntries(
  [...document.querySelectorAll(`${selector} .stat-box`)].map((b) => [b.querySelector('.lbl').textContent, b.querySelector('.val').innerText.replace(/\s+/g, ' ').trim()]),
), where);

test('every figure on Statistics is in USD and in LBP, as entered', async () => {
  const { device, page } = await openStats(entries);
  assert.equal(await page.locator('#stats-curr-toggle').count(), 0);
  const figures = await boxes(page, '#stats-output');
  const expected = {
    'Avg expense': '$60.00 1,750,000.00 LBP',
    'Biggest expense': '$100.00 Rent 3,000,000.00 LBP Food',
    'Biggest income': '$800.00 Freelance 9,000,000.00 LBP Salary',
    'Spending vs previous period': 'USD ▲ 140% LBP ▲ 250%',
    'Top spending category': 'USD Rent $100.00 LBP Food 3,000,000.00 LBP',
    'Average daily spending': '$4.62 134,615.38 LBP',
    'Biggest category change': 'USD Rent ▲ $100.00 LBP Food ▲ 2,000,000.00 LBP',
    'Highest spending day': 'USD Dec 7 $120.00 LBP Dec 9 3,000,000.00 LBP',
    'No-spend days': '23 of 26',
    'Median expense': '$60.00 1,750,000.00 LBP',
  };
  for (const [name, value] of Object.entries(expected)) assert.equal(figures[name], value, name);
  const months = await boxes(page, '#stats-mom-output');
  assert.equal(months['December expenses'], '$120.00 vs $50.00 in November 3,500,000.00 LBP vs 1,000,000.00 LBP in November');
  assert.equal(months['Change in spending'], 'USD ▲ 140% LBP ▲ 250%');

  const rings = await page.evaluate(() => [...document.querySelectorAll('#stats-output .dh-total')].map((d) => d.textContent));
  assert.deepEqual(rings, ['$120.00', '3,500,000.00 LBP', '$800.00', '9,000,000.00 LBP', '$120.00', '3,500,000.00 LBP']);
  // Food is second in USD and first in LBP, and has one color in both.
  const food = await page.evaluate(() => [...document.querySelectorAll('#stats-output .donut-legend-row')]
    .filter((row) => row.querySelector('.dl-cat').textContent === 'Food').map((row) => row.querySelector('.sw').style.background));
  assert.equal(food.length, 2);
  assert.equal(new Set(food).size, 1);
  const chart = (id) => page.evaluate((chartId) => [...document.querySelectorAll(`#${chartId} .bar-col`)].map((col) => {
    col.click();
    return [col.getAttribute('aria-label'), ...[...document.querySelectorAll(`#${chartId} .chart-value b`)].map((b) => b.textContent)];
  }), id);
  await clickIn(page, '#stats-trend-toggle [data-gran="monthly"]');
  assert.deepEqual(await chart('stats-trend-usd'), [['December 2026', '$800.00', '$120.00', '$680.00']]);
  assert.deepEqual(await chart('stats-trend-lbp'), [['December 2026', '9,000,000.00 LBP', '3,500,000.00 LBP', '5,500,000.00 LBP']]);
  assert.deepEqual((await chart('stats-weekday-lbp')).filter((d) => d[1] !== '0.00 LBP'), [['Wednesday', '3,000,000.00 LBP'], ['Thursday', '500,000.00 LBP']]);
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('a currency without entries says so and leaves the other one alone', async () => {
  const { device, page } = await openStats(entries.filter((e) => e.currency === 'USD'));
  assert.equal(await page.locator('#stats-trend-lbp .empty').isVisible(), true);
  assert.equal(await page.locator('#stats-weekday-lbp .empty').isVisible(), true);
  assert.equal(await page.locator('#stats-trend-usd .bar-col').count() > 0, true);
  assert.equal((await boxes(page, '#stats-output'))['Top spending category'], 'USD Rent $100.00 LBP —');
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});
