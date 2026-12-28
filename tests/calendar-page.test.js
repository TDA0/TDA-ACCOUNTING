'use strict';
// The Calendar page: the year at a glance, showing one activity, what is coming up, and the figures.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, clickIn, textOf, until } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
const PHONE = { width: 360, height: 780 };
const day = (activities, more) => ({ activities, note: '', ...more });
const storage = {
  'accounting:activityRecords': JSON.stringify({
    '2026-03-02': day(['work']), '2026-03-03': day(['work', 'gym']),
    '2026-12-01': day(['work']), '2026-12-02': day(['work', 'gym', 'study', 'travel', 'home', 'other']),
    '2026-12-24': day(['gym']), '2026-12-25': day(['gym', 'holiday'], { holidays: ['Christmas Day'] }), '2026-12-26': day(['gym']),
    '2027-01-01': day(['holiday'], { holidays: ["New Year's Day"] }), '2027-05-01': day(['holiday'], { holidays: ['Labour Day'] }),
  }),
};
async function open(options = {}) {
  const sample = await openSample({ storage, ...options });
  await clickIn(sample.page, '.tab-btn[data-tab="tracker"]');
  return sample;
}
const cell = (date) => `.actcal-cell[data-date="${date}"]`;
const activeDate = (page) => page.evaluate(() => document.activeElement.dataset.date);

test('the year shows twelve months with their days, and a month opens from it', async () => {
  const { device, page } = await open({ motion: true });
  await page.click('[data-view="year"]');
  assert.equal(await textOf(page, '#actcal-title'), '2026');
  assert.equal(await textOf(page, '#actcal-sub'), '9 of 365 days marked');
  assert.equal(await page.locator('.mini').count(), 12);
  assert.equal(await page.locator('.mini[data-month="2"] i').count(), 31);
  assert.equal(await textOf(page, '.mini[data-month="2"] .mini__count'), '3 days', 'two marked days and a birthday');
  await page.click('[data-kind="gym"]');
  assert.equal(await textOf(page, '.mini[data-month="2"] .mini__count'), '1 day');
  await page.click('[data-kind="gym"]');
  await page.click('#actcal-prev');
  assert.equal(await textOf(page, '#actcal-title'), '2025');
  await page.click('#actcal-next');
  await page.click('.mini[data-month="2"]');
  assert.equal(await textOf(page, '#actcal-title'), 'March 2026');
  assert.equal(await page.getAttribute('[data-view="month"]', 'aria-pressed'), 'true');
  await page.click('[data-view="year"]');
  await page.click('#actcal-today');
  assert.equal(await textOf(page, '#actcal-title'), 'December 2026');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('pressing an activity shows only its days, until it is pressed again', async () => {
  const { device, page } = await open();
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.actcal-cell[data-date]')].filter((c) => getComputedStyle(c).opacity === '1').map((c) => Number(c.dataset.date.slice(8))));
  assert.match((await textOf(page, '[data-kind="gym"]')).replace(/\s+/g, ' '), /Gym 4/);
  await page.click('[data-kind="gym"]');
  await until(async () => (await shown()).length === 4, 'the other days to step back');
  assert.deepEqual(await shown(), [2, 24, 25, 26]);
  await page.click('[data-kind="gym"]');
  await until(async () => (await shown()).length === 31, 'every day');
  await device.close();
});

test('a full day shows three marks and how many more there are', async () => {
  const { device, page } = await open();
  assert.equal(await page.locator(`${cell('2026-12-02')} .actchip`).count(), 3);
  assert.equal(await textOf(page, `${cell('2026-12-02')} .acmore`), '+3');
  await device.close();
});

test('coming up lists the next 60 days in order, and opens their month', async () => {
  const { device, page } = await open();
  assert.deepEqual(await page.locator('.coming__words strong').allTextContents(), ['Omar', 'Sara', "New Year's Day"]);
  await page.locator('.coming__row').last().click();
  assert.equal(await textOf(page, '#actcal-title'), 'January 2027');
  assert.equal(await activeDate(page), '2027-01-01');
  await device.close();
});

test('the figures count the month and the year shown, and the gym card the last days', async () => {
  const { device, page } = await open();
  const rows = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#actstat-rows tr')].map((r) => [r.dataset.id, [r.cells[2].textContent, r.cells[3].textContent].join(' ')])));
  assert.deepEqual(await rows(), { work: '2 4', dayoff: '0 0', holiday: '1 1', gym: '4 5', home: '1 1', study: '1 1', travel: '1 1', other: '1 1' });
  assert.equal(await textOf(page, '#gym-current'), '3');
  assert.equal(await page.locator('#gym-week .done').count(), 3);
  await page.click('#actcal-next');
  assert.deepEqual(await rows(), { work: '0 0', dayoff: '0 0', holiday: '1 2', gym: '0 0' });
  await device.close();
});

test('saving a day keeps the keyboard on it, and the arrow keys move between days', async () => {
  const { device, page } = await open({ motion: true });
  await page.focus(cell('2026-12-09'));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  assert.equal(await activeDate(page), '2026-12-17');
  await page.keyboard.press('Enter');
  await page.click('#day-activity-list [data-id="work"]');
  await page.click('#day-activity-save');
  await until(async () => (await page.locator(`${cell('2026-12-17')} .actchip`).count()) === 1, 'the mark');
  await until(async () => (await activeDate(page)) === '2026-12-17', 'the keyboard on the same day');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('choosing days works across months, and Done ends it', async () => {
  const { device, page } = await open({ viewport: PHONE });
  await page.click('#actcal-bulk-toggle');
  await page.click(cell('2026-12-09'));
  await page.click('#actcal-next');
  await clickIn(page, cell('2027-01-12'));
  assert.equal(await textOf(page, '#actcal-bulk-count'), '2 days selected');
  assert.equal(await page.getAttribute(cell('2027-01-12'), 'aria-pressed'), 'true');
  await page.click('#actcal-bulk-cancel');
  assert.equal(await page.isVisible('#actcal-bulk-count'), false);
  assert.equal(await page.locator('.bulk-selected').count(), 0);
  await device.close();
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`the year and the filter fit phones and tablets (${lang})`, async () => {
    for (const width of [320, 393, 700, 1180, 1300, 1440]) {
      const { device, page } = await open({ lang, large: true, storage: {}, viewport: { width, height: 800 } });
      const found = await page.evaluate(layoutProblems);
      await clickIn(page, '[data-view="year"]');
      found.push(...await page.evaluate(layoutProblems));
      assert.deepEqual(found, [], `${width}px`);
      await device.close();
    }
  });
}
