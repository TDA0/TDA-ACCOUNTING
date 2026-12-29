'use strict';
// The Bills page as it looks: its green card, its groups, the month beside it and what moves.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
// Seen on Saturday, December 26, 2026.
const bill = (id, name, amount, currency, frequency, dueDay, more = {}) => ({
  id, name, amount, currency, frequency, dueDay, dueMonth: null, category: '', paidPeriods: {}, createdAt: '2026-01-01', ...more });
const BILLS = [
  bill('rent', 'Rent', 650, 'USD', 'monthly', 5, { paidPeriods: { '2026-12': true, '2027-01': true } }),
  bill('net', 'Net', 45, 'USD', 'monthly', 28),
  bill('power', 'Power', 4500000, 'LBP', 'monthly', 20),
  bill('film', 'Film', 9.99, 'USD', 'monthly', 26),
  bill('water', 'Water', 12, 'USD', 'monthly', null),
  bill('bus', 'Bus', 150000, 'LBP', 'daily', null, { paidPeriods: { '2026-12-26': true } }),
  bill('car', 'Car', 480, 'USD', 'yearly', 10, { dueMonth: 3 }),
  bill('gym', 'Gym', 30, 'USD', 'monthly', 10, { createdAt: '2027-01-05' }),
];
const open = async (bills = BILLS, options = {}) => {
  const sample = await openSample({ ...options, storage: { 'accounting:bills': JSON.stringify(bills) } });
  await clickIn(sample.page, '.tab-btn[data-tab="bills"]');
  return sample;
};
const lines = (page, selector) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((el) => el.checkVisibility()).map((el) => el.textContent.replace(/\s+/g, ' ').trim()), selector);
const groups = (page) => page.evaluate(() => [...document.querySelectorAll('.bill-group')].map((g) => [
  g.querySelector('h3').firstChild.data.trim(), ...[...g.querySelectorAll('h4')].map((h) => h.textContent)]));
const paySelected = async (page) => {
  await page.selectOption('#pay-usd-account', 'a1');
  await clickIn(page, '#btn-pay-bill');
  await page.waitForSelector('#modal-pay-bill', { state: 'hidden' });
};

test('the bills stand in groups, the most urgent first', async () => {
  const { device, page } = await open();
  assert.deepEqual(await groups(page), [['Overdue', 'Car', 'Power'], ['Next 7 days', 'Film', 'Net'], ['Still to pay', 'Water'], ['Paid', 'Bus', 'Rent'], ['Starting later', 'Gym']]);
  assert.deepEqual(await lines(page, '.bill-row__status'), ['Overdue by 291 days', 'Overdue by 6 days', 'Due today', 'Due in 2 days', 'unpaid (this month)', 'paid (today)', 'paid (this month)', 'Starts Jan 5, 2027']);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the green card adds up each currency apart, and changes when a bill is paid', async () => {
  const { device, page } = await open();
  const card = async () => [await textOf(page, '#bills-left-usd'), await textOf(page, '#bills-left-lbp'), await lines(page, '#bills-paid span'),
    await lines(page, '#bills-overdue span'), await lines(page, '#bills-next span'), await textOf(page, '#bills-paid-count'), await textOf(page, '#bills-ring-share')];
  assert.deepEqual(await card(), ['$546.99', '4,500,000.00 LBP', ['$650.00', '150,000.00 LBP'], ['$480.00', '4,500,000.00 LBP'], ['Film', 'Due today'], '2 of 7 paid', '29%']);
  await clickIn(page, '[data-billid="film"] .bill-toggle-btn');
  await paySelected(page);
  assert.deepEqual(await card(), ['$537.00', '4,500,000.00 LBP', ['$659.99', '150,000.00 LBP'], ['$480.00', '4,500,000.00 LBP'], ['Net', 'Due in 2 days'], '3 of 7 paid', '43%']);
  assert.equal(await page.evaluate(() => document.activeElement.closest('.bill-row')?.dataset.billid), 'film', 'the keyboard stays on the bill');
  await device.close();
});

test('only the currency in use is shown, large, and an empty page offers the form', async () => {
  const { device, page } = await open([BILLS[2]]);
  assert.equal(await page.isVisible('#bills-left-usd'), false);
  assert.equal(await page.getAttribute('#bills-left-lbp', 'class'), 'hval');
  await clickIn(page, '.bill-del-btn');
  await clickIn(page, '#modal-confirm .btn.danger');
  await page.waitForSelector('#bill-list .ov-empty');
  assert.equal(await page.isVisible('#bills-summary'), false);
  assert.equal(await page.isVisible('#due-calendar'), false);
  await page.click('#bill-list .ov-empty .btn');
  assert.equal(await page.isVisible('#bill-form'), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'bill-name');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the month shows the days with bills, and pays one for the month that is shown', async () => {
  const { device, page } = await open();
  const days = () => page.evaluate(() => [...document.querySelectorAll('#due-grid button')].map((b) => [b.querySelector('.due-day__number').textContent, b.className.match(/due-day--(\w+)/)[1]]));
  assert.deepEqual(await days(), [['5', 'paid'], ['20', 'overdue'], ['26', 'open'], ['28', 'open']]);
  assert.deepEqual(await lines(page, '.due-day__amount'), ['$650', '4.5M', '$9.99', '$45']);
  assert.deepEqual(await lines(page, '#due-left > *'), ['Left to pay', '$54.99', '4,500,000.00 LBP']);
  assert.equal(await textOf(page, '#due-count'), '1 of 4 paid');
  assert.match(await textOf(page, '#due-side'), /Sunday, December 20[\s\S]*Power/);
  await page.click('#due-grid [data-date="2026-12-28"]');
  assert.match(await textOf(page, '#due-side'), /Monday, December 28[\s\S]*Net[\s\S]*\$45\.00[\s\S]*Due in 2 days/);

  await page.click('#due-next');
  assert.equal(await textOf(page, '#due-title'), 'January 2027');
  assert.deepEqual(await days(), [['5', 'paid'], ['10', 'open'], ['20', 'open'], ['26', 'open'], ['28', 'open']]);
  await page.click('#due-grid [data-date="2027-01-28"]');
  await page.click('.due-pay');
  assert.equal(await page.inputValue('#pay-period'), '2027-01');
  await paySelected(page);
  assert.deepEqual((await days()).at(-1), ['28', 'paid']);
  assert.equal(await textOf(page, '#due-title'), 'January 2027', 'the month stays');
  assert.match(await textOf(page, '[data-billid="net"]'), /Mark paid[\s\S]*Paid ahead for January 2027/);

  for (let i = 0; i < 2; i++) await page.click('#due-next');
  assert.deepEqual((await days())[1], ['10', 'open']);
  assert.match(await textOf(page, '#due-title'), /March 2027/);
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  await clickIn(page, '.tab-btn[data-tab="bills"]');
  assert.equal(await textOf(page, '#due-title'), 'December 2026');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the year shows every month, what each bill comes to, and opens a month', async () => {
  const { device, page } = await open();
  const months = () => page.evaluate(() => [...document.querySelectorAll('#due-grid .mini')].map((m) => m.getAttribute('aria-label')));
  await page.click('#due-view [data-due-view="year"]');
  assert.equal(await textOf(page, '#due-title'), '2026');
  assert.equal((await months()).length, 12);
  assert.equal((await months())[1], 'February 2026 · 4 bills · Not marked paid');
  assert.equal((await months())[2], 'March 2026 · 5 bills · Overdue');
  // Months that ended without a payment are not added to what is left.
  assert.deepEqual(await lines(page, '#due-left > *'), ['Left to pay', '$534.99', '4,500,000.00 LBP']);
  assert.equal(await page.isDisabled('#due-prev'), true, 'nothing is known before 2026');
  assert.equal(await page.isVisible('#due-now'), false);

  await page.click('#due-next');
  assert.equal(await textOf(page, '#due-title'), '2027');
  assert.deepEqual(await lines(page, '.due-yearly'), ['Rent $7,800.00 1 of 12 paid', 'Gym $360.00 0 of 12 paid', 'Power 54,000,000.00 LBP 0 of 12 paid', 'Film $119.88 0 of 12 paid', 'Net $540.00 0 of 12 paid', 'Car $480.00 0 of 1 paid']);
  await page.click('#due-grid [data-month="2"]');
  assert.equal(await textOf(page, '#due-title'), 'March 2027');
  await page.click('#due-grid [data-date="2027-03-10"]');
  assert.deepEqual(await lines(page, '.due-bill strong'), ['Car', 'Gym']);

  await page.click('#due-view [data-due-view="year"]');
  await page.click('#due-next');
  await page.click('#due-grid [data-month="5"]');
  assert.equal(await textOf(page, '#due-title'), 'June 2028');
  assert.equal(await page.locator('.due-pay').count(), 0, 'too far ahead to be paid yet');
  await page.click('#due-now');
  assert.equal(await textOf(page, '#due-title'), 'December 2026');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a month or year with nothing due leads to the next one that has a bill', async () => {
  const { device, page } = await open([bill('i', 'Internet', 30, 'USD', 'monthly', 1, { createdAt: '2026-12-31' })]);
  assert.equal(await textOf(page, '#due-left'), 'Nothing is due');
  await page.click('#due-view [data-due-view="year"]');
  assert.match(await textOf(page, '#due-side'), /No bills are due this year\.\s*Next due: January 2027/);
  await page.click('#due-side [data-to]');
  assert.equal(await textOf(page, '#due-title'), '2027');
  assert.deepEqual(await lines(page, '#due-left > *'), ['Left to pay', '$360.00']);
  await page.click('#due-view [data-due-view="month"]');
  assert.equal(await textOf(page, '#due-title'), 'January 2027');
  assert.match(await textOf(page, '#due-side'), /Friday, January 1[\s\S]*Internet[\s\S]*\$30\.00/);
  await device.close();
});

test('a month that ended without a payment says so, and is not called overdue', async () => {
  const { device, page } = await open([BILLS[1]]);
  await page.click('#due-prev');
  assert.equal(await textOf(page, '#due-title'), 'November 2026');
  assert.equal(await textOf(page, '#due-left'), 'Not marked paid');
  assert.match(await page.getAttribute('#due-grid [data-date="2026-11-28"]', 'class'), /due-day--missed/);
  assert.equal(await page.locator('.due-pay').count(), 0);
  await device.close();
});

test('a paid bill glides to its new group, and the figures, the ring and its check mark move along', async () => {
  const { device, page } = await open(BILLS, { motion: true });
  const resting = () => page.evaluate(() => document.getAnimations().every((a) => a.playState !== 'running'));
  await until(resting, 'the page to come in');
  await clickIn(page, '[data-billid="film"] .bill-toggle-btn');
  await page.selectOption('#pay-usd-account', 'a1');
  const before = await page.evaluate(() => document.querySelector('[data-billid="film"]').getBoundingClientRect().top);
  await page.evaluate(() => {
    window.first = null;
    new MutationObserver(() => {
      const row = document.querySelector('.bill-row.is-paid[data-billid="film"]');
      if (!row || window.first) return;
      window.first = { top: row.getBoundingClientRect().top, check: row.querySelector('.bill-row__day').getAnimations().length };
    }).observe(document.getElementById('bill-list'), { childList: true });
  });
  await clickIn(page, '#btn-pay-bill');
  await until(() => page.evaluate(() => !!window.first), 'the row in its new group');
  const first = await page.evaluate(() => window.first);
  assert.ok(Math.abs(first.top - before) < 3, `it starts where it was: ${before} and ${first.top}`);
  assert.equal(first.check, 2);
  await until(resting, 'everything to rest');
  assert.equal(await textOf(page, '#bills-left-usd'), '$537.00');
  assert.ok(await page.evaluate(() => {
    const [title, row] = ['.bill-group__title.is-paid', '[data-billid="film"]'].map((s) => document.querySelector(s).getBoundingClientRect().top);
    return row > title;
  }));
  assert.deepEqual(page.problems, []);
  await device.close();
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`every width holds the page, its form and long amounts (${lang})`, async () => {
    const long = [...BILLS, bill('big', 'Building generator subscription', 1234567890, 'LBP', 'monthly', 27, { category: 'Household maintenance and repairs' })];
    for (const width of [320, 360, 393, 600, 820, 1050, 1280]) {
      const { device, page } = await open(long, { lang, viewport: { width, height: 800 } });
      await clickIn(page, '#bill-form-toggle');
      assert.deepEqual(await page.evaluate(layoutProblems), [], `${width}px`);
      await clickIn(page, '#due-view [data-due-view="year"]');
      assert.deepEqual(await page.evaluate(layoutProblems), [], `the year, ${width}px`);
      if (lang !== 'en') {
        const left = await page.evaluate(() => {
          const copy = document.getElementById('panel-bills').cloneNode(true);
          copy.querySelectorAll('[translate="no"], [data-saved], option').forEach((el) => el.remove());
          return copy.textContent.match(/(?<!\p{L})(?:bills?|paid|unpaid|days?|today|tomorrow|overdue)(?!\p{L})/giu) ?? [];
        });
        assert.deepEqual(left, []);
      }
      await device.close();
    }
  });
}
