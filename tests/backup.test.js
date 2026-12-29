'use strict';
// The full backup and its restore: everything comes back, nothing counts twice,
// older files still work, and what could not be saved is said.

const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const zlib = require('node:zlib');
const { openDevice, openSample, shutdown, login, ready, clickIn, textOf, until, visible } = require('./support/app');
const { FakeSupabase } = require('./support/fake-supabase');

let devices = [];
afterEach(async () => { await Promise.all(devices.map((d) => d.close())); devices = []; });
after(shutdown);

const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const entry = (id, fields) => ({ id, date: '2026-12-10', type: 'expense', currency: 'USD', amount: 10, category: 'Food', note: '', accountId: 'cash-usd', rate: 90000, ...fields });
const cash = (currency, fields) => ({ id: 'cash-' + currency.toLowerCase(), name: 'Cash ' + currency, type: 'cash', currency, startingBalance: 0, ...fields });
// One of everything the site can store.
const FULL = {
  entries: [
    entry('e1', { receipt: { name: 'r.png', type: 'image/png', size: 70, dataUrl: PHOTO } }),
    entry('e2', { currency: 'LBP', amount: 500000, accountId: 'cash-lbp' }),
    entry('e3', { type: 'salary', amount: 1500, category: 'Salary', accountId: 'bank' }),
    entry('e4', { type: 'transfer', amount: 100, category: 'Transfer', accountId: 'bank', toAccountId: 'cash-lbp', toCurrency: 'LBP', toAmount: 9000000 }),
    entry('e5', { recurringId: 'r1', occurrenceDate: '2026-12-10' }),
    entry('e6', { billId: 'b1', billPeriod: '2026-12', amount: 20 }),
    entry('e7', { billId: 'b1', billPeriod: '2026-12', currency: 'LBP', amount: 900000, accountId: 'cash-lbp' }),
    entry('e8', { accountId: null }),
    entry('e9', { type: 'income', category: 'Side job' }),
    entry('e4-fee', { amount: 2.5, category: 'Fees', accountId: 'bank', rate: 89000 }),
  ],
  categories: { expense: ['Food', 'Pets', 'Other'], income: ['Side job', 'Other'] },
  accounts: { legacyMigrated: true, startingCashAdded: true, list: [
    cash('USD', { name: 'Wallet', startingBalance: 120 }), cash('LBP'),
    { id: 'bank', name: 'Bank', type: 'bank', currency: 'USD', startingBalance: 1000 },
    { id: 'card', name: 'Visa', type: 'credit_card', currency: 'USD', startingBalance: -50 },
  ] },
  budgets: { overallUSD: 900, overallLBP: 5, categories: [{ id: 'g1', category: 'Pets', usd: 50, lbp: 0 }] },
  recurring: [
    { id: 'r1', name: 'Gym', type: 'expense', amount: 10, currency: 'USD', category: 'Food', accountId: 'cash-usd', frequency: 'monthly', startDate: '2026-12-10', nextDate: '2090-01-10', endDate: null, active: true },
    { id: 'r2', name: 'Old', type: 'income', amount: 10, currency: 'USD', category: 'Side job', accountId: 'bank', frequency: 'weekly', startDate: '2026-10-10', nextDate: '2026-11-10', endDate: '2026-11-09', active: false },
  ],
  bills: [
    { id: 'b1', name: 'Internet', amount: 30, currency: 'USD', category: 'Food', accountId: 'bank', frequency: 'monthly', dueDay: 5, paidPeriods: { '2026-12': true, '2027-01': true }, createdAt: '2026-11-01' },
    { id: 'b2', name: 'Tax', amount: 5, currency: 'LBP', category: '', frequency: 'yearly', dueDay: 3, dueMonth: 2, paidPeriods: {}, createdAt: '2090-03-01' },
  ],
  activityTypes: [
    { id: 'work', icon: '🏢', name: 'Office', color: '#112233', enabled: true },
    { id: 'holiday', icon: '🎉', name: 'Holiday', color: '#9C4438', enabled: true },
    { id: 'gym', icon: '🏋️', name: 'Gym', color: '#3E6B4F', enabled: false },
    { id: 'x1', icon: '💰', name: 'Payday', color: '#22ff00', enabled: true },
  ],
  activityRecords: {
    '2026-12-01': { activities: ['work', 'x1'], note: 'n' },
    '2026-12-25': { activities: ['holiday'], note: 'mine', holidays: ['Christmas', 'Second one'] },
    '2026-05-01': { activities: ['holiday'], note: 'Labour Day & May' },
  },
  birthdays: [
    { id: 'me', day: 1, month: 2, year: 1990, enabled: true },
    { id: 'p1', name: 'Sara', who: 'family', day: 29, month: 2, year: null, enabled: false },
  ],
  profile: { username: 'Tee', avatar: PHOTO, notifyOptIn: false, jobTitle: 'Lead', jobTitleHistory: [
    { date: '2024-01-01', title: 'Dev', sameJob: false, jobStart: '2023-01-01', endDate: '2024-06-01' },
    { date: '2025-01-01', title: 'Engineer', sameJob: false }, { date: '2026-01-01', title: 'Lead', sameJob: true },
  ] },
  exchangeRateSetting: { rate: 90123 },
  fuelPricesSetting: { octane95: 1500000, octane98: 1600000, diesel: 1400000, gas: 1200000, asOf: '2026-12-20', source: 'manual' },
  appLanguage: { lang: 'fr' },
  reminderPrefs: { enabled: true, bills: false, budgets: true, birthdays: false },
  remindersDismissed: ['bill:b1:2026-12'],
  fuelSourcePref: 'ipt', holidayApiSource: 'calendarific', calendarificApiKey: 'a-secret-key',
};
const PROFILE = { username: 'Tee', avatar: PHOTO, jobTitle: '', jobTitleHistory: [] }; // what a new user has entered

async function open(server, data, localStorage) {
  const email = `user${server.users.size}@example.test`;
  const user = server.addUser(email);
  server.seed(user.id, data);
  const device = await openDevice(server, { localStorage });
  devices.push(device);
  const page = await login(device, email);
  return { page, user, value: (key) => server.value(user.id, key) };
}
async function backupOf(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), clickIn(page, '#btn-export-full-backup')]);
  return JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
}
const fileWith = (data) => ({ schema: 'tda-accounting-backup', version: 2, exportedAt: '2026-12-26T10:00:00Z', data });
async function preview(page, backup) {
  await page.setInputFiles('#backup-import-input', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await until(() => visible(page, 'modal-import-preview'), 'the preview');
  return page.evaluate(() => document.getElementById('import-preview-body').innerText);
}
async function restore(page, backup) {
  const text = await preview(page, backup);
  await clickIn(page, '#import-preview-confirm');
  await until(async () => !(await visible(page, 'modal-import-preview')), 'the restore');
  return text;
}
// Chosen on Settings, kept on the device.
const DISPLAY = { tda_theme: 'time', tda_dark_hours: '00:00-23:59', tda_quickadd_visible: 'hidden' };
const displayOf = (page) => page.evaluate((keys) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])), Object.keys(DISPLAY));
const fuelForm = (page) => page.evaluate(() => ['fuel-95-lbp', 'fuel-gas-lbp', 'fuel-gas-kg-lbp', 'fuel-asof'].map((id) => document.getElementById(id).value));
const sorted = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));

test('a backup brings everything back into a new account', async () => {
  const server = new FakeSupabase();
  const from = await open(server, FULL, DISPLAY);
  const backup = await backupOf(from.page);
  assert.ok(!JSON.stringify(backup).includes('a-secret-key'), 'a key for another service is not in the file');

  const to = await open(server, { profile: PROFILE });
  assert.match(await restore(to.page, backup), /exception: 3 items the site starts with/); // Work, Gym and the unused USD cash account
  for (const key of ['entries', 'budgets', 'recurring', 'bills', 'activityRecords', 'birthdays', 'profile', 'exchangeRateSetting',
    'appLanguage', 'reminderPrefs', 'remindersDismissed', 'fuelSourcePref', 'holidayApiSource']) {
    assert.deepEqual(to.value(key), from.value(key), key);
  }
  const fuel = to.value('fuelPricesSetting');
  for (const [name, own] of Object.entries(FULL.fuelPricesSetting)) assert.equal(fuel[name], own, name);
  assert.deepEqual(sorted(to.value('accounts').list), sorted(FULL.accounts.list));
  for (const type of FULL.activityTypes) assert.deepEqual(to.value('activityTypes').find((t) => t.id === type.id), type);
  for (const kind of ['expense', 'income']) for (const name of FULL.categories[kind]) assert.ok(to.value('categories')[kind].includes(name), name);

  // Every list to choose from has them at once, not only after opening the site again.
  const choices = () => to.page.evaluate(() => ['f-category', 'f-account', 'rec-category', 'rec-account', 'bill-category', 'bill-account']
    .map((id) => [id, [...document.getElementById(id).options].map((o) => o.value)]));
  const lists = new Map(await choices());
  for (const id of ['f-category', 'rec-category', 'bill-category']) assert.ok(lists.get(id).includes('Pets'), id);
  for (const id of ['f-account', 'rec-account', 'bill-account']) assert.ok(lists.get(id).includes('card'), id);
  assert.equal(await textOf(to.page, '#footer-stat-rate'), '1$ = 90,123');

  // The look, its hours and the Add button come along, and the page shows them at once.
  assert.deepEqual(await displayOf(to.page), DISPLAY);
  assert.deepEqual(await to.page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.classList.contains('quick-add-hidden'),
    document.querySelector('[name="setting-theme"]:checked').value, document.getElementById('dark-hours').hidden, document.getElementById('dark-from').value, document.getElementById('dark-to').value,
    document.getElementById('setting-quickadd-toggle').checked]), ['dark', true, 'time', false, '00:00', '23:59', false]);
  assert.deepEqual(await fuelForm(to.page), ['1,500,000', '1,200,000', '120,000', '2026-12-20']);

  // The same file again adds nothing.
  await preview(to.page, backup);
  assert.equal(await to.page.isEnabled('#import-preview-confirm'), false);
  assert.deepEqual([...to.page.problems, ...to.page.consoleErrors], []);
});

test('backups in an older form still restore', async () => {
  const { page, value } = await open(new FakeSupabase(), { profile: PROFILE });
  const text = await restore(page, fileWith({
    // Saved on 26 and 27 December 2026 in Arabic and French, and one record twice.
    entries: [entry('a', { type: 'مصروف' }), entry('b', { type: 'salaire' }), entry('c'), entry('c')],
    bills: [{ id: 'old', name: 'Water', amount: 5, currency: 'USD', dueDay: 3, paidMonths: { '2026-12': true } }],
  }));
  assert.doesNotMatch(text, /damaged/);
  assert.deepEqual(value('entries').map((e) => [e.id, e.type]), [['a', 'expense'], ['b', 'salary'], ['c', 'expense']]);
  assert.deepEqual([value('bills')[0].frequency, value('bills')[0].paidPeriods], ['monthly', { '2026-12': true }]);
  assert.deepEqual(page.problems, []);
});

test('a payment recorded again since is not counted twice', async () => {
  const again = [entry('n1', { recurringId: 'r1', occurrenceDate: '2026-12-10' }), entry('n2', { billId: 'b1', billPeriod: '2026-12', amount: 30 })];
  const { page, value } = await open(new FakeSupabase(), { ...FULL, appLanguage: { lang: 'en' }, entries: again });
  await restore(page, fileWith({ entries: FULL.entries }));
  assert.deepEqual(value('entries').map((e) => e.id).sort(), ['e1', 'e2', 'e3', 'e4', 'e4-fee', 'e8', 'e9', 'n1', 'n2']);
});

test('half of a bill payment that was deleted comes back', async () => {
  const { page, value } = await open(new FakeSupabase(), { ...FULL, appLanguage: { lang: 'en' }, entries: FULL.entries.filter((e) => e.id !== 'e7') });
  await restore(page, fileWith({ entries: FULL.entries }));
  assert.equal(value('entries').length, FULL.entries.length);
});

test('the starting balance of a cash account comes back, also after an entry was added', async () => {
  const data = { profile: PROFILE, entries: [entry('new')], accounts: { legacyMigrated: true, startingCashAdded: true, list: [cash('USD'), cash('LBP', { startingBalance: 7 })] } };
  const { page, value } = await open(new FakeSupabase(), data);
  await restore(page, fileWith({ accounts: [cash('USD', { startingBalance: 120 }), cash('LBP', { startingBalance: 900 })] }));
  // The LBP account was changed here, so it stays.
  assert.deepEqual(sorted(value('accounts').list).map((a) => a.startingBalance), [7, 120]);
  assert.equal(value('entries').length, 1);
});

test('a setting that could not be saved is said, and can be restored again', async () => {
  const server = new FakeSupabase();
  const { page, value } = await open(server, { profile: PROFILE });
  const backup = fileWith({ settings: { exchangeRate: 91000 } });
  server.fail = ({ method, key }) => method !== 'GET' && key === 'exchangeRateSetting' && 'error';
  await restore(page, backup);
  await until(async () => /may not have saved/.test(await textOf(page, '#toast')), 'the message');
  server.fail = null;
  await restore(page, backup);
  assert.deepEqual(value('exchangeRateSetting'), { rate: 91000 });
});

// The text of every file in a .xlsx, which is a zip.
function unzip(data) {
  const files = {};
  let at = data.indexOf('PK\x01\x02', 0, 'latin1');
  while (at !== -1 && data.readUInt32LE(at) === 0x02014b50) {
    const [size, nameLength, extra, comment, start] = [data.readUInt32LE(at + 20), data.readUInt16LE(at + 28), data.readUInt16LE(at + 30), data.readUInt16LE(at + 32), data.readUInt32LE(at + 42)];
    const from = start + 30 + data.readUInt16LE(start + 26) + data.readUInt16LE(start + 28);
    const raw = data.subarray(from, from + size);
    files[data.toString('utf8', at + 46, at + 46 + nameLength)] = (data.readUInt16LE(at + 10) ? zlib.inflateRawSync(raw) : raw).toString('utf8');
    at += 46 + nameLength + extra + comment;
  }
  return files;
}
test('the Excel file has a sheet for everything', async () => {
  const { page } = await open(new FakeSupabase(), { ...FULL, appLanguage: { lang: 'en' } });
  const [file] = await Promise.all([page.waitForEvent('download'), clickIn(page, '#btn-export-excel')]);
  const files = unzip(fs.readFileSync(await file.path()));
  assert.deepEqual([...files['xl/workbook.xml'].matchAll(/<sheet [^>]*?name="([^"]+)"/g)].map((m) => m[1]),
    ['Transactions', 'Categories', 'Accounts', 'Budgets', 'Recurring', 'Bills', 'Calendar', 'Birthdays', 'Jobs']);
  const all = Object.values(files).join('');
  for (const text of ['Internet', '2026-12, 2027-01', 'Office, Payday', 'Christmas, Second one', 'Sara', 'Engineer']) assert.ok(all.includes(text), text);
});

test('the Excel file also downloads from an account with nothing in it', async () => {
  const { page } = await open(new FakeSupabase(), { profile: PROFILE });
  await Promise.all([page.waitForEvent('download'), clickIn(page, '#btn-export-excel')]);
  assert.deepEqual(page.problems, []);
});

for (const lang of ['ar', 'fr']) test(`the preview is translated and fits a phone (${lang})`, async () => {
  const { device, page } = await openSample({ lang, viewport: { width: 320, height: 740 } });
  devices.push(device);
  await preview(page, fileWith({ entries: FULL.entries, activityTypes: FULL.activityTypes, dismissedReminders: ['x'], settings: { fuelLookup: { source: 'ipt' } } }));
  const text = await textOf(page, '#import-preview-body');
  assert.doesNotMatch(text, /[a-z]+ (?:the|you|be|will) |Dismissed/);
  assert.ok(await page.evaluate(() => { const b = document.querySelector('#modal-import-preview .modal-box'); return b.scrollWidth <= b.clientWidth; }));
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${lang}.png` });
});

test('a made-up or damaged file never stops the account from opening', async () => {
  const day = '2026-12-01';
  const bad = {
    categories: { expense: [{ a: 1 }, 5, 'Kept'], income: [null, []] },
    accounts: [{ id: { a: 1 }, name: 'x' }, { id: 'a2', name: { a: 1 }, currency: 'USD' }],
    bills: [{ id: 'b1', name: 'x', createdAt: 5 }, { id: 'b2', name: 'y', paidPeriods: 'x' }],
    recurring: [{ id: 'r1', name: {}, startDate: day, nextDate: '2090-01-01' }],
    activityTypes: [{ id: 't1', name: [] }],
    activityRecords: { [day]: { activities: [{}, null], note: {} } },
    birthdays: [{ id: 'p', day: 1, month: 1, name: { a: 1 } }],
    budgets: { categories: [{ id: 'g', category: {}, usd: 1 }] },
    profile: { username: { a: 1 }, avatar: {}, jobTitle: [], jobTitleHistory: [{ date: day, title: {} }] },
    entries: [entry('bad1', { category: { a: 1 } }), entry('bad2', { note: {} }), entry('bad3', { receipt: 'x' }), entry('bad4', { type: 'transfer', toAmount: '5' }), entry(7, {}), entry('good', {})],
  };
  const server = new FakeSupabase();
  const { user, page } = await open(server, { profile: { ...PROFILE, username: '' } });
  await page.setInputFiles('#backup-import-input', { name: 'b.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schema: 'tda-accounting-backup', version: 2, data: bad })) });
  await until(() => visible(page, 'modal-import-preview'), 'the preview');
  assert.match(await textOf(page, '#import-preview-body'), /14 damaged items in this file can't be restored/);
  await clickIn(page, '#import-preview-confirm');
  await until(() => server.value(user.id, 'categories')?.expense.includes('Kept'), 'what was sound');
  assert.deepEqual(server.value(user.id, 'entries').map((e) => e.id), ['good']);
  await page.reload();
  await ready(page);
  assert.deepEqual(page.problems, []);
});

test('a damaged recurring rule, bill or account is refused instead of making broken records', async () => {
  const rule = (id, fields) => ({ id, name: 'Gym', type: 'expense', amount: 3, currency: 'USD', category: 'Food', accountId: 'cash-usd', frequency: 'monthly', startDate: '2026-12-10', nextDate: '2026-12-10', endDate: null, active: true, ...fields });
  const bill = (id, fields) => ({ id, name: 'Water', amount: 5, currency: 'USD', category: '', frequency: 'monthly', paidPeriods: {}, ...fields });
  const { page, value } = await open(new FakeSupabase(), { profile: PROFILE });
  const text = await restore(page, fileWith({
    recurring: [rule('r1', { amount: null }), rule('r2', { type: undefined }), rule('r3', { currency: 'X' }), rule('r4', { amount: -3 })],
    bills: [bill('b1', { amount: '' }), bill('b2', { createdAt: 'x' }), bill('b3', { name: null }), bill('b4')],
    accounts: [{ id: 'a1', type: 'cash', currency: 'USD' }, { id: 'a2', name: 'Acc', type: 'bank' }],
    birthdays: [{ id: 'p1', name: 'Sara', day: 31, month: 2 }],
    entries: [entry('e1', { category: undefined, amount: 7 })],
  }));
  assert.match(text, /10 damaged items/);
  assert.deepEqual(value('entries').map((e) => [e.id, e.amount, e.category]), [['e1', 7, 'Other']]);
  assert.deepEqual([value('recurring'), value('bills').map((b) => b.id)], [undefined, ['b4']]);
  assert.deepEqual(page.problems, []);
});

test('a payment that waited for money is made once a restore brings it, and only once', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const rent = { id: 'r9', name: 'Rent', type: 'expense', amount: 50, currency: 'USD', category: 'Rent', accountId: 'cash-usd', frequency: 'yearly', startDate: today, nextDate: today, endDate: null, active: true };
  const { page, value } = await open(new FakeSupabase(), { profile: PROFILE, recurring: [rent] });
  const backup = fileWith({ entries: [entry('pay', { type: 'income', amount: 80 })] });
  await restore(page, backup);
  assert.deepEqual(value('entries').map((e) => e.recurringId || e.id).sort(), ['pay', 'r9']);
  assert.ok(value('recurring')[0].nextDate > today);
  await preview(page, backup);
  assert.equal(await page.isEnabled('#import-preview-confirm'), false);
});

test('a transfer fee does not come back after its transfer became an expense', async () => {
  const { page, value } = await open(new FakeSupabase(), { profile: PROFILE, entries: [entry('t1')] });
  await restore(page, fileWith({ entries: [entry('t1', { type: 'transfer', toAccountId: 'cash-lbp', toCurrency: 'LBP', toAmount: 900000 }), entry('t1-fee', { category: 'Fees', amount: 1 }), entry('new')] }));
  assert.deepEqual(value('entries').map((e) => e.id).sort(), ['new', 't1']);
});

test('without an account, everything also comes back on another device', async () => {
  const stored = Object.fromEntries(Object.entries(FULL).map(([key, v]) => ['accounting:' + key, typeof v === 'string' ? v : JSON.stringify(v)]));
  const openLocal = async (localStorage) => {
    const device = await openDevice(new FakeSupabase(), { localStorage });
    devices.push(device);
    const page = await device.newTab();
    await clickIn(page, '#auth-skip');
    await ready(page);
    return { page, value: (key) => page.evaluate((k) => JSON.parse(localStorage.getItem('accounting:' + k)), key) };
  };
  const from = await openLocal(stored);
  const to = await openLocal({ 'accounting:profile': JSON.stringify(PROFILE) });
  await restore(to.page, await backupOf(from.page));
  for (const key of ['entries', 'budgets', 'recurring', 'bills', 'activityRecords', 'birthdays', 'exchangeRateSetting', 'reminderPrefs']) {
    assert.deepEqual(await to.value(key), FULL[key], key);
  }
  assert.deepEqual(sorted((await to.value('accounts')).list), sorted(FULL.accounts.list));
});

test('what was chosen on this device stays, and a made-up look is left out', async () => {
  const mine = { tda_theme: 'light', tda_dark_hours: '20:00-06:00', tda_quickadd_visible: 'shown' };
  const { page } = await open(new FakeSupabase(), { profile: PROFILE }, mine);
  const display = { look: 'dark', darkHours: '01:00-02:00', quickAdd: 'hidden' };
  await preview(page, fileWith({ settings: { display } }));
  assert.equal(await page.isEnabled('#import-preview-confirm'), false);

  const fresh = await open(new FakeSupabase(), { profile: PROFILE });
  assert.deepEqual((await backupOf(fresh.page)).data.settings.display, {}, 'nothing was chosen');
  for (const made of [{ look: 'pink', darkHours: '25:00-07:00', quickAdd: 1 }, { look: ['dark'], darkHours: '07:00-07:00', quickAdd: {} }, 'dark', null]) {
    await preview(fresh.page, fileWith({ settings: { display: made } }));
    assert.equal(await fresh.page.isEnabled('#import-preview-confirm'), false, JSON.stringify(made));
  }
});

test('fuel prices: typed ones come back over older live ones, and a missing one never makes newer prices look old', async () => {
  const live = (asOf, fields) => ({ octane95: 100, octane98: 110, diesel: 90, gas: 1000, asOf, source: 'auto', ...fields });
  const typed = { octane95: 200, octane98: 210, diesel: 190, gas: 2000, asOf: '2026-12-20', source: 'manual' };
  const after = async (here, saved) => {
    const { page, value } = await open(new FakeSupabase(), { profile: PROFILE, fuelPricesSetting: here });
    await preview(page, fileWith({ settings: { fuelPrices: saved } }));
    if (!await page.isEnabled('#import-preview-confirm')) return 'nothing';
    await clickIn(page, '#import-preview-confirm');
    await until(async () => !(await visible(page, 'modal-import-preview')), 'the restore');
    assert.equal((await fuelForm(page))[3], value('fuelPricesSetting').asOf);
    return value('fuelPricesSetting');
  };
  const [older, sameDay, newer, chosen, gap, broken] = await Promise.all([
    after(live('2026-12-18'), typed), after(live('2026-12-20'), typed), after(live('2026-12-24'), typed),
    after({ ...typed, octane95: 5, asOf: '2026-12-01' }, live('2026-12-24')),
    after(live('2026-12-24', { gas: null }), typed),
    after(live('2026-12-18'), { octane95: 1e12, gas: 'x', asOf: 'soon', source: 'auto' }),
  ]);
  assert.deepEqual([older, sameDay], [typed, typed]);
  assert.deepEqual([newer, chosen, broken], ['nothing', 'nothing', 'nothing']);
  assert.deepEqual(gap, live('2026-12-24', { gas: 2000 }));
});
