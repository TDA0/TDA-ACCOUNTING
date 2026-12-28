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
const words = (el) => el.innerText.replace(/\s+/g, ' ').trim();
// Every fact by its name, also those behind "Show all".
const facts = async (page) => {
  await page.evaluate(() => document.querySelectorAll('#panel-stats .show-all[aria-expanded="false"]').forEach((button) => button.click()));
  return page.evaluate((read) => {
    const text = new Function('el', `return (${read})(el)`);
    return Object.fromEntries([...document.querySelectorAll('.pair')].map((p) => [text(p.querySelector('dt')), [...p.querySelectorAll('dd:not(.track)')].map(text).join(' | ')]));
  }, words.toString());
};
const texts = (page, selector) => page.locator(selector).allInnerTexts().then((all) => all.map((t) => t.replace(/\s+/g, ' ').trim()));

test('every figure on Statistics is in USD and in LBP, as entered', async () => {
  const { device, page } = await openStats(entries);
  assert.equal(await page.locator('#stats-curr-toggle').count(), 0);
  const figures = await facts(page);
  const expected = {
    'Average expense': '$60.00 | 1,750,000.00 LBP',
    'Biggest expense': '$100.00 Rent | 3,000,000.00 LBP Food',
    'Biggest income': '$800.00 Freelance | 9,000,000.00 LBP Salary',
    'Income': '$800.00 | 0.00 LBP',
    'Salary': '$0.00 | 9,000,000.00 LBP',
    'Top spending category': 'Rent $100.00 | Food 3,000,000.00 LBP',
    'Average daily spending': '$4.62 | 134,615.38 LBP',
    'Average monthly spending': '$120.00 | 3,500,000.00 LBP',
    'Biggest category change': 'Rent ▲ $100.00 | Food ▲ 2,000,000.00 LBP',
    'Highest spending day': 'Dec 7 $120.00 | Dec 9 3,000,000.00 LBP',
    'No-spend days': '23 of 26',
    'Median expense': '$60.00 | 1,750,000.00 LBP',
    'Currency split (expenses)': '77% USD · 23% LBP',
    'Transactions': '6 (4 exp · 1 inc · 1 sal)',
  };
  for (const [name, value] of Object.entries(expected)) assert.equal(figures[name], value, name);
  assert.deepEqual(await texts(page, '#stats-sum .hval'), ['$680.00', '5,500,000.00 LBP']);
  assert.deepEqual(await texts(page, '#stats-sum .stats-flow'), ['$800.00', '$120.00', '9,000,000.00 LBP', '3,500,000.00 LBP']);
  assert.deepEqual(await texts(page, '#stats-sum .stats-change'), ['▲ +$800.00', '▲ 140%', '▲ +9,000,000.00 LBP', '▲ 250%']);
  assert.deepEqual(await texts(page, '#stats-mom-output section:first-child .versus__one'), [
    'USD ▲ 140% December $120.00 November $50.00', 'LBP ▲ 250% December 3,500,000.00 LBP November 1,000,000.00 LBP',
  ]);

  assert.deepEqual(await texts(page, '.rings__total b'), ['$120.00', '3,500,000.00 LBP', '$800.00', '9,000,000.00 LBP', '$120.00', '3,500,000.00 LBP']);
  assert.deepEqual(await texts(page, '#stats-expenses .bd-row'), ['Rent $100.00 83% —', 'Food $20.00 17% 3,000,000.00 LBP 86%', 'Transport — 500,000.00 LBP 14%']);
  // Food is second in USD and first in LBP, and has one color in both rings and in the list.
  const food = await page.evaluate(() => {
    const row = [...document.querySelectorAll('#stats-expenses .bd-row')].findIndex((r) => r.textContent.includes('Food'));
    return [...document.querySelectorAll(`#stats-expenses .slice[data-i="${row}"]`)].map((slice) => slice.getAttribute('stroke'))
      .concat(document.querySelectorAll('#stats-expenses .sw')[row].style.background);
  });
  assert.equal(food.length, 3);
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
  assert.equal((await facts(page))['Top spending category'], 'Rent $100.00 | —');
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});
