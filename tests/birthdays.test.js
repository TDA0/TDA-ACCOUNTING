'use strict';
// Birthdays on the calendar: back every year until turned off or deleted, the
// user's own day marked, reminders, two devices and backups.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, submitForm, clickIn, textOf, until, visible } = require('./support/app');

after(shutdown);
const birthdays = (list) => ({ 'accounting:birthdays': JSON.stringify(list) });
const person = (over) => ({ id: 'p1', name: 'Sara', who: 'family', day: 28, month: 12, year: 2000, enabled: true, ...over });
const me = (over) => ({ id: 'me', day: 28, month: 12, year: 1996, enabled: true, ...over });
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:birthdays')));
const openTab = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
// The calendar starts on December 2026. Which days of the month so many months later hold a birthday?
async function daysMarked(page, monthsLater) {
  await clickIn(page, '#actcal-today');
  return page.evaluate((n) => {
    for (let i = 0; i < Math.abs(n); i++) document.getElementById(n > 0 ? 'actcal-next' : 'actcal-prev').click();
    return [...document.querySelectorAll('.actcal-cell[data-date]')].filter((c) => /🎂|👑/u.test(c.textContent)).map((c) => c.dataset.date);
  }, monthsLater);
}
const reminders = (page) => page.evaluate(() => [...document.querySelectorAll('#ov-reminders-list .reminder-item')].map((r) => r.querySelector('.reminder-text').textContent.trim()));
const setNow = async (page, iso) => {
  await page.clock.setFixedTime(new Date(iso));
  await page.reload();
  await clickIn(page, '#auth-skip');
  await until(() => page.evaluate(() => document.getElementById('profile-info').textContent.trim() !== ''), 'the site');
};

test('a birthday added once is on the calendar every year, and gone when turned off or deleted', async () => {
  const { device, page } = await openSample({ storage: birthdays([]) });
  await openTab(page, 'tracker');
  await clickIn(page, '#birthday-add');
  await submitForm(page, { 'birthday-name': 'Sara', 'birthday-day': '28', 'birthday-month': '12', 'birthday-year': '2020' }, 'birthday-save');
  await until(async () => (await saved(page)).length === 1, 'the birthday');
  assert.deepEqual(await daysMarked(page, 0), ['2026-12-28']);
  assert.deepEqual(await daysMarked(page, 12), ['2027-12-28']);
  assert.deepEqual(await daysMarked(page, 120), ['2036-12-28']);
  assert.deepEqual(await daysMarked(page, -72), ['2020-12-28']);
  assert.deepEqual(await daysMarked(page, -84), [], 'not before the person was born');
  assert.match(await textOf(page, '#birthday-list'), /Sara\s*December 28in 2 daysturns 6/);

  await clickIn(page, '#birthday-list .birthday-switch');
  await until(async () => (await saved(page))[0].enabled === false, 'the switch');
  assert.deepEqual(await daysMarked(page, 12), []);
  assert.match(await textOf(page, '#birthday-list'), /Turned off/);
  await clickIn(page, '#birthday-list .birthday-switch');
  await until(async () => (await saved(page))[0].enabled === true, 'the switch');
  assert.deepEqual(await daysMarked(page, 12), ['2027-12-28']);

  await clickIn(page, '#birthday-list .birthday-edit');
  await clickIn(page, '#birthday-delete');
  await clickIn(page, '#confirm-ok');
  await until(async () => (await saved(page)).length === 0, 'the delete');
  assert.deepEqual(await daysMarked(page, 0), []);
  assert.equal(await visible(page, 'modal-birthday'), false);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the section opens and closes with its button, next to the other two', async () => {
  const { device, page } = await openSample();
  await openTab(page, 'tracker');
  assert.equal(await visible(page, 'birthday-card'), false);
  await page.click('#birthday-toggle');
  assert.equal(await visible(page, 'birthday-add'), true);
  assert.equal(await page.getAttribute('#birthday-toggle', 'aria-expanded'), 'true');
  await page.click('#birthday-toggle');
  assert.equal(await visible(page, 'birthday-card'), false);
  await device.close();
});

test('from a day of the calendar, and the marks of that day are left alone', async () => {
  const { device, page } = await openSample({ storage: birthdays([]) });
  await openTab(page, 'tracker');
  const records = await page.evaluate(() => localStorage.getItem('accounting:activityRecords'));
  await clickIn(page, '.actcal-cell[data-date="2026-12-05"]');
  await clickIn(page, '#day-birthday-add');
  assert.deepEqual(await page.evaluate(() => ['day', 'month', 'year'].map((f) => document.getElementById('birthday-' + f).value)), ['5', '12', '']);
  await clickIn(page, '#birthday-who [data-who="friend"]');
  await submitForm(page, { 'birthday-name': 'Omar' }, 'birthday-save');
  await until(async () => (await saved(page)).length === 1, 'the birthday');
  await until(async () => (await textOf(page, '#day-birthdays')).includes('Omar'), 'the name in the day window');
  assert.equal(await visible(page, 'modal-day-activity'), true);
  assert.equal((await saved(page))[0].who, 'friend');
  await clickIn(page, '#day-activity-clear');
  await until(async () => !(await visible(page, 'modal-day-activity')), 'the day to be cleared');
  assert.deepEqual(await daysMarked(page, 0), ['2026-12-05'], 'clearing the day keeps the birthday');
  assert.notEqual(await page.evaluate(() => localStorage.getItem('accounting:activityRecords')), records);
  await device.close();
});

test('29 February is kept on the 28th in other years', async () => {
  const { device, page } = await openSample({ storage: birthdays([person({ day: 29, month: 2, year: null })]) });
  await openTab(page, 'tracker');
  assert.deepEqual(await daysMarked(page, 2), ['2027-02-28']);
  assert.deepEqual(await daysMarked(page, 14), ['2028-02-29']);
  await device.close();
});

test('dates that cannot be right are refused, with the window still open', async () => {
  const { device, page } = await openSample({ storage: birthdays([]) });
  await clickIn(page, '#birthday-add');
  for (const [values, message] of [
    [{ 'birthday-name': ' ' }, 'Enter a name'],
    [{ 'birthday-name': 'Sara' }, 'Choose the day'],
    [{ 'birthday-day': '31' }, 'Choose the month'],
    [{ 'birthday-month': '4' }, 'This date does not exist'],
    [{ 'birthday-day': '29', 'birthday-month': '2', 'birthday-year': '2001' }, 'This date does not exist'],
    [{ 'birthday-year': '96' }, 'Enter the full birth year'],
    [{ 'birthday-year': '2027' }, 'Enter the full birth year'],
    [{ 'birthday-day': '30', 'birthday-month': '12', 'birthday-year': '2026' }, 'cannot be in the future'],
  ]) {
    await submitForm(page, values, 'birthday-save');
    assert.ok((await textOf(page, '#toast')).includes(message), `${message}: ${await textOf(page, '#toast')}`);
    assert.equal(await visible(page, 'modal-birthday'), true);
  }
  assert.deepEqual(await saved(page), []);
  await device.close();
});

test("the user's own birthday stands out, and that day the site says so", async () => {
  const { device, page } = await openSample({ storage: birthdays([]) });
  await openTab(page, 'tracker');
  await clickIn(page, '#birthday-add-mine');
  assert.equal(await visible(page, 'birthday-person'), false);
  await submitForm(page, { 'birthday-day': '28', 'birthday-month': '12', 'birthday-year': '1996' }, 'birthday-save');
  await until(async () => (await saved(page)).length === 1, 'the birthday');
  const gold = () => page.evaluate(() => [...document.querySelectorAll('.my-birthday')].map((c) => c.dataset.date));
  assert.deepEqual(await gold(), ['2026-12-28']);
  assert.match(await textOf(page, '#my-birthday'), /Your birthday\s*December 28in 2 daysturns 30/);
  assert.equal(await page.locator('#birthday-add-mine').count(), 0, 'there is only one');
  await openTab(page, 'overview');
  assert.doesNotMatch(await textOf(page, '#ov-greeting'), /birthday/i);
  await setNow(page, '2027-12-28T09:00:00Z');
  await openTab(page, 'overview');
  assert.equal(await textOf(page, '#ov-greeting'), 'Happy birthday, Test user!');
  assert.ok((await reminders(page)).includes('Happy birthday!'));
  await clickIn(page, '.tab-btn[data-tab="list"]');
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.equal(await textOf(page, '#ov-greeting'), 'Happy birthday, Test user!', 'the whole day');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('reminders come a week before and again on the day, and can be switched off', async () => {
  const far = person({ id: 'p2', name: 'Lea', day: 3, month: 1 });
  const { device, page } = await openSample({ storage: birthdays([person(), far, person({ id: 'p3', name: 'Paused', enabled: false })]) });
  const about = async () => (await reminders(page)).filter((r) => /irthday/.test(r));
  await openTab(page, 'overview');
  assert.deepEqual(await about(), ['Sara Birthday in 2 days · turns 26']);
  await page.evaluate(() => [...document.querySelectorAll('#ov-reminders-list .reminder-item')].find((r) => r.textContent.includes('Sara')).querySelector('.reminder-dismiss').click());
  assert.deepEqual(await about(), []);
  await until(() => page.evaluate(() => (localStorage.getItem('accounting:remindersDismissed') || '').includes('birthday')), 'the dismissal');
  await setNow(page, '2026-12-28T09:00:00Z');
  await openTab(page, 'overview');
  assert.deepEqual(await about(), ['Sara Birthday today · turns 26', 'Lea Birthday in 6 days · turns 27']);
  await clickIn(page, '#rem-toggle-birthdays');
  assert.deepEqual(await about(), []);
  await device.close();
});

test('names stay as typed, also when they look like a month', async () => {
  const { device, page } = await openSample({ lang: 'ar', storage: birthdays([person({ name: 'April' })]) });
  await openTab(page, 'overview');
  await until(async () => (await reminders(page)).some((r) => r.startsWith('April ')), 'the reminder');
  assert.ok((await reminders(page)).every((r) => !/Birthday|turns/.test(r)));
  await openTab(page, 'tracker');
  assert.match(await textOf(page, '#birthday-list'), /April/);
  assert.doesNotMatch(await textOf(page, '#birthday-list'), /December|turns|days/);
  await device.close();
});

test('two devices: both additions are kept, and the own birthday exists once', async () => {
  const server = new FakeSupabase();
  const alice = server.addUser('alice@example.test');
  server.seed(alice.id, { entries: [], profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] } });
  const devices = [await openDevice(server), await openDevice(server)];
  const [one, two] = [await login(devices[0], 'alice@example.test'), await login(devices[1], 'alice@example.test')];
  const stored = () => server.value(alice.id, 'birthdays') || [];
  // The window lets go a moment after the server has the birthday, and until then the next button does nothing.
  const windowShut = (page) => until(() => page.evaluate(() => !document.querySelector('#modal-birthday.open')), 'the window to close');
  for (const [page, name, day] of [[one, 'Sara', '5'], [two, 'Omar', '6']]) {
    const before = stored().length;
    await clickIn(page, '#birthday-add');
    await submitForm(page, { 'birthday-name': name, 'birthday-day': day, 'birthday-month': '6' }, 'birthday-save');
    await until(() => stored().length === before + 1, name);
    await windowShut(page);
  }
  assert.deepEqual(stored().map((b) => b.name).sort(), ['Omar', 'Sara']);
  for (const [page, day] of [[one, '7'], [two, '8']]) {
    await clickIn(page, '#birthday-add-mine');
    await submitForm(page, { 'birthday-day': day, 'birthday-month': '6' }, 'birthday-save');
    await until(() => stored().some((b) => b.id === 'me'), 'the own birthday');
  }
  await until(async () => /another device/.test(await textOf(two, '#toast')), 'the second device to be told');
  assert.deepEqual(stored().filter((b) => b.id === 'me').map((b) => b.day), [7]);
  for (const d of devices) await d.close();
});

test('a change that could not be saved is taken back', async () => {
  const server = new FakeSupabase();
  const alice = server.addUser('alice@example.test');
  server.seed(alice.id, { entries: [], birthdays: [person()], profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] } });
  const device = await openDevice(server);
  const page = await login(device, 'alice@example.test');
  server.fail = (r) => r.method !== 'GET' && r.key === 'birthdays' && 'offline';
  await clickIn(page, '#birthday-list .birthday-switch');
  await until(async () => /Could not save/.test(await textOf(page, '#toast')), 'the warning');
  await until(() => page.evaluate(() => document.querySelector('#birthday-list .birthday-switch').checked), 'the switch to go back');
  await clickIn(page, '#birthday-list .birthday-edit');
  await submitForm(page, { 'birthday-name': 'Sarah' }, 'birthday-save');
  await until(async () => (await textOf(page, '#birthday-list')).includes('Sara') && !(await textOf(page, '#birthday-list')).includes('Sarah'), 'the old name');
  assert.equal(await visible(page, 'modal-birthday'), true);
  assert.equal(await page.inputValue('#birthday-name'), 'Sarah');
  server.fail = null;
  // A press while the failed save is still finishing is ignored, so press until it takes.
  await until(async () => { await clickIn(page, '#birthday-save'); return server.value(alice.id, 'birthdays')[0].name === 'Sarah'; }, 'the new name');
  await device.close();
});

test('a backup brings birthdays back, leaving out damaged ones and those already there', async () => {
  const { device, page } = await openSample({ storage: birthdays([person(), me()]) });
  const backup = JSON.parse(await page.evaluate(async () => {
    const parts = [];
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => { parts.push(blob); return create(blob); };
    document.getElementById('btn-export-full-backup').click();
    URL.createObjectURL = create;
    return parts[0].text();
  }));
  assert.deepEqual(backup.data.birthdays, [person(), me()]);
  backup.data.birthdays.push(person({ id: 'p9', name: 'Lea' }), person({ id: 'p10', month: 13 }));
  await page.setInputFiles('#backup-import-input', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await until(() => visible(page, 'modal-import-preview'), 'the preview');
  await clickIn(page, '#import-preview-confirm');
  await until(async () => (await saved(page)).length === 3, 'the restored birthday');
  assert.deepEqual((await saved(page)).map((b) => b.id), ['p1', 'me', 'p9']);
  await device.close();
});

test('the printed calendar shows birthdays', async () => {
  const { device, page } = await openSample({ storage: birthdays([person(), me({ day: 14 })]) });
  await openTab(page, 'report');
  await clickIn(page, '[data-reptype="activity"]');
  await clickIn(page, '#btn-generate');
  await until(async () => (await page.locator('.actcal-print').count()) > 0, 'the report');
  const cells = await page.evaluate(() => [...document.querySelectorAll('.actcal-print td')].filter((td) => /🎂|👑/u.test(td.textContent)).map((td) => td.textContent.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(cells, ['14👑 Birthday', '28🎂 Sara']);
  await device.close();
});

test('reports count the birthdays of their own period', async () => {
  const list = [person(), person({ id: 'p2', name: 'Omar', who: 'friend', day: 29, month: 2, year: null }), person({ id: 'p3', enabled: false }), person({ id: 'p4', day: 5, month: 3, year: 2027 }), me({ day: 14 })];
  const { device, page } = await openSample({ storage: birthdays(list) });
  await openTab(page, 'report');
  const count = async (type, scope, fields = {}) => {
    await clickIn(page, `[data-reptype="${type}"]`);
    await page.evaluate(({ scope, fields }) => {
      const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('rep-scope', scope);
      for (const [id, value] of Object.entries(fields)) set(id, value);
      document.getElementById('btn-generate').click();
    }, { scope, fields });
    return page.evaluate(() => {
      const part = [...document.querySelectorAll('#reportOutput .report-section')].find((s) => s.querySelector('h3').textContent === 'Birthdays');
      return part && [...part.querySelectorAll('.v')].map((v) => Number(v.textContent));
    });
  };
  // Total, family, friends, the user's own.
  assert.deepEqual(await count('financial', 'month', { 'rep-month': '2026-12' }), [2, 1, 0, 1]);
  assert.deepEqual(await count('activity', 'month', { 'rep-month': '2026-02' }), [1, 0, 1, 0], '29 February on the 28th');
  assert.deepEqual(await count('combined', 'month', { 'rep-month': '2026-06' }), [0, 0, 0, 0]);
  for (const type of ['financial', 'activity', 'combined']) {
    assert.deepEqual(await count(type, 'year', { 'rep-year': '2026' }), [3, 1, 1, 1], type);
  }
  assert.deepEqual(await count('financial', 'year', { 'rep-year': '2027' }), [4, 2, 1, 1], 'born that year');
  // The activity summary counts them too: a tile for a month, a row by month for a year.
  await count('activity', 'month', { 'rep-month': '2026-12' });
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#reportOutput .rpt-tile')].find((t) => t.textContent.includes('🎂')).querySelector('.v').textContent), '2');
  await count('combined', 'year', { 'rep-year': '2026' });
  assert.deepEqual(await page.evaluate(() => [...[...document.querySelectorAll('#reportOutput .wide-table tr')].find((r) => r.textContent.includes('🎂')).cells].map((c) => c.textContent)),
    ['🎂 Birthdays', '', '1', '', '', '', '', '', '', '', '', '', '2', '3']);
  await page.evaluate(() => { for (const m of [1, 11]) document.querySelector(`#rep-month-grid input[value="${m}"]`).closest('label').click(); });
  assert.deepEqual(await count('financial', 'multi', { 'rep-multi-year': '2026' }), [3, 1, 1, 1], 'only the chosen months');
  assert.ok(await count('financial', 'all'));
  assert.deepEqual(page.problems, []);
  await device.close();
});
