'use strict';
// The time spent in the current job, worked out from its start date on the Profile page.

const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, submitForm, clickIn, textOf, until } = require('./support/app');

const ALICE = 'alice@example.test';
let jobTime, server, alice;
before(async () => { jobTime = await import('../src/domain/job-time.js'); });
beforeEach(() => { server = new FakeSupabase(); alice = server.addUser(ALICE); });
after(shutdown);

const openProfile = (page) => clickIn(page, '.tab-btn[data-tab="profile"]');
const saveStart = (page, date) => submitForm(page, { 'profile-jobstart': date }, 'btn-jobstart-save');
const shownTime = (page) => page.evaluate(() => document.getElementById('profile-jobtime').hidden ? null : document.getElementById('profile-jobtime-value').textContent);
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:profile')).jobStartDate);

test('years, months and days follow the calendar', () => {
  const between = (from, to) => { const t = jobTime.timeBetween(from, to); return t && [t.years, t.months, t.days]; };
  assert.deepEqual(between('2023-10-21', '2026-12-26'), [3, 2, 5]);
  assert.deepEqual(between('2025-12-26', '2026-12-26'), [1, 0, 0]);
  assert.deepEqual(between('2025-12-27', '2026-12-26'), [0, 11, 29]);
  assert.deepEqual(between('2026-12-26', '2026-12-26'), [0, 0, 0]);
  assert.deepEqual(between('2026-01-31', '2026-02-28'), [0, 1, 0], 'the last day of a shorter month completes it');
  assert.deepEqual(between('2026-01-31', '2026-03-01'), [0, 1, 1]);
  assert.deepEqual(between('2024-02-29', '2025-02-28'), [1, 0, 0]);
  assert.equal(between('2026-12-27', '2026-12-26'), null);
  assert.equal(jobTime.isRealDate('2026-02-30'), false);
  assert.equal(jobTime.isRealDate('<b>'), false);
});

test('the start date is saved, shown after a reload, and can be cleared', async () => {
  const { device, page } = await openSample();
  await openProfile(page);
  assert.equal(await shownTime(page), null, 'nothing is shown before a date is entered');
  await saveStart(page, '2027-01-01');
  assert.equal(await stored(page), undefined, 'a future date is refused');
  await saveStart(page, '2023-10-21');
  await until(async () => (await stored(page)) === '2023-10-21', 'the date to be saved');
  assert.equal(await shownTime(page), '3 years, 2 months, 5 days');

  await page.reload();
  await clickIn(page, '#auth-skip');
  await until(async () => (await shownTime(page)) !== null, 'the time after a reload');
  await openProfile(page);
  assert.equal(await page.inputValue('#profile-jobstart'), '2023-10-21');
  await saveStart(page, '');
  await until(async () => (await stored(page)) === undefined, 'the date to go');
  assert.equal(await shownTime(page), null);
  assert.deepEqual(page.problems, []);
  await device.close();
});

for (const [lang, expected] of [['ar', '3 سنوات، وشهران، و5 أيام'], ['fr', '3 ans, 2 mois et 5 jours']]) {
  test(`the time is worded in the chosen language (${lang})`, async () => {
    const profile = { username: 'T', avatar: '', jobTitle: '', jobTitleHistory: [], jobStartDate: '2023-10-21' };
    const { device, page } = await openSample({ lang, storage: { 'accounting:profile': JSON.stringify(profile) } });
    await openProfile(page);
    assert.equal((await shownTime(page)).replace(/\s/g, ' '), expected); // French uses non-breaking spaces
    await device.close();
  });
}

test('a date saved on one device survives a profile change on another', async () => {
  server.seed(alice.id, { profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] } });
  const [phone, computer] = [await openDevice(server), await openDevice(server)];
  const onPhone = await login(phone, ALICE);
  const onComputer = await login(computer, ALICE);
  await saveStart(onPhone, '2023-10-21');
  await until(() => server.value(alice.id, 'profile').jobStartDate === '2023-10-21', 'the phone to save');
  await submitForm(onComputer, { 'profile-username': 'Alice B' }, 'btn-username-save');
  await until(() => server.value(alice.id, 'profile').username === 'Alice B', 'the computer to save');
  assert.equal(server.value(alice.id, 'profile').jobStartDate, '2023-10-21');
  await until(async () => (await shownTime(onComputer)) !== null, 'the time on the computer');
  assert.equal(await textOf(onComputer, '#sync-notice-text'), '');
  await phone.close();
  await computer.close();
});

test('a full backup holds the date, and restoring fills it in only when it is missing', async () => {
  const profile = (jobStartDate) => ({ 'accounting:profile': JSON.stringify({ username: 'T', avatar: '', jobTitle: '', jobTitleHistory: [], jobStartDate }) });
  const first = await openSample({ storage: profile('2023-10-21') });
  const [download] = await Promise.all([first.page.waitForEvent('download'), clickIn(first.page, '#btn-export-full-backup')]);
  const file = await download.path();
  assert.equal(JSON.parse(require('node:fs').readFileSync(file, 'utf8')).data.profile.jobStartDate, '2023-10-21');

  for (const [before, expected] of [[undefined, '2023-10-21'], ['2020-01-01', '2020-01-01']]) {
    const { device, page } = await openSample({ storage: { ...profile(before), 'accounting:entries': '[]' } });
    await page.setInputFiles('#backup-import-input', { name: 'backup.json', mimeType: 'application/json', buffer: require('node:fs').readFileSync(file) });
    await until(() => page.locator('#modal-import-preview').isVisible(), 'the preview');
    await clickIn(page, '#import-preview-confirm');
    await until(async () => !(await page.locator('#modal-import-preview').isVisible()), 'the restore');
    assert.equal(await stored(page), expected);
    await device.close();
  }
  await first.device.close();
});
