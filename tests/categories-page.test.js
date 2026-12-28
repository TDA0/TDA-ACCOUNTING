'use strict';
// The Categories page: the month at the top, the tile of each category, and what can be done with it.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf, submitForm } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const go = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
const open = async (options) => {
  const opened = await openSample({ viewport: PHONE, ...options });
  await go(opened.page, 'categories');
  return opened;
};
const saved = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('accounting:' + k)), key);
const tile = (page, name, kind = 'expense') => page.locator(`#cat-list-${kind} [data-name="${name}"]`);
const words = async (locator) => (await locator.innerText()).replace(/\s+/g, ' ').trim();
const names = (page, section) => page.locator(`#cat-list-expense .cat-section:nth-of-type(${section}) .cat-item-name`).allTextContents();
const atRest = (page) => until(() => page.evaluate(() => document.getAnimations().every((a) => a.playState !== 'running')), 'everything to come to rest');

const entry = (id, over) => ({ id, date: '2026-12-10', type: 'expense', amount: 10, currency: 'USD', category: 'Food', note: '', accountId: 'a1', rate: 90000, ...over });
const own = (entries) => ({ storage: { 'accounting:entries': JSON.stringify(entries) } });

test('the month is split over its categories, the largest first, and the rest wait below', async () => {
  const { device, page } = await open();
  assert.equal(await textOf(page, '#cat-month-usd'), '$306.75');
  assert.deepEqual(await names(page, 1), ['Utilities', 'Transport', 'Food', 'Health', 'Rent']);
  assert.deepEqual(await names(page, 2), ['Shopping', 'Other']);
  assert.match(await words(tile(page, 'Transport')), /^Transport \$60\.00 8 entries Last on Dec 23 20%$/);
  assert.match(await words(tile(page, 'Other')), /Not used yet/);
  const widths = await page.evaluate(() => [...document.querySelectorAll('.cat-part')].reduce((sum, part) => sum + parseFloat(part.style.width), 0));
  assert.ok(Math.abs(widths - 100) < 0.1, 'the bar is full: ' + widths);
  // The same category has the same colour as in the ring on Overview.
  const here = await tile(page, 'Food').evaluate((el) => el.style.getPropertyValue('--cat'));
  await go(page, 'overview');
  assert.equal(await page.locator('#ov-donut .donut-legend-row', { hasText: 'Food' }).locator('.sw').evaluate((el) => el.style.background), here);
  await device.close();
});

test('both currencies count toward a share, each amount stays as it was entered', async () => {
  const { device, page } = await open(own([
    entry('e1', { amount: 30 }), entry('e2', { amount: 900000, currency: 'LBP' }), entry('e3', { amount: 60, category: 'Rent' }),
    entry('e4', { amount: 500, date: '2026-11-30' }), entry('e5', { amount: 5, type: 'transfer', category: 'Transfer', toAccountId: 'a2', toAmount: 5, toCurrency: 'USD' }),
  ]));
  assert.match(await words(tile(page, 'Food')), /\$30\.00 900,000\.00 LBP 3 entries .* 40%$/);
  assert.match(await words(tile(page, 'Rent')), /60%$/);
  assert.equal(await textOf(page, '#cat-month-lbp'), '900,000.00 LBP');
  assert.equal(await tile(page, 'Transfer').count(), 0);
  await tile(page, 'Food').locator('.cat-toggle').click();
  assert.match(await words(tile(page, 'Food').locator('dl')), /In all \$530\.00 900,000\.00 LBP Also used by 1 budget/);
  await device.close();
});

test('one category is open at a time, and lights up its part of the month', async () => {
  const { device, page } = await open();
  const lit = () => page.evaluate(() => [...document.querySelectorAll('.cat-part:not(.is-faint)')].map((p) => p.dataset.part));
  await tile(page, 'Food').locator('.cat-item__top').click();
  await page.mouse.move(0, 0); // pointing at a tile lights up its part too
  assert.equal(await tile(page, 'Food').locator('.cat-toggle').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await lit(), ['Food']);
  await clickIn(page, '.cat-key[data-part="Transport"]');
  assert.deepEqual(await lit(), ['Transport']);
  assert.equal(await page.locator('.cat-item__more').count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement.closest('.cat-item').dataset.name), 'Transport');
  await page.keyboard.press('Enter');
  assert.equal((await lit()).length, 5);
  // Every visit starts closed.
  await tile(page, 'Food').locator('.cat-toggle').click();
  await go(page, 'budgets');
  await go(page, 'categories');
  assert.equal(await page.locator('.cat-item__more').count(), 0);
  await device.close();
});

test('its entries open in Entries, whatever was filtered there before', async () => {
  const { device, page } = await open();
  await go(page, 'list');
  await page.fill('#list-search', 'nothing like this');
  await go(page, 'categories');
  await tile(page, 'Food').locator('.cat-toggle').click();
  await tile(page, 'Food').locator('.cat-see').click();
  assert.equal(await page.isVisible('#panel-list'), true);
  const shown = await page.locator('#ledger-list .t').allTextContents();
  assert.equal(shown.length, 10);
  assert.ok(shown.every((name) => name.trim() === 'Food'), shown.join());
  assert.equal(await textOf(page, '#list-filters-badge'), '1');
  assert.equal(await textOf(page, '#list-types .on'), 'Expenses');
  await device.close();
});

test('income has its own month, list and form', async () => {
  const { device, page } = await open();
  await page.click('#cat-kind [data-kind="income"]');
  assert.equal(await textOf(page, '#cat-month-title'), 'Income this month');
  assert.equal(await textOf(page, '#cat-month-usd'), '$850.00');
  assert.equal(await page.isVisible('#cat-list-expense'), false);
  await page.click('#cat-add-toggle');
  assert.equal(await page.isVisible('#cat-new-expense'), false);
  await page.fill('#cat-new-income', 'Dividends');
  await page.keyboard.press('Enter');
  await until(async () => (await saved(page, 'categories')).income.includes('Dividends'), 'the category');
  assert.equal(await tile(page, 'Dividends', 'income').isVisible(), true);
  assert.equal(await textOf(page, '#cat-count-income'), '4');
  await device.close();
});

test('a deleted category keeps its entries and can be added back; fees and salary cannot', async () => {
  const { device, page } = await open(own([entry('e1'), entry('t1-fee', { category: 'Fees', amount: 2 }), entry('s1', { type: 'salary', category: 'Salary' })]));
  await tile(page, 'Food').locator('.cat-toggle').click();
  const del = tile(page, 'Food').locator('.cat-del');
  await del.click();
  assert.equal(await del.textContent(), 'Confirm?');
  assert.ok((await saved(page, 'categories')).expense.includes('Food'));
  await del.click();
  await until(async () => !(await saved(page, 'categories')).expense.includes('Food'), 'the delete');
  await until(async () => (await names(page, 2)).includes('Food'), 'the category among the names not in the list');
  assert.equal((await saved(page, 'entries')).find((e) => e.id === 'e1').category, 'Food');
  await tile(page, 'Fees').locator('.cat-toggle').click();
  assert.equal(await page.locator('.cat-back, .cat-del, .cat-edit').count(), 0);
  await tile(page, 'Food').locator('.cat-toggle').click();
  await page.click('.cat-back');
  await until(async () => (await saved(page, 'categories')).expense.includes('Food'), 'the category to be back');
  assert.deepEqual(await names(page, 1), ['Food']);
  await page.click('#cat-kind [data-kind="income"]');
  await tile(page, 'Salary', 'income').locator('.cat-toggle').click();
  assert.equal(await page.locator('#cat-list-income .cat-back').count(), 0);
  await device.close();
});

test('a new name reaches everything that uses it; a name in use or an empty one is refused', async () => {
  const { device, page } = await open();
  await tile(page, 'Rent').locator('.cat-toggle').click();
  await page.click('.cat-edit');
  for (const [name, answer] of [['food', 'That category already exists'], ['  ', 'Category name cannot be empty']]) {
    await page.fill('.cat-edit-input', name);
    await page.click('.cat-save');
    await until(async () => (await textOf(page, '#toast')).includes(answer), answer);
    assert.equal(await page.inputValue('.cat-edit-input'), name, 'what was typed stays');
  }
  await page.fill('.cat-edit-input', 'Home');
  await page.keyboard.press('Enter');
  await until(async () => (await saved(page, 'categories')).expense.includes('Home'), 'the new name');
  assert.equal((await saved(page, 'recurring'))[0].category, 'Home');
  assert.equal((await saved(page, 'budgets')).categories[1].category, 'Home');
  assert.ok((await saved(page, 'entries')).every((e) => e.category !== 'Rent'));
  assert.equal(await tile(page, 'Rent').count(), 0);
  // Escape leaves the name as it was.
  await tile(page, 'Food').locator('.cat-toggle').click();
  await page.click('.cat-edit');
  await page.keyboard.type('Meals');
  await page.keyboard.press('Escape');
  assert.ok((await saved(page, 'categories')).expense.includes('Food'));
  assert.equal(await page.locator('.cat-edit-input').count(), 0);
  await device.close();
});

test('pictures follow the name in three languages, and any other name shows its first letter', async () => {
  const { device, page } = await open();
  const picture = async (name) => {
    await submitForm(page, { 'cat-new-expense': name }, 'cat-add-expense');
    await until(async () => (await tile(page, name).count()) === 1, name);
    return tile(page, name).locator('.cat-item__icon').innerHTML();
  };
  const food = await tile(page, 'Food').locator('.cat-item__icon').innerHTML();
  assert.equal(await picture('Épicerie'), food);
  assert.equal(await picture('مطعم'), food);
  assert.match(await picture('Zumba'), />Z</);
  // It stands below the others, so the page goes to it.
  await until(() => tile(page, 'Zumba').evaluate((el) => { const box = el.getBoundingClientRect(); return box.top > 56 && box.bottom < innerHeight - 60; }), 'the new category to be seen');
  assert.match(await picture('<b>x'), />&lt;</);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('details open and close in steps, and rest where they look the same without movement', async () => {
  const { device, page } = await open({ motion: true });
  await atRest(page);
  const heights = (selector) => page.evaluate(async (s) => {
    const el = document.querySelector('#cat-list-expense [data-name="Food"]');
    const seen = [el.offsetHeight];
    document.querySelector(s).click();
    const start = performance.now();
    while (performance.now() - start < 600) { await new Promise(requestAnimationFrame); seen.push(el.offsetHeight); }
    return seen;
  }, selector);
  const button = '#cat-list-expense [data-name="Food"] .cat-toggle';
  const opening = await heights(button);
  assert.ok(new Set(opening).size > 4, 'opens in steps: ' + opening);
  assert.ok(opening[1] < opening.at(-1), 'and does not flash open first: ' + opening);
  const closing = await heights(button);
  assert.ok(new Set(closing).size > 4, 'closes in steps: ' + closing);
  assert.equal(closing.at(-1), opening[0]);
  await page.click('#cat-kind [data-kind="income"]');
  await atRest(page);
  // The figure is written once more, in full, in the frame after its counting ends.
  await until(async () => (await textOf(page, '#cat-month-usd')) === '$850.00', 'the figure to finish counting');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), PHONE.width);
  assert.deepEqual(page.problems, []);
  await device.close();
});
