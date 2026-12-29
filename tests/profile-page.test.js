'use strict';
// The layout of the Profile page: the green card, the line of jobs and the cards for details and account.

const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, clickIn, textOf, until } = require('./support/app');
const layoutProblems = require('./support/layout-check');

const ALICE = 'alice.with.a.long.name@example.test';
const JOBS = [
  { date: '2016-01-01', title: 'Clerk' },
  { date: '2020-01-01', title: 'Manager of household maintenance', sameJob: false },
  { date: '2022-01-01', title: 'Director', sameJob: false },
];
let server, alice;
beforeEach(() => {
  server = new FakeSupabase();
  alice = server.addUser(ALICE);
  server.seed(alice.id, { profile: { username: 'Alice', avatar: 'data:,', jobTitle: '', jobTitleHistory: JOBS } });
});
after(shutdown);

const openProfile = (page) => clickIn(page, '.tab-btn[data-tab="profile"]');
const withJobs = (jobTitleHistory) => ({ 'accounting:profile': JSON.stringify({ username: 'T', avatar: '', jobTitle: '', jobTitleHistory }) });
const bars = (page) => page.evaluate(() => [...document.querySelectorAll('.job-row .fill')].map((bar) => parseFloat(bar.style.width)));

test('each job has a bar as long as its time beside the longest job', async () => {
  const { device, page } = await openSample({ storage: withJobs([
    { date: '2010-12-26', title: 'Clerk' }, { date: '2018-12-26', title: 'Manager', sameJob: false }, { date: '2022-12-26', title: 'Director', sameJob: false },
  ]) });
  await openProfile(page);
  await page.click('#btn-jobs-toggle');
  assert.deepEqual(await bars(page), [50, 50, 100], 'newest first: 4, 4 and 8 years');
  await device.close();

  const alone = await openSample({ storage: withJobs([{ date: '2020-01-01', title: 'Clerk' }]) });
  await openProfile(alone.page);
  assert.deepEqual(await bars(alone.page), [], 'one job has nothing to be compared with');
  await alone.device.close();
});

test('details and account show what they did before, and every row works', async () => {
  const device = await openDevice(server, { motion: false });
  const page = await login(device, ALICE);
  await openProfile(page);
  const details = await page.locator('#profile-info').innerText();
  for (const words of ['Email', ALICE, 'Member since', 'Total entries', 'Sync', 'Cloud (Supabase)']) assert.ok(details.includes(words), words);
  assert.doesNotMatch(details, /Admin/);
  assert.match(await textOf(page, '#btn-signout'), /On all your devices/);
  await page.click('#btn-change-password');
  assert.equal(await page.locator('.modal-overlay.open').count(), 1);
  await page.keyboard.press('Escape');
  await page.click('#profile-account-actions [data-goto="settings"]');
  assert.equal(await page.locator('#panel-settings').isVisible(), true);
  await openProfile(page);
  await page.click('#btn-signout');
  await page.waitForSelector('#auth-email', { state: 'visible' });
  assert.deepEqual(page.problems, []);
  await device.close();
});

// Each way gets a page of its own: a browser opens no second file window while the first one is still open.
for (const [way, press] of [
  ['pressing the photo', (page) => page.click('.profile-photo__pick')],
  ['a key on the photo', (page) => page.press('#avatar-input', 'Enter')],
]) {
  test(`${way} chooses a new one`, async () => {
    const { device, page } = await openSample();
    await openProfile(page);
    assert.equal(await page.getAttribute('#avatar-input', 'aria-label'), 'Change photo');
    const chooser = page.waitForEvent('filechooser');
    await press(page);
    await chooser;
    await device.close();
  });
}

test('the copy button shows a check mark for a moment', async () => {
  const device = await openDevice(server, { motion: false });
  const page = await login(device, ALICE);
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } }); });
  await openProfile(page);
  const done = () => page.evaluate(() => document.getElementById('btn-copy-user-id').classList.contains('is-done'));
  await page.click('#btn-copy-user-id');
  await until(done, 'the check mark');
  await until(async () => !(await done()), 'the copy sign');
  await device.close();
});

test('the photo ring is whole once the page has arrived', async () => {
  const { device, page } = await openSample({ motion: true });
  await openProfile(page);
  const ring = () => page.evaluate(() => {
    const el = document.querySelector('.profile-photo__pick');
    return [getComputedStyle(el, '::before').getPropertyValue('--drawn'), el.getAnimations({ subtree: true }).length];
  });
  await until(async () => (await ring())[1] === 0, 'the movement to rest');
  assert.equal((await ring())[0], '360deg');
  await device.close();
});

for (const [lang, width] of [['en', 320], ['en', 360], ['fr', 360], ['ar', 360], ['fr', 700], ['en', 820], ['ar', 1000], ['fr', 1200], ['en', 1440], ['en', 1920]]) {
  test(`nothing is cut off or overlaps, with large amounts and the jobs open (${lang}, ${width}px)`, async () => {
    const { device, page } = await openSample({ lang, large: true, viewport: { width, height: 800 }, storage: withJobs(JOBS) });
    await openProfile(page);
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    await page.click('#btn-jobs-toggle');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    assert.deepEqual(page.problems, []);
    await device.close();
  });
}

test('a remainder of rounding far below a cent does not make the balance look negative', async () => {
  const entry = (id, type, amount) => ({ id, date: '2026-12-20', type, currency: 'USD', amount, category: 'Food', note: '', accountId: 'a', rate: 90000, receipt: null });
  for (const [last, negative] of [[0.3, false], [0.31, true]]) {
    const { device, page } = await openSample({ storage: {
      'accounting:entries': JSON.stringify([entry('1', 'expense', 0.1), entry('2', 'expense', 0.2), entry('3', 'income', 0.3), entry('4', 'income', 0.3), entry('5', 'expense', last)]),
      'accounting:accounts': JSON.stringify({ list: [{ id: 'a', name: 'Cash', type: 'cash', currency: 'USD', startingBalance: 0 }], legacyMigrated: true, startingCashAdded: true }),
      'accounting:recurring': '[]', 'accounting:bills': '[]',
    } });
    await openProfile(page);
    assert.equal(await page.evaluate(() => document.getElementById('profile-balance-card').classList.contains('is-negative')), negative);
    await device.close();
  }
});
