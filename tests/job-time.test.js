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

const openProfile = async (page) => {
  await clickIn(page, '.tab-btn[data-tab="profile"]');
  await page.click('#btn-jobs-toggle');
};
const jobError = (page) => textOf(page, '#job-error');
const titleError = (page) => textOf(page, '#job-title-error');
const withJobs = (jobTitleHistory, more) => ({ 'accounting:profile': JSON.stringify({ username: 'T', avatar: '', jobTitle: '', jobTitleHistory, ...more }) });
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:profile')));
// The jobs as shown: [title, time, is it the current one], newest first.
const shown = (page) => page.evaluate(() => [...document.querySelectorAll('.job-row')].map((row) =>
  [row.querySelector('.job-name span').textContent, row.querySelector('.job-time')?.textContent ?? null, !!row.querySelector('.sync-badge')]));
const toastText = (page) => textOf(page, '#toast');
const dialogOpen = (page) => page.locator('#modal-job').isVisible();
async function saveJob(page, fields) {
  for (const [id, value] of Object.entries(fields)) await page.fill('#' + id, value);
  await page.click('#btn-job-save');
}
const saved = (page) => until(async () => !(await dialogOpen(page)), 'the job to be saved');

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

test('jobs are worked out from what is already saved', () => {
  const read = (history, start) => jobTime.readJobs(history, start, '2026-12-26').map((j) => [j.title, j.start, j.end, j.isCurrent]);
  const e = (date, title, more) => ({ date, title, ...more });
  const [clerk, manager, designer] = [e('2015-03-01', 'Clerk'), e('2019-06-01', 'Manager'), e('2023-10-21', 'Designer')];
  assert.deepEqual(read([clerk, manager, designer]), [['Clerk', '2015-03-01', '2019-06-01', false], ['Manager', '2019-06-01', '2023-10-21', false], ['Designer', '2023-10-21', '2026-12-26', true]]);
  assert.deepEqual(read([{ ...clerk, endDate: '2018-01-01' }, manager])[0], ['Clerk', '2015-03-01', '2018-01-01', false]);
  assert.deepEqual(read([clerk, e('2026-12-26', 'Designer')], '2023-10-21'), [['Clerk', '2015-03-01', '2023-10-21', false], ['Designer', '2023-10-21', '2026-12-26', true]],
    'a title saved late still counts from the job start date');
  assert.deepEqual(read([clerk, designer, e('2025-01-01', 'Lead')], '2023-10-21')[1], ['Lead', '2023-10-21', '2026-12-26', true], 'a promotion does not restart the time');
  assert.deepEqual(read([designer, e('2026-12-01', 'Designer'), e('2026-12-26', 'Designer')]), [['Designer', '2023-10-21', '2026-12-26', true]], 'the same title saved again is one job');
  assert.deepEqual(read([e('1900-01-01', 'Designer'), e('2026-12-26', 'Designer')], '2023-10-21'), [['Designer', '2023-10-21', '2026-12-26', true]]);
  assert.deepEqual(read([e('1900-01-01', 'Clerk'), manager])[0], ['Clerk', null, '2019-06-01', false], 'an unknown start stays unknown');
  assert.deepEqual(read([manager, e('2027-02-01', 'Lead')]), [['Manager', '2019-06-01', '2026-12-26', true], ['Lead', '2027-02-01', null, false]], 'a job that has not started');
  assert.equal(jobTime.readJobs([e('<b>', 'x'), e('2019-06-01', 'y', { endDate: 'x' })], undefined, '2026-12-26').some((j) => j.time), false, 'damaged dates give no time');
  assert.deepEqual(read([], '2023-10-21'), []);
});

test('saving a job keeps every title a report showed for the other jobs', () => {
  const titleOn = (history, day) => (history.findLast((h) => h.date <= day) || history[0]).title;
  const cases = [
    [[{ date: '2015-03-01', title: 'Clerk' }, { date: '2025-05-01', title: 'Designer' }, { date: '2026-01-01', title: 'Lead' }], '2023-10-21'],
    [[{ date: '1900-01-01', title: 'Designer' }, { date: '2026-12-26', title: 'Designer' }], '2023-10-21'],
    [[{ date: '2015-03-01', title: 'Clerk', endDate: '2016-01-01' }, { date: '2019-06-01', title: 'Clerk' }], undefined],
  ];
  for (const [history, start] of cases) {
    const jobs = jobTime.readJobs(history, start, '2026-12-26');
    const entries = jobTime.jobEntries(jobs);
    for (let year = 2010; year <= 2026; year++) for (const day of ['-01-15', '-07-15']) assert.equal(titleOn(entries, year + day), titleOn(history, year + day));
    const show = (list) => list.map((j) => [j.title, j.start, j.end, j.isCurrent]);
    assert.deepEqual(show(jobTime.readJobs(entries, undefined, '2026-12-26')), show(jobs), 'and reads back as the same jobs');
  }
});

test('opening the page changes nothing that is saved', async () => {
  const { device, page } = await openSample({ storage: withJobs([{ date: '2015-03-01', title: 'Clerk' }, { date: '2026-12-26', title: 'Designer' }], { jobStartDate: '2023-10-21' }) });
  const before = await stored(page);
  await openProfile(page);
  assert.deepEqual(await shown(page), [['Designer', '3 years, 2 months, 5 days', true], ['Clerk', '8 years, 7 months, 20 days', false]]);
  assert.equal(await textOf(page, '#profile-job-title'), 'Designer');
  assert.equal(await textOf(page, '#profile-job-time'), '3 years, 2 months, 5 days');
  assert.deepEqual(await stored(page), before);
  await device.close();
});

test('adding a job ends the one before it, and an older job goes in its place', async () => {
  const { device, page } = await openSample({ storage: withJobs([]) });
  await openProfile(page);
  assert.equal(await page.locator('#profile-current-job').isVisible(), false);
  await page.click('#btn-job-add');
  await saveJob(page, { 'job-title': 'Manager' });
  assert.equal(await jobError(page), 'Enter the start date', 'today is never filled in');
  await saveJob(page, { 'job-start': '2027-01-01' });
  assert.equal(await jobError(page), 'The start date cannot be in the future');
  await saveJob(page, { 'job-start': '2019-06-01' });
  await saved(page);
  await page.click('#btn-job-add');
  await saveJob(page, { 'job-title': 'Designer', 'job-start': '2023-10-21' });
  await saved(page);
  await page.click('#btn-job-add');
  await saveJob(page, { 'job-title': 'Clerk', 'job-start': '2015-03-01', 'job-end': '2014-01-01' });
  assert.equal(await jobError(page), 'The end date is before the start date');
  await saveJob(page, { 'job-end': '2018-03-01' });
  await saved(page);
  assert.deepEqual(await shown(page), [['Designer', '3 years, 2 months, 5 days', true], ['Manager', '4 years, 4 months, 20 days', false], ['Clerk', '3 years', false]]);
  assert.deepEqual((await stored(page)).jobTitleHistory.map((h) => [h.date, h.title, h.endDate]),
    [['2015-03-01', 'Clerk', '2018-03-01'], ['2019-06-01', 'Manager', undefined], ['2023-10-21', 'Designer', undefined]]);
  assert.equal((await stored(page)).jobTitle, 'Designer');
  await page.click('#btn-job-add');
  await saveJob(page, { 'job-title': 'Other', 'job-start': '2023-10-21' });
  assert.match(await jobError(page), /overlaps “Designer”/);
  await page.click('#btn-job-cancel');

  await page.locator('.job-edit').first().click();
  await page.click('#btn-job-delete');
  await page.click('#confirm-ok');
  await saved(page);
  assert.deepEqual((await shown(page))[0].filter((v, i) => i !== 1), ['Manager', true], 'the job before it is the current one again');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a title change keeps the time in the job running, also after the next job', async () => {
  const { device, page } = await openSample({ storage: withJobs([{ date: '2023-10-21', title: 'Designer' }]) });
  await openProfile(page);
  await page.click('.job-change-title-btn');
  const titleOpen = page.locator('#modal-job-title');
  await page.click('#btn-job-title-save');
  assert.equal(await titleError(page), 'Enter the new title');
  await page.fill('#job-new-title', 'Designer');
  await page.click('#btn-job-title-save');
  assert.equal(await titleError(page), 'This is already your title');
  await page.fill('#job-new-title', 'Lead');
  await page.click('#btn-job-title-save');
  assert.equal(await titleError(page), 'Enter the day the new title began');
  await page.fill('#job-new-title-date', '2020-01-01');
  await page.press('#job-new-title', 'Enter');
  assert.match(await titleError(page), /Choose a day after Oct 21, 2023/);
  await page.fill('#job-new-title-date', '2025-01-01');
  await page.press('#job-new-title', 'Enter');
  await until(async () => !(await titleOpen.isVisible()), 'the title to be saved');
  assert.deepEqual(await shown(page), [['Lead', '3 years, 2 months, 5 days', true]]);
  assert.match(await textOf(page, '.job-earlier'), /Designer/);
  await page.click('#btn-job-add');
  await saveJob(page, { 'job-title': 'Director', 'job-start': '2026-10-21' });
  await saved(page);
  assert.deepEqual(await shown(page), [['Director', '2 months, 5 days', true], ['Lead', '3 years', false]]);
  await device.close();
});

test('the jobs stay hidden until the button is pressed', async () => {
  const { device, page } = await openSample({ storage: withJobs([{ date: '2019-06-01', title: 'Manager' }, { date: '2023-10-21', title: 'Designer' }]) });
  const body = page.locator('#jobs-body'), toggle = page.locator('#btn-jobs-toggle');
  await clickIn(page, '.tab-btn[data-tab="profile"]');
  assert.equal(await body.isVisible(), false);
  assert.equal(await page.locator('#profile-current-job').isVisible(), true, 'the current job stays in view');
  assert.equal(await textOf(page, '#job-count'), '2 jobs');
  await toggle.click();
  assert.equal(await body.isVisible(), true);
  assert.deepEqual([await toggle.innerText(), await toggle.getAttribute('aria-expanded')], ['Hide jobs', 'true']);
  await page.click('#btn-job-add');
  await saveJob(page, { 'job-title': 'Clerk', 'job-start': '2015-03-01' });
  await saved(page);
  assert.equal(await body.isVisible(), true, 'saving does not close the list');
  await toggle.click();
  assert.equal(await body.isVisible(), false);
  await toggle.click();
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  await clickIn(page, '.tab-btn[data-tab="profile"]');
  assert.equal(await body.isVisible(), false, 'closed again on the next visit');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the window says what saving will do, and a job cannot be moved past another', async () => {
  const { device, page } = await openSample({ storage: withJobs([{ date: '2019-06-01', title: 'Manager' }, { date: '2023-10-21', title: 'Designer' }]) });
  await openProfile(page);
  await page.click('#btn-job-add');
  await page.fill('#job-title', 'Director');
  await page.fill('#job-start', '2026-10-21');
  assert.equal((await page.locator('#job-preview').innerText()).replace(/\n+/g, ' | '), 'Time in this job: 2 months, 5 days | “Designer” ends on Oct 21, 2026.');
  await page.click('#btn-job-cancel');
  assert.equal((await shown(page)).length, 2, 'cancel saves nothing');
  await page.locator('.job-edit').last().click();
  await saveJob(page, { 'job-start': '2024-01-01' });
  assert.match(await jobError(page), /“Designer” started on Oct 21, 2023. Choose an earlier start date/);
  assert.equal(await page.getAttribute('#job-start', 'aria-invalid'), 'true');
  await page.fill('#job-start', '2018-06-01');
  assert.equal(await page.locator('#job-error').isVisible(), false);
  await page.click('#btn-job-save');
  await saved(page);
  assert.deepEqual((await shown(page)).map((job) => job[0]), ['Designer', 'Manager']);
  await device.close();
});

test('an end date ends the current job', async () => {
  const { device, page } = await openSample({ storage: withJobs([{ date: '2023-10-21', title: 'Designer' }]) });
  await openProfile(page);
  await page.click('.job-edit');
  await saveJob(page, { 'job-end': '2025-10-21' });
  await saved(page);
  assert.deepEqual(await shown(page), [['Designer', '2 years', false]]);
  assert.equal(await page.locator('#profile-current-job').isVisible(), false);
  await device.close();
});

for (const [lang, expected] of [['ar', '3 سنوات، وشهران، و5 أيام'], ['fr', '3 ans, 2 mois et 5 jours']]) {
  test(`the jobs and their dialog are in the chosen language (${lang})`, async () => {
    const { device, page } = await openSample({ lang, storage: withJobs([{ date: '1900-01-01', title: '7' }, { date: '2019-06-01', title: '8' }, { date: '2023-10-21', title: '9' }, { date: '2025-01-01', title: '10', sameJob: true }]) });
    await openProfile(page);
    assert.equal((await textOf(page, '#profile-job-time')).replace(/\s/g, ' '), expected); // French uses non-breaking spaces
    // Every wording is looked up in the dictionary, so none may be left as written in the code.
    const words = async () => (await page.locator('#jobs-card').innerText()) + ' ' + (await page.locator('#modal-job').innerText());
    await page.click('.job-change-title-btn');
    const newTitle = await page.locator('#modal-job-title').innerText();
    await page.click('#btn-job-title-cancel');
    await page.locator('.job-edit').first().click();
    const editing = newTitle + await words();
    await page.click('#btn-job-cancel');
    await page.click('#btn-job-add');
    assert.doesNotMatch(editing + await words(), /\b(job|title|start|end|before|current|today|save|cancel|delete|remove|changed|edit|not|leave|the)\b/i);
    await device.close();
  });
}

test('a job saved on one device survives a profile change on another', async () => {
  server.seed(alice.id, { profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] } });
  const [phone, computer] = [await openDevice(server), await openDevice(server)];
  const onPhone = await login(phone, ALICE);
  const onComputer = await login(computer, ALICE);
  await openProfile(onPhone);
  await onPhone.click('#btn-job-add');
  await saveJob(onPhone, { 'job-title': 'Designer', 'job-start': '2023-10-21' });
  await until(() => server.value(alice.id, 'profile').jobTitle === 'Designer', 'the phone to save');
  await submitForm(onComputer, { 'profile-username': 'Alice B' }, 'btn-username-save');
  await until(() => server.value(alice.id, 'profile').username === 'Alice B', 'the computer to save');
  assert.deepEqual(server.value(alice.id, 'profile').jobTitleHistory, [{ date: '2023-10-21', title: 'Designer', sameJob: false }]);
  await until(async () => (await shown(onComputer)).length === 1, 'the job on the computer');
  assert.equal(await textOf(onComputer, '#sync-notice-text'), '');
  await phone.close();
  await computer.close();
});

test('a job that could not be saved is not shown as saved, and stays in the dialog', async () => {
  server.seed(alice.id, { profile: { username: 'Alice', avatar: 'data:,', jobTitle: '', jobTitleHistory: [{ date: '2019-06-01', title: 'Manager' }], jobStartDate: '2019-01-01' } });
  const device = await openDevice(server);
  const page = await login(device, ALICE);
  await openProfile(page);
  const before = server.value(alice.id, 'profile');
  server.fail = (r) => r.method !== 'GET' && r.key === 'profile' && 'error';
  await page.click('#btn-job-add');
  await saveJob(page, { 'job-title': 'Designer', 'job-start': '2023-10-21' });
  await until(async () => /Could not save/.test(await toastText(page)), 'the message');
  assert.equal(await dialogOpen(page), true);
  assert.deepEqual((await shown(page)).map((job) => job[0]), ['Manager']);
  assert.deepEqual(server.value(alice.id, 'profile'), before);
  server.fail = null;
  await page.click('#btn-job-save');
  await saved(page);
  assert.deepEqual((await shown(page)).map((job) => job[0]), ['Designer', 'Manager']);
  await device.close();
});

test('full backups: old ones still restore, and a corrected start date is not undone', async () => {
  const backup = (profile) => Buffer.from(JSON.stringify({ schema: 'tda-accounting-backup', app: 'TDA Accounting', exportedAt: '2026-12-01T00:00:00Z', version: 1, data: { profile } }));
  const old = { username: 'T', jobTitle: 'Designer', jobTitleHistory: [{ date: '2015-03-01', title: 'Clerk' }, { date: '2024-01-01', title: 'Designer' }], jobStartDate: '2023-10-21' };
  for (const [here, expected] of [
    [[], [['Designer', '3 years, 2 months, 5 days', true], ['Clerk', '8 years, 7 months, 20 days', false]]],
    [[{ date: '2022-12-26', title: 'Designer', sameJob: false }], [['Designer', '4 years', true], ['Clerk', '7 years, 9 months, 25 days', false]]],
  ]) {
    const { device, page } = await openSample({ storage: withJobs(here) });
    await page.setInputFiles('#backup-import-input', { name: 'backup.json', mimeType: 'application/json', buffer: backup(old) });
    await until(() => page.locator('#modal-import-preview').isVisible(), 'the preview');
    await clickIn(page, '#import-preview-confirm');
    await until(async () => !(await page.locator('#modal-import-preview').isVisible()), 'the restore');
    assert.deepEqual(await shown(page), expected);
    await device.close();
  }
});

test('a report shows the jobs of its own period, with the time in each by then', async () => {
  const history = [{ date: '1900-01-01', title: 'Helper' }, { date: '2015-03-01', title: 'Clerk', endDate: '2018-03-01' }, { date: '2019-06-01', title: 'Manager' },
    { date: '2023-10-21', title: 'Designer', sameJob: false }, { date: '2025-01-01', title: 'Lead', sameJob: true }];
  const { device, page } = await openSample({ storage: withJobs(history) });
  await clickIn(page, '.tab-btn[data-tab="report"]');
  const jobs = (type, scope, fields = {}) => page.evaluate(({ type, scope, fields }) => {
    const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    document.querySelector(`[data-reptype="${type}"]`).click();
    set('rep-scope', scope);
    for (const [id, value] of Object.entries(fields)) set(id, value);
    document.getElementById('btn-generate').click();
    const part = [...document.querySelectorAll('#reportOutput .report-section')].find((s) => s.querySelector('h3').textContent === 'Jobs');
    return part ? [part.querySelector('.rpt-note').textContent, ...[...part.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.trim()))] : null;
  }, { type, scope, fields });
  const month = (m, type = 'financial') => jobs(type, 'month', { 'rep-month': m });
  const now = 'Time in each job up to Dec 26, 2026.';
  const lead = ['Lead', 'Oct 21, 2023', 'Still in this job', '3 years, 2 months, 5 days'];
  for (const type of ['financial', 'activity', 'combined']) assert.deepEqual(await month('2026-12', type), [now, lead], type);
  assert.deepEqual(await month('2024-10'), ['Time in each job up to Oct 31, 2024.', ['Designer', 'Oct 21, 2023', 'Still in this job', '1 year, 10 days']], 'the title and time of back then');
  assert.deepEqual((await month('2023-10')).slice(1), [['Manager', 'Jun 1, 2019', 'Oct 21, 2023', '4 years, 4 months, 20 days'], ['Designer', 'Oct 21, 2023', 'Still in this job', '10 days']], 'a change of job');
  assert.deepEqual((await month('2018-03')).slice(1), [['Clerk', 'Mar 1, 2015', 'Mar 1, 2018', '3 years']]);
  assert.equal(await month('2018-04'), null, 'between two jobs');
  assert.equal(await month('2027-02'), null, 'a month still to come');
  assert.deepEqual((await month('2010-01')).slice(1), [['Helper', 'Start date not set', 'Still in this job', '—']]);
  assert.deepEqual((await jobs('financial', 'year', { 'rep-year': '2019' }))[1], ['Manager', 'Jun 1, 2019', 'Still in this job', '6 months, 30 days']);
  assert.equal((await jobs('financial', 'all')).length, 5);
  assert.deepEqual(page.problems, []);
  await device.close();
});
