'use strict';
// The Recurring page: the next 30 days, the list by when each one is due, the
// average month and the dates shown under the form. Today is 26 December 2026.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf, submitForm } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const rule = (id, over) => ({
  id, name: id, type: 'expense', amount: 10, currency: 'USD', category: 'Food', accountId: 'usd',
  frequency: 'monthly', startDate: '2026-01-05', nextDate: '2027-01-05', endDate: null, active: true, ...over,
});
const RULES = [
  rule('Pay', { type: 'income', amount: 1000, category: 'Freelance', nextDate: '2027-01-01', startDate: '2026-01-01' }),
  rule('Rent', { amount: 400, category: 'Rent' }),
  rule('Box', { amount: 12, frequency: 'weekly', startDate: '2026-12-21', nextDate: '2026-12-28' }),
  rule('Tax', { amount: 1200, frequency: 'yearly', category: 'Other', startDate: '2026-08-20', nextDate: '2027-08-20' }),
  rule('Power', { amount: 3000000, currency: 'LBP', accountId: 'lbp', category: 'Utilities', endDate: '2027-01-05' }),
  rule('Bus', { amount: 99000000, currency: 'LBP', accountId: 'lbp', category: 'Transport', startDate: '2026-12-20', nextDate: '2026-12-20' }),
  rule('Gym', { active: false }),
  rule('Course', { endDate: '2026-12-20' }),
];
async function openPage({ rules = RULES, storage = {}, ...options } = {}) {
  const { device, page } = await openSample({ ...options, storage: {
    'accounting:recurring': JSON.stringify(rules), 'accounting:entries': '[]', 'accounting:bills': '[]',
    'accounting:accounts': JSON.stringify({ legacyMigrated: true, startingCashAdded: true, list: [
      { id: 'usd', name: 'Cash', type: 'cash', currency: 'USD', startingBalance: 5000 },
      { id: 'lbp', name: 'Cash LBP', type: 'cash', currency: 'LBP', startingBalance: 5000000 },
    ] }),
    ...storage,
  } });
  await clickIn(page, '.tab-btn[data-tab="recurring"]');
  return { device, page };
}
const words = (page, selector) => page.locator(selector).innerText().then((t) => t.replace(/\s+/g, ' ').trim());
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:recurring')));
const groups = (page) => page.$$eval('.rec-group', (all) => Object.fromEntries(all.map((g) => [g.querySelector('h3 > span').textContent, [...g.querySelectorAll('.rec-item')].map((r) => r.dataset.id)])));

test('the next 30 days count every date once, per currency, until the end date', async () => {
  const { device, page } = await openPage();
  // Pay once, Rent once, Box on Dec 28 and Jan 4, 11, 18. Bus on Dec 20 (waiting) and Jan 20, Power once.
  assert.equal(await textOf(page, '#rec-net'), '+$552.00');
  assert.equal(await textOf(page, '#rec-net-second'), '-201,000,000.00 LBP');
  assert.equal(await words(page, '#rec-in'), '$1,000.00');
  assert.equal(await words(page, '#rec-out'), '$448.00 201,000,000.00 LBP');
  assert.equal(await textOf(page, '#rec-coming-count'), '9 payments to come');
  assert.equal(await page.locator('#rec-days-marks .due-mark').count(), 9);
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('a day can be picked, and says what is due on it', async () => {
  const { device, page } = await openPage();
  const pick = (day) => page.evaluate((d) => {
    const slider = document.getElementById('rec-days-slider');
    slider.value = d;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, day);
  // What is overdue belongs to today, where the card starts.
  assert.equal(await words(page, '.rec-days__picked'), 'Sat, Dec 26 Today -99,000,000.00 LBP Bus');
  await pick(6);
  assert.equal(await words(page, '.rec-days__picked'), 'Fri, Jan 1 in 6 days +$1,000.00 Pay');
  await pick(10);
  assert.match(await words(page, '.rec-days__picked'), /^Tue, Jan 5 in 10 days -\$400\.00 -3,000,000\.00 LBP/);
  await pick(3);
  assert.equal(await words(page, '.rec-days__picked'), 'Tue, Dec 29 in 3 days Nothing is due');
  assert.equal(await page.getAttribute('#rec-days-slider', 'aria-valuetext'), 'Tue, Dec 29: Nothing is due');
  await device.close();
});

test('the list is in parts by when each one is due, and shows income or expenses only when asked', async () => {
  const { device, page } = await openPage({ viewport: PHONE });
  assert.deepEqual(await groups(page), { Waiting: ['Bus'], 'Within 7 days': ['Box', 'Pay'], Later: ['Power', 'Rent', 'Tax'], Paused: ['Gym'], Finished: ['Course'] });
  await page.click('#rec-filter [data-show="in"]');
  assert.deepEqual(await groups(page), { 'Within 7 days': ['Pay'] });
  // One just added is never hidden by that choice.
  await submitForm(page, { 'rec-name': 'New', 'rec-amount': '5', 'rec-start': '2027-03-01' }, 'btn-rec-add');
  await until(async () => (await groups(page)).Later?.length === 4, 'the new one');
  await device.close();
});

test('a row opens in its place with its dates and what it added, one at a time', async () => {
  const entry = (id, date) => ({ id, date, type: 'expense', amount: 400, currency: 'USD', category: 'Rent', note: 'Rent', accountId: 'usd', recurringId: 'Rent', occurrenceDate: date, rate: 89500 });
  const { device, page } = await openPage({ storage: { 'accounting:entries': JSON.stringify([entry('1', '2026-11-05'), entry('2', '2026-12-05')]) } });
  const button = page.locator('.rec-item[data-id="Rent"] .rec-open');
  await button.click();
  assert.equal(await button.getAttribute('aria-expanded'), 'true');
  const details = await words(page, '.rec-item[data-id="Rent"] .rec-details');
  assert.match(details, /Coming dates Tue, Jan 5 Fri, Feb 5 Fri, Mar 5 Mon, Apr 5/);
  assert.match(details, /Started Jan 5, 2026 Ends No end date Added so far \$800\.00 2 entries/);
  await page.locator('.rec-item[data-id="Power"] .rec-open').click();
  await until(async () => (await page.locator('.rec-details').count()) === 1, 'the first row to close');
  assert.match(await words(page, '.rec-details'), /Coming dates Tue, Jan 5 Category/); // it ends that day
  await page.locator('.rec-item[data-id="Power"] .rec-open').click();
  await until(async () => (await page.locator('.rec-details').count()) === 0, 'the row to close');
  await device.close();
});

test('a row stays under the finger when one above it closes', async () => {
  const { device, page } = await openPage({ viewport: PHONE, motion: true });
  await page.click('.rec-item[data-id="Box"] .rec-open');
  const next = page.locator('.rec-item[data-id="Rent"] .rec-open');
  await next.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const before = (await next.boundingBox()).y;
  await next.click();
  await page.waitForTimeout(500);
  assert.ok(Math.abs((await next.boundingBox()).y - before) < 2);
  await device.close();
});

test('pausing, resuming and deleting move a row to its place, with and without movement', async () => {
  for (const motion of [true, false]) {
    const { device, page } = await openPage({ motion });
    await page.click('.rec-item[data-id="Rent"] .rec-open');
    await page.click('.rec-item[data-id="Rent"] .rec-toggle-active');
    await until(async () => (await groups(page)).Paused.includes('Rent'), 'the pause');
    assert.equal((await saved(page)).find((r) => r.id === 'Rent').active, false);
    await page.click('.rec-item[data-id="Gym"] .rec-open');
    await page.click('.rec-item[data-id="Gym"] .rec-del');
    assert.equal((await saved(page)).length, 8, 'the first press only asks');
    await page.click('.rec-item[data-id="Gym"] .rec-del');
    await until(async () => (await page.locator('.rec-item').count()) === 7, 'the row to go');
    assert.equal((await saved(page)).length, 7);
    await until(() => page.evaluate(() => document.getElementById('rec-list').getAnimations({ subtree: true }).length === 0), 'the movement to end');
    assert.deepEqual([...page.problems, ...page.consoleErrors], []);
    await device.close();
  }
});

test('an average month spreads weekly and yearly ones, and leaves out paused and finished ones', async () => {
  const { device, page } = await openPage();
  const text = await words(page, '#rec-average');
  // 400 + 12 a week (52.14 a year) + 1200 a year
  assert.match(text, /^USD Left over \$447\.86 Income \$1,000\.00 Expenses \$552\.14 Where it goes Rent \$400\.00 Other \$100\.00 Food \$52\.14 LBP/);
  assert.match(text, /LBP Short by 102,000,000\.00 LBP Income 0\.00 LBP Expenses 102,000,000\.00 LBP/);
  await device.close();
});

test('the form shows the dates to come, and what is added at once', async () => {
  const { device, page } = await openPage();
  await page.click('#rec-form-toggle');
  const preview = () => words(page, '#rec-preview');
  assert.match(await preview(), /Tue, Jan 26 Fri, Feb 26 Fri, Mar 26 1 entry is due by today/);
  await page.fill('#rec-start', '2026-10-31');
  assert.match(await preview(), /Thu, Dec 31 Sun, Jan 31 Sun, Feb 28 2 entries are due by today/);
  await page.fill('#rec-end', '2026-10-01');
  assert.equal(await preview(), 'End date must be on or after the start date');
  await page.fill('#rec-start', '2027-02-10');
  await page.fill('#rec-end', '2027-02-20');
  await page.selectOption('#rec-frequency', 'weekly');
  assert.equal(await preview(), 'Coming dates Wed, Feb 10 Wed, Feb 17');
  await device.close();
});

test('the empty page starts one from an idea, in the language of the page', async () => {
  const { device, page } = await openPage({ rules: [], lang: 'fr', viewport: PHONE });
  assert.equal(await page.isVisible('#rec-coming'), false);
  assert.equal(await page.isVisible('#rec-average-card'), false);
  await page.click('[data-idea="Rent"]');
  assert.equal(await page.isVisible('#rec-form'), true);
  assert.equal(await page.inputValue('#rec-name'), 'Loyer');
  assert.equal(await page.inputValue('#rec-category'), 'Rent');
  await page.fill('#rec-amount', '300');
  await clickIn(page, '#btn-rec-add');
  await until(async () => (await page.locator('.rec-item').count()) === 1, 'the first one');
  assert.equal(await page.isVisible('#rec-coming'), true);
  await device.close();
});

test('the page fits with a row and the form open, in every language and width', async () => {
  const large = RULES.map((r) => (r.currency === 'LBP' ? { ...r, amount: 1250000000, name: 'Building generator subscription' } : r));
  for (const [width, lang] of [[320, 'fr'], [360, 'en'], [360, 'ar'], [393, 'fr'], [820, 'ar'], [1050, 'fr'], [1440, 'en']]) {
    const { device, page } = await openPage({ rules: large, lang, viewport: { width, height: 800 } });
    await clickIn(page, '#rec-form-toggle');
    await clickIn(page, '.rec-item .rec-open');
    assert.deepEqual(await page.evaluate(layoutProblems), [], `${width} ${lang}`);
    await device.close();
  }
});
