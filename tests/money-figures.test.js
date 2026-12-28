// Browser tests for the money figures: balances, opening balances, exchange
// rate defaults and bill payments.
//
// Run with the others: npm test (see README.md here).
//
// Every test loads the built site from disk in a fresh browser with made-up data
// in localStorage. All network requests are blocked, so the real database is
// never contacted.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { siteFile } = require('./support/site-files');
const { chromium } = require('playwright');

const SITE = process.env.SITE_DIR || path.resolve(__dirname, '..', 'dist-check');
const ORIGIN = 'http://money-tests.local/';

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

const account = (id, currency, startingBalance, extra = {}) =>
  ({ id, name: `${id} account`, type: 'bank', currency, startingBalance, ...extra });
const entry = (id, type, currency, amount, extra = {}) =>
  ({ id, type, currency, amount, date: '2025-03-10', category: 'Other', note: '', accountId: null, rate: 90000, ...extra });

async function openApp(t, data = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await context.route('**/*', (route) => (route.request().url().startsWith(ORIGIN)
    ? route.fulfill(siteFile(SITE, new URL(route.request().url()).pathname))
    : route.abort()));
  const seed = {
    profile: { username: 'Test Person' },
    entries: data.entries || [],
    accounts: { list: data.accounts || [], legacyMigrated: true, startingCashAdded: true },
    bills: data.bills || [],
    recurring: data.recurring || [],
    exchangeRateSetting: { rate: data.rate || 89500 },
  };
  await page.addInitScript((s) => {
    if (localStorage.getItem('accounting:profile')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem('accounting:' + k, JSON.stringify(v));
  }, seed);
  await page.goto(ORIGIN);
  await enter(page);
  t.after(() => assert.deepEqual(errors, [], 'no uncaught page errors'));
  return page;
}
async function enter(page) {
  await page.click('#auth-skip');
  await page.waitForFunction(() => document.getElementById('footer-stat-rate').textContent.includes('1$ ='));
}
// The nav is a collapsible menu, so click the button directly.
const tab = (page, name) => page.evaluate((n) => document.querySelector(`.tab-btn[data-tab="${n}"]`).click(), name);
const text = async (page, sel) => (await page.locator(sel).textContent()).trim();
const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('accounting:' + k)), key);
const num = (s) => Number(s.replace(/[^0-9.-]/g, ''));

async function overviewBalance(page) {
  await tab(page, 'overview');
  return { usd: num(await text(page, '#ov-kpi-balance-usd')), lbp: num(await text(page, '#ov-kpi-balance-lbp')) };
}
async function accountBalances(page) {
  await tab(page, 'accounts');
  return page.$$eval('#acct-list .acct-item', (rows) => Object.fromEntries(rows.map((r) => [
    r.dataset.id, Number(r.querySelector('.acct-balance').textContent.replace(/[^0-9.-]/g, ''))])));
}
async function addAccount(page, name, balance, currency = 'USD') {
  await tab(page, 'accounts');
  await page.click('#acct-add-toggle');
  await page.fill('#acct-new-name', name);
  await page.selectOption('#acct-new-currency', currency);
  await page.fill('#acct-new-balance', '');
  await page.locator('#acct-new-balance').pressSequentially(balance);
  await page.click('#acct-add-btn');
  await page.waitForFunction((n) => JSON.parse(localStorage.getItem('accounting:accounts')).list.some((a) => a.name === n), name);
}
async function openEntryEditor(page, id) {
  await tab(page, 'list');
  const row = page.locator(`#entry-list [data-id="${id}"], #panel-list .ledger-row[data-id="${id}"]`).first();
  if (await row.locator('.row-edit, .edit-btn').count() === 0) await row.locator('button').first().click();
  await page.locator(`#panel-list [data-id="${id}"] button`, { hasText: 'Edit' }).first().click();
  await page.waitForFunction(() => document.getElementById('btn-add').textContent.includes('Update'));
}

test('overview, footer and profile totals include opening balances and match the accounts', async (t) => {
  const page = await openApp(t, {
    accounts: [account('usd1', 'USD', 1000), account('usd2', 'USD', -200), account('lbp1', 'LBP', 5000000)],
    entries: [
      entry('e1', 'income', 'USD', 300, { accountId: 'usd1' }),
      entry('e2', 'expense', 'USD', 50.25, { accountId: 'usd2' }),
      entry('e3', 'transfer', 'USD', 100, { accountId: 'usd1', toAccountId: 'lbp1', toCurrency: 'LBP', toAmount: 8950000 }),
      entry('e4', 'transfer', 'USD', 40, { accountId: 'usd1', toAccountId: 'usd2', toCurrency: 'USD', toAmount: 40 }),
    ],
  });
  const accts = await accountBalances(page);
  assert.deepEqual(accts, { usd1: 1160, usd2: -210.25, lbp1: 13950000 });
  assert.deepEqual(await overviewBalance(page), { usd: 949.75, lbp: 13950000 });
  assert.equal(num(await text(page, '#footer-stat-net-usd')), 949.75);
  assert.equal(num(await text(page, '#footer-stat-net-lbp')), 13950000);
  await tab(page, 'profile');
  assert.equal(num(await text(page, '#profile-balance-usd')), 949.75);
  assert.equal(num(await text(page, '#profile-balance-lbp')), 13950000);
});

test('the balance is the total of all accounts, and what is left out is shown with a way to link it', async (t) => {
  const page = await openApp(t, {
    accounts: [account('usd1', 'USD', 1000)],
    entries: [
      entry('e1', 'expense', 'USD', 100, { accountId: 'usd1' }),
      entry('e2', 'expense', 'USD', 30),
      entry('e3', 'income', 'USD', 5, { accountId: 'deleted-account' }),
    ],
  });
  assert.deepEqual(await accountBalances(page), { usd1: 900 });
  assert.equal((await overviewBalance(page)).usd, 900);
  assert.match(await text(page, '#ov-kpi-balance-unlinked'), /Not counted: -\$25\.00/);
  assert.equal(num(await text(page, '#footer-stat-net-usd')), 900);
  assert.equal(num(await text(page, '#profile-balance-usd')), 900);

  // The report ends on the same balance, and its rows still add up.
  await tab(page, 'report');
  await page.selectOption('#rep-scope', 'all');
  await page.click('#btn-generate');
  assert.equal(num(await text(page, '#reportOutput .rpt-hero-usd')), 900);
  const rows = await page.$$eval('#reportOutput .rpt-flow tbody tr', (list) => list.map((r) => [r.cells[0].textContent.split(' ·')[0], r.cells[1].textContent]));
  const usd = Object.fromEntries(rows.map(([name, v]) => [name, num(v)]));
  assert.deepEqual([usd['Start of period'], usd['Income & salary'], usd.Expenses, usd['Not in any account'], usd['Change over the period']], [1000, 5, -130, 25, -100]);

  await tab(page, 'overview');
  await page.click('#ov-kpi-balance-unlinked button');
  assert.equal(await page.locator('#link-card').isVisible(), true);
});

test('the no-account note is hidden when every entry belongs to an account', async (t) => {
  const page = await openApp(t, {
    accounts: [account('usd1', 'USD', 10)],
    entries: [entry('e1', 'income', 'USD', 5, { accountId: 'usd1' })],
  });
  await tab(page, 'overview');
  assert.equal(await page.locator('#ov-kpi-balance-unlinked').isVisible(), false);
});

test('adding, editing and deleting an account updates the footer total at once', async (t) => {
  const page = await openApp(t);
  await addAccount(page, 'Main', '750');
  assert.equal(num(await text(page, '#footer-stat-net-usd')), 750);
  await page.click('#acct-list .acct-toggle');
  await page.click('#acct-list .acct-edit');
  await page.fill('#acct-list .acct-edit-balance', '800');
  await page.click('#acct-list .acct-save');
  await page.waitForSelector('#acct-list .acct-toggle');
  assert.equal(num(await text(page, '#footer-stat-net-usd')), 800);
  await addAccount(page, 'Second', '0');
  await page.click('#acct-list .acct-toggle >> nth=0');
  await page.click('#acct-list .acct-del');
  await page.click('#acct-list .acct-del');
  await page.waitForFunction(() => document.querySelectorAll('#acct-list .acct-item').length === 1);
  assert.equal(num(await text(page, '#footer-stat-net-usd')), 0);
});

test('report balances include opening balances, and opening plus change equals closing', async (t) => {
  const page = await openApp(t, {
    accounts: [account('usd1', 'USD', 1000)],
    entries: [
      entry('e1', 'income', 'USD', 300, { accountId: 'usd1', date: '2025-03-10' }),
      entry('e2', 'expense', 'USD', 50, { accountId: 'usd1', date: '2025-05-02' }),
    ],
  });
  await tab(page, 'report');
  await page.selectOption('#rep-scope', 'all');
  await page.click('#btn-generate');
  assert.equal(num(await text(page, '#reportOutput .rpt-hero-usd')), 1250);
  const statement = await page.$$eval('#reportOutput .rpt-flow tbody tr', (rows) => rows.map((r) => r.textContent));
  assert.match(statement.find((r) => r.startsWith('Start of period')), /\$1,000\.00/);
  assert.match(statement.find((r) => r.startsWith('Change over the period')), /\+\$250\.00/);

  await page.selectOption('#rep-scope', 'month');
  await page.fill('#rep-month', '2025-05');
  await page.click('#btn-generate');
  assert.equal(num(await text(page, '#reportOutput .rpt-hero-usd')), 1250);
  // Months before the first entry are still skipped.
  const months = await page.$$eval('#reportOutput .rpt-bal-table .ra-name', (c) => c.map((x) => x.textContent));
  assert.deepEqual(months, ['Mar 2025', 'Apr 2025', 'May 2025']);
});

test('a report shows every account as it was at the end of its period, adding up to the balance', async (t) => {
  const page = await openApp(t, {
    accounts: [account('usd1', 'USD', 1000), account('usd2', 'USD', 0), account('lbp1', 'LBP', 0)],
    entries: [
      entry('e1', 'income', 'USD', 300, { accountId: 'usd1', date: '2025-03-10' }),
      entry('e2', 'transfer', 'USD', 200, { accountId: 'usd1', toAccountId: 'usd2', date: '2025-05-02' }),
      entry('e3', 'expense', 'USD', 50, { accountId: 'usd2', date: '2025-06-01' }),
    ],
  });
  const accounts = () => page.$$eval('#reportOutput .rpt-acc-table tbody tr', (rows) => rows.map((r) => [...r.cells].slice(1).map((c) => Number(c.textContent.replace(/[^\d.-]/g, '')))));
  await tab(page, 'report');
  for (const [month, usd1, usd2, total] of [
    ['2025-04', [1300, 0, 1300], [0, 0, 0], [1300, 0, 1300]],
    ['2025-05', [1300, -200, 1100], [0, 200, 200], [1300, 0, 1300]],
    ['2025-06', [1100, 0, 1100], [200, -50, 150], [1300, -50, 1250]],
  ]) {
    await page.fill('#rep-month', month);
    await page.click('#btn-generate');
    const rows = await accounts();
    assert.deepEqual(rows.slice(0, 3), [usd1, usd2, total], month);
    assert.equal(num(await text(page, '#reportOutput .rpt-hero-usd')), total[2]);
  }
  for (const scope of ['year', 'all']) {
    await page.selectOption('#rep-scope', scope);
    if (scope === 'year') await page.fill('#rep-year', '2025');
    await page.click('#btn-generate');
    assert.deepEqual((await accounts()).slice(0, 3), [[1000, 100, 1100], [0, 150, 150], [1000, 250, 1250]], scope);
  }
  await page.selectOption('#rep-scope', 'month');
  await page.click('[data-reptype="activity"]');
  await page.click('#btn-generate');
  assert.equal(await page.locator('.rpt-acc-table').count(), 0, 'the calendar report has no money');
});

test('the statement on a report adds up, also when a month in between is left out', async (t) => {
  const page = await openApp(t, {
    accounts: [account('usd1', 'USD', 1000), account('lbp1', 'LBP', 0)],
    entries: [
      entry('e1', 'income', 'USD', 300, { accountId: 'usd1', date: '2025-01-10' }),
      entry('e2', 'expense', 'USD', 40, { accountId: 'usd1', date: '2025-02-02' }),
      entry('e3', 'expense', 'USD', 60, { accountId: 'usd1', date: '2025-03-02' }),
      entry('e4', 'transfer', 'USD', 100, { accountId: 'usd1', toAccountId: 'lbp1', toCurrency: 'LBP', toAmount: 8950000, date: '2025-03-05' }),
    ],
  });
  await tab(page, 'report');
  await page.selectOption('#rep-scope', 'multi');
  await page.fill('#rep-multi-year', '2025');
  await page.click('#rep-month-grid .month-chip:nth-child(1)');
  await page.click('#rep-month-grid .month-chip:nth-child(3)');
  await page.click('#btn-generate');
  const rows = await page.$$eval('#reportOutput .rpt-flow:first-of-type tbody tr', (list) => list.slice(0, 8).map((r) => [...r.cells].map((c) => c.textContent)));
  const usd = Object.fromEntries(rows.map((r) => [r[0].split(' ·')[0], num(r[1])]));
  assert.deepEqual(usd, {
    'Start of period': 1000, 'Income & salary': 300, Expenses: -60, Net: 240, 'Transfers & exchanges': -100,
    'Months not selected': -40, 'Change over the period': 100, 'Balance still available': 1100,
  });
  const lbp = rows.map((r) => num(r[2]));
  assert.deepEqual([lbp[4], lbp[6], lbp[7]], [8950000, 8950000, 8950000]);
});

test('editing an old entry keeps the default exchange rate', async (t) => {
  const page = await openApp(t, {
    rate: 89500, accounts: [account('usd1', 'USD', 0)],
    entries: [entry('old', 'expense', 'USD', 20, { accountId: 'usd1', rate: 1500, date: '2019-06-01' })],
  });
  await openEntryEditor(page, 'old');
  assert.equal(await page.inputValue('#f-rate'), '1,500');
  await page.fill('#f-note', 'corrected note');
  await page.click('#btn-add');
  await page.waitForFunction(() => document.getElementById('btn-add').textContent.includes('Add Entry'));
  const [saved] = await stored(page, 'entries');
  assert.equal(saved.note, 'corrected note');
  assert.equal(saved.rate, 1500);
  assert.equal((await stored(page, 'exchangeRateSetting')).rate, 89500);
  assert.equal(await page.inputValue('#f-rate'), '89,500');
  assert.match(await text(page, '#footer-stat-rate'), /89,500/);
});

test('a new entry still makes its rate the default, as before', async (t) => {
  const page = await openApp(t, { rate: 89500, accounts: [account('usd1', 'USD', 10)] });
  await tab(page, 'add');
  await page.fill('#f-amount', '10');
  await page.fill('#f-rate', '91000');
  await page.click('#btn-add');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('accounting:exchangeRateSetting')).rate === 91000);
  assert.equal((await stored(page, 'entries'))[0].rate, 91000);
});

test('a negative opening balance is saved as negative', async (t) => {
  const page = await openApp(t);
  await addAccount(page, 'Card', '-500');
  await addAccount(page, 'Pounds', '-1250000.50', 'LBP');
  const { list } = await stored(page, 'accounts');
  assert.deepEqual(list.map((a) => a.startingBalance), [-500, -1250000.5]);
  assert.deepEqual(await overviewBalance(page), { usd: -500, lbp: -1250000.5 });
  // iPhone's decimal keypad has no minus key.
  assert.notEqual(await page.getAttribute('#acct-new-balance', 'inputmode'), 'decimal');
});

test('renaming an overdrawn account keeps its negative opening balance', async (t) => {
  const page = await openApp(t, { accounts: [account('card', 'USD', -500)] });
  await tab(page, 'accounts');
  await page.click('#acct-list .acct-toggle');
  await page.click('#acct-list .acct-edit');
  assert.equal(await page.inputValue('#acct-list .acct-edit-balance'), '-500');
  await page.fill('#acct-list .acct-edit-name', 'Renamed');
  await page.click('#acct-list .acct-save');
  await page.waitForSelector('#acct-list .acct-toggle');
  const [saved] = (await stored(page, 'accounts')).list;
  assert.deepEqual([saved.name, saved.startingBalance], ['Renamed', -500]);
});

test('ordinary amounts still cannot be negative', async (t) => {
  const page = await openApp(t);
  await tab(page, 'add');
  await page.fill('#f-amount', '');
  await page.locator('#f-amount').pressSequentially('-25');
  assert.equal(await page.inputValue('#f-amount'), '25');
});

const bill = (id, currency, amount, extra = {}) =>
  ({ id, name: `${id} bill`, frequency: 'monthly', dueDay: null, dueMonth: null, currency, amount, category: '', createdAt: '2025-01-01', paidPeriods: {}, ...extra });
async function toggleBill(page, id) {
  await tab(page, 'bills');
  const before = JSON.stringify((await stored(page, 'bills')).find((b) => b.id === id).paidPeriods);
  await page.click(`#bill-list .bill-toggle-btn[data-id="${id}"]`);
  if (await page.isVisible('#modal-pay-bill')) {
    await page.click('#btn-pay-bill');
    await page.waitForSelector('#modal-pay-bill', { state: 'hidden' });
  }
  await page.waitForFunction(([i, b]) => JSON.stringify(JSON.parse(localStorage.getItem('accounting:bills')).find((x) => x.id === i).paidPeriods) !== b, [id, before]);
}

test('paying a bill lowers its account, and marking it unpaid restores it', async (t) => {
  const page = await openApp(t, { accounts: [account('usd1', 'USD', 1000), account('lbp1', 'LBP', 0)] });
  await tab(page, 'bills');
  // Only accounts in the bill's currency can be picked.
  assert.deepEqual(await page.$$eval('#bill-account option', (o) => o.map((x) => x.value)), ['', 'usd1']);
  await page.click('#bill-form-toggle');
  await page.fill('#bill-name', 'Internet');
  await page.fill('#bill-amount', '45');
  await page.selectOption('#bill-account', 'usd1');
  await page.click('#btn-bill-add');
  await page.waitForSelector('#bill-list .bill-row-account');
  const [saved] = await stored(page, 'bills');
  assert.equal(saved.accountId, 'usd1');

  await toggleBill(page, saved.id);
  assert.deepEqual(await accountBalances(page), { usd1: 955, lbp1: 0 });
  assert.equal((await overviewBalance(page)).usd, 955);
  assert.equal(await page.locator('#ov-kpi-balance-unlinked').isVisible(), false);

  await toggleBill(page, saved.id);
  assert.deepEqual(await accountBalances(page), { usd1: 1000, lbp1: 0 });
  assert.equal((await stored(page, 'entries')).length, 0);
});

test('a bill without an account, or with a deleted one, offers the only account in its currency', async (t) => {
  const page = await openApp(t, {
    accounts: [account('usd1', 'USD', 1000)],
    bills: [bill('plain', 'USD', 10), bill('orphan', 'USD', 20, { accountId: 'gone' })],
  });
  await toggleBill(page, 'plain');
  await toggleBill(page, 'orphan');
  assert.deepEqual((await stored(page, 'entries')).map((e) => e.accountId), ['usd1', 'usd1']);
  assert.deepEqual(await accountBalances(page), { usd1: 970 });
  assert.equal((await overviewBalance(page)).usd, 970);
});

test('setting an account on a bill leaves payments already recorded untouched', async (t) => {
  const past = entry('paid', 'expense', 'USD', 10, { billId: 'rent', billPeriod: '2025-03' });
  const page = await openApp(t, {
    accounts: [account('usd1', 'USD', 1000)],
    entries: [past],
    bills: [bill('rent', 'USD', 10, { paidPeriods: { '2025-03': true } })],
  });
  await tab(page, 'bills');
  await page.click('#bill-list .bill-edit-btn');
  await page.selectOption('#bill-account', 'usd1');
  await page.click('#btn-bill-add');
  await page.waitForSelector('#bill-list .bill-row-account');
  assert.deepEqual(await stored(page, 'entries'), [past]);
  assert.deepEqual(await accountBalances(page), { usd1: 1000 });
});

test('opening the app does not change any saved entry, account or bill', async (t) => {
  const data = {
    accounts: [account('usd1', 'USD', -500)],
    entries: [entry('e1', 'expense', 'USD', 10, { rate: undefined })],
    bills: [bill('rent', 'USD', 10)],
  };
  const page = await openApp(t, data);
  for (const name of ['overview', 'accounts', 'bills', 'profile']) await tab(page, name);
  await page.reload();
  await enter(page);
  const plain = JSON.parse(JSON.stringify(data));
  assert.deepEqual((await stored(page, 'accounts')).list, plain.accounts);
  assert.deepEqual(await stored(page, 'entries'), plain.entries);
  assert.deepEqual(await stored(page, 'bills'), plain.bills);
});

const rule = (id, currency, amount, accountId, extra = {}) =>
  ({ id, name: `${id} rule`, type: 'expense', amount, currency, category: 'Other', accountId, frequency: 'yearly', startDate: '2099-01-01', nextDate: '2099-01-01', endDate: null, active: true, ...extra });

test('a recurring rule can only use an account in its own currency', async (t) => {
  const page = await openApp(t, { accounts: [account('usd1', 'USD', 1000), account('lbp1', 'LBP', 500000)] });
  const options = () => page.$$eval('#rec-account option', (o) => o.map((x) => x.value));
  await tab(page, 'recurring');
  assert.deepEqual(await options(), ['', 'usd1']);
  await page.click('#rec-form-toggle');
  await page.selectOption('#rec-account', 'usd1');
  await page.selectOption('#rec-currency', 'LBP');
  assert.deepEqual(await options(), ['', 'lbp1']);
  assert.equal(await page.inputValue('#rec-account'), 'lbp1');
  await page.fill('#rec-name', 'Generator');
  await page.fill('#rec-amount', '200000');
  await page.selectOption('#rec-frequency', 'yearly');
  await page.click('#btn-rec-add');
  await page.waitForSelector('#rec-list .rec-item');
  assert.deepEqual(await accountBalances(page), { usd1: 1000, lbp1: 300000 });
  assert.equal((await overviewBalance(page)).lbp, 300000);

  // Editing the rule shows the account it already has.
  await tab(page, 'recurring');
  await page.click('#rec-list .rec-open');
  await page.click('#rec-list .rec-edit');
  assert.equal(await page.inputValue('#rec-account'), 'lbp1');
});

test('an older rule with a mismatched account is kept, and waits until an account is chosen', async (t) => {
  const old = rule('old', 'USD', 100, 'lbp1', { startDate: '2025-01-01', nextDate: '2026-01-01' });
  const past = entry('p', 'expense', 'USD', 100, { accountId: 'lbp1', recurringId: 'old', occurrenceDate: '2025-01-01', date: '2025-01-01' });
  const page = await openApp(t, { accounts: [account('lbp1', 'LBP', 500000)], entries: [past], recurring: [old] });
  assert.deepEqual(await stored(page, 'entries'), [past]);
  assert.deepEqual(await stored(page, 'recurring'), [old]);
  // Only the entry recorded before still counts against the account.
  assert.deepEqual(await accountBalances(page), { lbp1: 499900 });
  await tab(page, 'recurring');
  assert.equal(await page.locator('#rec-list .rec-mismatch').count(), 1);
  assert.match(await text(page, '#ov-reminders-list'), /waiting for you to choose its account/);

  // Once it has an account, everything that was due is added to it.
  await addAccount(page, 'Dollars', '1000');
  await tab(page, 'recurring');
  await page.click('#rec-list .rec-open');
  await page.click('#rec-list .rec-edit');
  await page.click('#btn-rec-add');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('accounting:entries')).length > 1);
  const usd = (await stored(page, 'accounts')).list[1].id;
  const [, ...added] = await stored(page, 'entries');
  assert.equal(added[0].date, '2026-01-01');
  assert.ok(added.every((e) => e.accountId === usd));
});

test('account names and ids in the bill and recurring screens are shown as text, never run', async (t) => {
  const evil = (w) => `"'><img src=x onerror="(window.__ran=window.__ran||[]).push('${w}')"><b class="injected">`;
  const usd = account(evil('id'), 'USD', evil('balance'), { name: evil('name') });
  const page = await openApp(t, {
    accounts: [usd],
    bills: [bill('b1', 'USD', 10, { accountId: usd.id })],
    recurring: [rule('r1', 'LBP', 10, usd.id)],
  });
  await tab(page, 'accounts');
  await page.click('#acct-list .acct-toggle');
  await page.click('#acct-list .acct-edit');
  await tab(page, 'recurring');
  assert.equal(await page.locator('#rec-list .rec-mismatch').count(), 1);
  await tab(page, 'bills');
  assert.equal(await text(page, '#bill-list .bill-row-account'), 'Paid from ' + usd.name);
  await page.click('#bill-list .bill-edit-btn');
  assert.equal(await page.inputValue('#bill-account'), usd.id);
  await tab(page, 'overview');
  await page.waitForTimeout(100);
  const found = await page.evaluate(() => [window.__ran || [], document.querySelectorAll('.injected, img[src="x"]').length]);
  assert.deepEqual(found, [[], 0]);
});
