'use strict';
// Holidays: shown by name on top of a day, kept apart from the note, including
// the days saved when the names were still kept in the note.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, clickIn, textOf, until, visible } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
const days = (records) => ({ 'accounting:activityRecords': JSON.stringify(records) });
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:activityRecords')));
const names = (page) => page.evaluate(() => [...document.querySelectorAll('#day-holidays .holiday-row .birthday-name')].map((n) => n.textContent));
const cell = (date) => `.actcal-cell[data-date="${date}"]`;
const openDay = (page, date) => clickIn(page, cell(date));
const saveDay = async (page) => {
  await clickIn(page, '#day-activity-save');
  await until(async () => !(await visible(page, 'modal-day-activity')), 'the day to be saved');
};
const addName = async (page, name) => {
  await clickIn(page, '#day-holiday-add');
  await page.fill('#day-holidays .holiday-name', name);
  await page.press('#day-holidays .holiday-name', 'Enter');
};
const OLD = {
  '2026-12-10': { activities: ['dayoff', 'holiday'], note: 'Memorial Day' },
  '2026-12-11': { activities: ['holiday'], note: 'Christmas Day & Boxing Day & AT&T Day' },
  '2026-12-12': { activities: ['work'], note: 'Salt & pepper' },
};
async function openCalendar(records, options = {}) {
  const opened = await openSample({ ...options, storage: { ...days(records), ...options.storage } });
  await clickIn(opened.page, '.tab-btn[data-tab="tracker"]');
  return opened;
}

test('days saved with the names in the note show them on top, with an empty note', async () => {
  const { device, page } = await openCalendar(OLD);
  assert.equal(await page.locator(`${cell('2026-12-10')} .actcal-note-badge`).count(), 0);
  assert.equal(await textOf(page, `${cell('2026-12-11')} .actchip-count`), '3');
  assert.equal(await page.locator(`${cell('2026-12-12')} .actcal-note-badge`).count(), 1, 'a real note stays a note');
  assert.deepEqual(await page.evaluate((c) => [...document.querySelectorAll(c + ' .actchip')].map((x) => x.textContent), cell('2026-12-10')), ['🎉', '🏖️'], 'holiday first, once');

  await openDay(page, '2026-12-10');
  assert.deepEqual(await names(page), ['Memorial Day']);
  assert.equal(await page.inputValue('#day-note'), '');
  assert.equal(await visible(page, 'day-note'), false);
  await clickIn(page, '#modal-day-activity-close');

  await openDay(page, '2026-12-11');
  assert.deepEqual(await names(page), ['Christmas Day', 'Boxing Day', 'AT&T Day']);
  assert.match(await textOf(page, '#day-holidays .holiday-head'), /3 holidays/);
  await clickIn(page, '#modal-day-activity-close');
  assert.deepEqual(await saved(page), OLD, 'looking changes nothing');

  await openDay(page, '2026-12-11');
  await clickIn(page, '#day-note-toggle');
  await page.fill('#day-note', 'Dinner at home');
  await saveDay(page);
  assert.deepEqual((await saved(page))['2026-12-11'], { activities: ['holiday'], note: 'Dinner at home', holidays: ['Christmas Day', 'Boxing Day', 'AT&T Day'] });
  await openDay(page, '2026-12-12');
  assert.equal(await page.inputValue('#day-note'), 'Salt & pepper');
  assert.deepEqual(await names(page), []);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('names can be added, corrected and removed in the day window', async () => {
  const { device, page } = await openCalendar({});
  await openDay(page, '2026-12-10');
  await addName(page, 'Labour Day');
  await addName(page, 'Fish & chips day');
  await addName(page, 'labour day ');
  await saveDay(page);
  assert.deepEqual(await saved(page), { '2026-12-10': { activities: ['holiday'], note: '', holidays: ['Labour Day', 'Fish & chips day'] } });

  await openDay(page, '2026-12-10');
  await clickIn(page, '.holiday-edit[data-i="0"]');
  await page.fill('.holiday-name', 'May Day');
  await saveDay(page); // without pressing Done first
  assert.deepEqual((await saved(page))['2026-12-10'].holidays, ['May Day', 'Fish & chips day']);

  await openDay(page, '2026-12-10');
  await clickIn(page, '.day-activity-opt[data-id="holiday"]');
  assert.equal(await visible(page, 'day-holidays'), false);
  await clickIn(page, '.day-activity-opt[data-id="holiday"]');
  assert.deepEqual(await names(page), ['May Day', 'Fish & chips day'], 'ticking again brings them back');
  for (let i = 0; i < 2; i++) {
    await clickIn(page, '.holiday-edit[data-i="0"]');
    await clickIn(page, '.holiday-remove');
  }
  assert.equal(await page.locator('.day-activity-opt[data-id="holiday"].checked').count(), 0);
  await saveDay(page);
  assert.deepEqual(await saved(page), {});
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('loading holidays joins what is on the day, once, and clearing keeps the note', async () => {
  const { device, page } = await openCalendar({
    '2026-12-25': { activities: ['work'], note: 'Late shift' },
    '2026-11-22': { activities: ['holiday'], note: 'Flag Day' },
  });
  const load = async () => {
    await clickIn(page, '#holiday-load-btn');
    await until(() => visible(page, 'modal-holiday-preview'), 'the list');
    await clickIn(page, '#holiday-preview-confirm');
    await until(async () => !(await visible(page, 'modal-holiday-preview')), 'the holidays');
  };
  await load();
  const once = await saved(page);
  assert.deepEqual(once['2026-12-25'], { activities: ['work', 'holiday'], note: 'Late shift', holidays: ['Christmas Day'] });
  assert.deepEqual(once['2026-11-22'].holidays, ['Flag Day', 'Independence Day']);
  await load();
  assert.deepEqual(await saved(page), once, 'a second time adds nothing');

  await clickIn(page, '#holiday-clear-btn');
  await clickIn(page, '#confirm-ok');
  await until(async () => Object.keys(await saved(page)).length === 1, 'the clearing');
  assert.deepEqual(await saved(page), { '2026-12-25': { activities: ['work'], note: 'Late shift' } });
  await device.close();
});

test('several selected days can get a named holiday', async () => {
  const { device, page } = await openCalendar({ '2026-12-10': { activities: ['holiday'], note: 'Old name' } });
  await clickIn(page, '#actcal-bulk-toggle');
  for (const date of ['2026-12-10', '2026-12-11']) await openDay(page, date);
  await clickIn(page, '#actcal-bulk-apply');
  assert.equal(await visible(page, 'bulk-holiday'), false);
  await clickIn(page, '#bulk-activity-list [data-id="holiday"]');
  await page.fill('#bulk-holiday', 'Eid');
  await clickIn(page, '#bulk-activity-save');
  await until(async () => !(await visible(page, 'modal-bulk-activity')), 'the days');
  assert.deepEqual(await saved(page), {
    '2026-12-10': { activities: ['holiday'], note: '', holidays: ['Old name', 'Eid'] },
    '2026-12-11': { activities: ['holiday'], note: '', holidays: ['Eid'] },
  });
  await device.close();
});

test('the printed calendar and Arabic show the names', async () => {
  const { device, page } = await openCalendar({ '2026-12-10': { activities: ['holiday', 'work'], note: 'Christmas Day & Sara <b>Day</b>' } }, { lang: 'ar' });
  await openDay(page, '2026-12-10');
  await until(async () => (await names(page))[0] === 'عيد الميلاد', 'the Arabic name');
  assert.equal((await names(page))[1], 'Sara <b>Day</b>');
  await clickIn(page, '#modal-day-activity-close');
  await clickIn(page, '.tab-btn[data-tab="report"]');
  await clickIn(page, '[data-reptype="activity"]');
  await clickIn(page, '#btn-generate');
  await until(async () => (await page.locator('.actcal-print .pdchip').count()) > 0, 'the report');
  await until(async () => (await textOf(page, '.actcal-print .pdchip')).includes('عيد الميلاد'), 'the Arabic name in print');
  const printed = await page.evaluate(() => [...[...document.querySelectorAll('.actcal-print td')].find((td) => td.querySelector('.pdn')?.textContent === '10').querySelectorAll('.pdchip, .pdnote')].map((x) => x.textContent));
  assert.deepEqual(printed, ['🎉 عيد الميلاد', '🎉 Sara <b>Day</b>', '💼 عمل']);
  await device.close();
});

test('two devices adding a holiday to the same old day keep one version, never a broken one', async () => {
  const server = new FakeSupabase();
  const alice = server.addUser('alice@example.test');
  server.seed(alice.id, { entries: [], activityRecords: OLD, profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] } });
  const devices = [await openDevice(server), await openDevice(server)];
  const stored = () => server.value(alice.id, 'activityRecords')['2026-12-11'];
  const pages = [await login(devices[0], 'alice@example.test'), await login(devices[1], 'alice@example.test')];
  for (const [i, page] of pages.entries()) {
    await page.evaluate((d) => {
      document.getElementById('actcal-today').click();
      while (!document.querySelector(`.actcal-cell[data-date="${d}"]`)) document.getElementById(new Date() < new Date(d) ? 'actcal-next' : 'actcal-prev').click();
      document.querySelector(`.actcal-cell[data-date="${d}"]`).click();
    }, '2026-12-11');
    await clickIn(page, '.tab-btn[data-tab="tracker"]');
    await addName(page, 'Extra ' + i);
    await clickIn(page, '#day-activity-save');
    await until(() => (stored().holidays || []).includes('Extra 0'), 'the save');
  }
  await until(() => pages[1].evaluate(() => !document.getElementById('save-dot').classList.contains('busy')), 'the second save');
  assert.deepEqual(stored().holidays.slice(0, 4), ['Christmas Day', 'Boxing Day', 'AT&T Day', 'Extra 0']);
  assert.equal(stored().note, '');
  for (const d of devices) await d.close();
});

test('many holidays with long names fit a small phone, also in Arabic', async () => {
  const long = { '2026-12-10': { activities: ['holiday'], note: '', holidays: ['Commemoration of the Assassination of PM Rafic Hariri', "Saint Valentine's Day", 'Prophet Muhammad’s Birthday observed holiday'] } };
  for (const lang of ['en', 'ar']) {
    const { device, page } = await openCalendar(long, { lang, viewport: { width: 320, height: 640 } });
    assert.equal(await page.locator(`${cell('2026-12-10')} .actchip-count`).isVisible(), true, 'the number shows on a phone');
    await openDay(page, '2026-12-10');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    await clickIn(page, '.holiday-edit[data-i="1"]');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    await device.close();
  }
});
