'use strict';
// Typing amounts on any keypad, dates that move, and what the page shows after a save that failed.
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, openDevice, login, shutdown, submitForm, clickIn, textOf, until } = require('./support/app');
const { FakeSupabase } = require('./support/fake-supabase');

let device;
afterEach(async () => { if (device) await device.close(); device = null; });
after(shutdown);

const CASH = { id: 'a1', name: 'Cash', type: 'cash', currency: 'USD', startingBalance: 5000 };
const LIRA = { id: 'a3', name: 'Lira', type: 'cash', currency: 'LBP', startingBalance: 9000000 };
const entry = (id, over = {}) => ({ id, date: '2026-12-20', type: 'expense', currency: 'USD', amount: 10, category: 'Food', note: id, accountId: 'a1', rate: 90000, receipt: null, ...over });
const rule = (over = {}) => ({
  id: 'r1', name: 'Gym', type: 'expense', amount: 500, currency: 'USD', category: 'Health', accountId: 'a1',
  frequency: 'monthly', startDate: '2026-08-10', nextDate: '2027-01-10', endDate: null, active: true, ...over,
});
// It is 26 December 2026 in every test.
async function open({ lang, lists = [CASH, LIRA], ...data } = {}) {
  const all = { entries: [], recurring: [], bills: [], birthdays: [], budgets: { overallUSD: 0, overallLBP: 0, categories: [] }, accounts: { list: lists, legacyMigrated: true, startingCashAdded: true }, ...data };
  const opened = await openSample({ lang, storage: Object.fromEntries(Object.entries(all).map(([key, value]) => ['accounting:' + key, JSON.stringify(value)])) });
  device = opened.device;
  return opened.page;
}
const saved = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('accounting:' + k)), key);
const goTo = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
const typed = async (page, selector, keys) => {
  await page.fill(selector, '');
  await page.locator(selector).pressSequentially(keys);
  return page.inputValue(selector);
};
const editRule = (page) => page.evaluate(() => {
  document.querySelector('.rec-item .rec-open')?.click();
  document.querySelector('.rec-item .rec-edit').click();
});

test('a comma typed as the decimal mark is not lost, and Arabic digits are read', async () => {
  let page = await open({ lang: 'fr' });
  await goTo(page, 'add');
  assert.equal(await typed(page, '#f-amount', '1234,5'), '1,234.5');
  await goTo(page, 'accounts');
  await page.click('#acct-add-toggle');
  assert.equal(await typed(page, '#acct-new-balance', '-12,75'), '-12.75');
  await device.close();
  page = await open({ lang: 'ar' });
  await goTo(page, 'add');
  assert.equal(await typed(page, '#f-amount', '١٢٣٤٫٥'), '1,234.5');
  await device.close();
  // In English a comma separates thousands, as before.
  page = await open();
  await goTo(page, 'add');
  assert.equal(await typed(page, '#f-amount', '1,234.5'), '1,234.5');
  // An iPhone keypad in a region with a decimal comma has no point at all.
  await page.evaluate(() => Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' }));
  assert.equal(await typed(page, '#f-amount', '12,5'), '12.5');
});

test('moving the day of a recurring payment skips no month and repeats none', async () => {
  const page = await open({ recurring: [rule()] });
  for (const [start, next] of [
    ['2027-01-05', '2027-01-05'], // earlier in the month that is next
    ['2026-08-20', '2027-01-20'], // the original start date corrected
    ['2026-08-03', '2027-01-03'],
    ['2027-03-01', '2027-03-01'], // not before March
  ]) {
    await editRule(page);
    await submitForm(page, { 'rec-start': start }, 'btn-rec-add');
    await until(async () => (await saved(page, 'recurring'))[0].startDate === start, 'the rule');
    assert.equal((await saved(page, 'recurring'))[0].nextDate, next, `starting ${start}`);
  }
  assert.deepEqual(await saved(page, 'entries'), []);
});

test('an entry being edited keeps its date when midnight passes', async () => {
  const page = await open({ entries: [entry('late', { date: '2026-12-26' })] });
  await goTo(page, 'list');
  await clickIn(page, '.toggle-actions-btn[data-id="late"]');
  await clickIn(page, '.edit-btn[data-id="late"]');
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await until(async () => (await page.inputValue('#rec-start')) === '2026-12-27', 'the new day');
  assert.equal(await page.inputValue('#f-date'), '2026-12-26');
});

test('a page left open into a new year shows the new month, but not where another one was chosen', async () => {
  const page = await open({ entries: [entry('e', { date: '2026-12-26' })] });
  const titles = async () => [await textOf(page, '#cal-title'), await textOf(page, '#actcal-title'), await page.inputValue('#stats-month')];
  const nextDay = async (time) => {
    await page.clock.setFixedTime(new Date(time));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  };
  await goTo(page, 'stats');
  await goTo(page, 'tracker');
  assert.deepEqual(await titles(), ['December 2026', 'December 2026', '2026-12']);
  await nextDay('2027-01-01T10:00:00Z');
  await until(async () => (await textOf(page, '#cal-title')) === 'January 2027', 'the new year');
  assert.deepEqual(await titles(), ['January 2027', 'January 2027', '2027-01']);
  await clickIn(page, '#cal-prev');
  await clickIn(page, '#actcal-prev');
  await nextDay('2027-02-01T10:00:00Z');
  await until(async () => (await page.inputValue('#stats-month')) === '2027-02', 'the next month');
  await page.waitForTimeout(100);
  assert.deepEqual(await titles(), ['December 2026', 'December 2026', '2027-02']);
});

test('selecting text out of a window does not close it, a click beside it does', async () => {
  const page = await open();
  await goTo(page, 'profile');
  await page.click('#btn-username-edit');
  const field = await page.locator('#profile-username').boundingBox();
  await page.mouse.move(field.x + field.width / 2, field.y + field.height / 2);
  await page.mouse.down();
  await page.mouse.move(4, 4, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.isVisible('#profile-username'), true);
  await page.mouse.click(4, 4);
  await page.waitForSelector('#profile-username', { state: 'hidden' });
});

test('the see-through part of a picture becomes white, not black', async () => {
  const page = await open();
  await goTo(page, 'profile');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 20;
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.setInputFiles('#avatar-input', { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await until(async () => (await saved(page, 'profile'))?.avatar?.startsWith('data:image/jpeg'), 'the picture');
  const colour = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const ctx = Object.assign(document.createElement('canvas'), { width: 9, height: 9 }).getContext('2d');
    ctx.drawImage(img, 0, 0);
    return [...ctx.getImageData(4, 4, 1, 1).data];
  }, (await saved(page, 'profile')).avatar);
  assert.deepEqual(colour, [255, 255, 255, 255]);
});

test('a payment waiting for an account goes through when the account is added', async () => {
  const page = await open({ lists: [LIRA], recurring: [rule({ type: 'income', category: 'Business', accountId: null, startDate: '2026-12-10', nextDate: '2026-12-10' })] });
  assert.deepEqual(await saved(page, 'entries'), []);
  await goTo(page, 'accounts');
  await submitForm(page, { 'acct-new-name': 'Wallet', 'acct-new-currency': 'USD', 'acct-new-balance': '0' }, 'acct-add-btn');
  await until(async () => (await saved(page, 'entries')).length === 1, 'the waiting payment');
});

test('fuel prices and email news that could not be saved go back to what is saved', async () => {
  const server = new FakeSupabase();
  const alice = server.addUser('alice@example.test');
  server.seed(alice.id, {
    entries: [], recurring: [], accounts: { list: [CASH, LIRA], legacyMigrated: true, startingCashAdded: true },
    fuelPricesSetting: { octane95: 1500000, asOf: '2026-12-20', source: 'manual' },
    profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
  });
  device = await openDevice(server);
  const page = await login(device, 'alice@example.test');
  server.fail = (r) => r.method !== 'GET' && 'offline';
  await submitForm(page, { 'fuel-95-lbp': '1,700,000' }, 'fuel-save-btn');
  await until(async () => (await textOf(page, '#fuel-save-status')) === 'Could not save', 'the message');
  assert.match(await textOf(page, '#ov-kpi-fuel95'), /1,500,000/);
  assert.equal(await page.inputValue('#fuel-95-lbp'), '1,700,000');
  await clickIn(page, '#btn-notify-optin');
  await until(async () => (await textOf(page, '#toast')).includes('Could not save profile'), 'the message');
  assert.equal(await page.isChecked('#btn-notify-optin'), false);
});

test('weeks on the Statistics chart start on Monday, as on the calendars', async () => {
  const page = await open({ entries: [entry('sun', { date: '2026-12-20' }), entry('mon', { date: '2026-12-21' })] });
  await goTo(page, 'stats');
  await clickIn(page, '#stats-scope-toggle [data-scope="month"]');
  await clickIn(page, '#stats-trend-toggle [data-gran="weekly"]');
  const names = await page.evaluate(() => [...document.querySelectorAll('#stats-trend-usd .bar-col')].map((c) => c.getAttribute('aria-label')));
  assert.deepEqual(names, ['Dec 14 – Dec 20', 'Dec 21 – Dec 27']);
});

test('holidays from a file stay in the window when they could not be saved', async () => {
  const server = new FakeSupabase();
  const alice = server.addUser('alice@example.test');
  server.seed(alice.id, {
    entries: [], accounts: { list: [CASH, LIRA], legacyMigrated: true, startingCashAdded: true },
    profile: { username: 'Alice', avatar: 'data:,', jobTitle: '', jobTitleHistory: [] },
  });
  device = await openDevice(server);
  const page = await login(device, 'alice@example.test');
  const file = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20260501\r\nSUMMARY:Labour Day\r\nEND:VEVENT\r\nEND:VCALENDAR';
  await page.setInputFiles('#holiday-ics-file', { name: 'h.ics', mimeType: 'text/calendar', buffer: Buffer.from(file) });
  await page.waitForSelector('#modal-holiday-ics-preview', { state: 'visible' });
  server.fail = (r) => r.method !== 'GET' && 'offline';
  await clickIn(page, '#ics-preview-confirm');
  await until(async () => (await textOf(page, '#holiday-ics-status')).includes('Could not save'), 'the message');
  assert.equal(await page.inputValue('#ics-preview-list .icsprev-name'), 'Labour Day');
  server.fail = null;
  await clickIn(page, '#ics-preview-confirm');
  await page.waitForSelector('#modal-holiday-ics-preview', { state: 'hidden' });
  assert.ok(server.value(alice.id, 'activityRecords')['2026-05-01']);
});
