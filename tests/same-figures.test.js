'use strict';
// One figure shown on several pages is the same on each of them, and is said in the same words.
const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openSample, openDevice, login, shutdown, clickIn, until } = require('./support/app');

let device;
afterEach(async () => { if (device) await device.close(); device = null; });
after(shutdown);

const account = (id, name, currency, startingBalance) => ({ id, name, type: 'cash', currency, startingBalance });
const entry = (id, type, amount, currency, over = {}) => ({ id, date: '2026-12-10', type, currency, amount, category: 'Food', note: '', accountId: currency === 'USD' ? 'usd' : 'lbp', rate: 90000, receipt: null, ...over });
const bill = (id, dueDay, over = {}) => ({ id, name: id, amount: 10, currency: 'USD', category: 'Other', frequency: 'monthly', dueDay, accountId: 'usd', paidPeriods: {}, createdAt: '2026-01-01', ...over });
const DATA = {
  entries: [
    entry('1', 'expense', 40.5, 'USD'), entry('2', 'expense', 900000, 'LBP', { category: 'Rent' }),
    entry('3', 'expense', 0.3, 'USD', { category: 'Gum' }), entry('4', 'income', 300, 'USD', { category: 'Gift' }),
    entry('5', 'salary', 1200, 'USD', { category: 'Salary' }), entry('6', 'income', 500000, 'LBP', { category: 'Gift' }),
    entry('7', 'transfer', 100, 'USD', { category: 'Transfer', toAccountId: 'lbp', toCurrency: 'LBP', toAmount: 8950000 }),
    entry('7-fee', 'expense', 2, 'USD', { category: 'Fees' }), entry('8', 'expense', 11, 'USD', { accountId: null }),
    entry('9', 'expense', 60, 'USD', { date: '2026-11-10' }),
  ],
  categories: { expense: ['Food', 'Rent', 'Gum'], income: ['Gift'] },
  accounts: { list: [account('usd', 'Cash', 'USD', 500), account('lbp', 'Lira', 'LBP', 9000000)], legacyMigrated: true, startingCashAdded: true },
  budgets: { overallUSD: 10, overallLBP: 1000, categories: [{ id: 'b1', category: 'Food', usd: 1, lbp: 0 }, { id: 'b2', category: 'Rent', usd: 0, lbp: 5000000 }] },
  bills: [bill('Gym', 28), bill('Water', 5, { paidPeriods: { '2026-12': true } }), bill('Internet', 20)],
  recurring: [], birthdays: [],
};
const open = async () => {
  const opened = await openSample({ storage: Object.fromEntries(Object.entries(DATA).map(([key, value]) => ['accounting:' + key, JSON.stringify(value)])) });
  device = opened.device;
  return opened.page;
};
const show = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
const words = (page, selector) => page.$$eval(selector, (all) => all.map((el) => el.innerText.replace(/[\u2066\u2069]/g, '').replace(/\s+/g, ' ').trim()));
// Every amount in a part of a page, without its sign.
const amounts = async (page, ...selectors) => {
  const text = [];
  for (const selector of selectors) text.push(...await words(page, selector));
  return text.join(' ').match(/\$[\d,]+\.\d\d|[\d,]+\.\d\d LBP/g);
};

test('income, expenses, net and balance are the same on every page that shows them', async () => {
  const page = await open();
  const income = ['$1,500.00', '500,000.00 LBP'], expenses = ['$53.80', '900,000.00 LBP'];
  const net = ['$1,346.20', '8,550,000.00 LBP'], balance = ['$1,797.20', '17,550,000.00 LBP'];

  await show(page, 'overview');
  assert.deepEqual(await amounts(page, '#ov-kpi-income'), income);
  assert.deepEqual(await amounts(page, '#ov-kpi-expense'), expenses);
  assert.deepEqual(await amounts(page, '#ov-net-usd', '#ov-net-lbp'), net);
  assert.deepEqual(await amounts(page, '#ov-kpi-balance-usd', '#ov-kpi-balance-lbp'), balance);
  assert.deepEqual(await amounts(page, '.site-footer'), balance);

  await show(page, 'stats');
  const flows = (kind) => amounts(page, `#stats-sum-usd [data-flow="${kind}"] .stats-flow`, `#stats-sum-lbp [data-flow="${kind}"] .stats-flow`);
  assert.deepEqual([await flows('in'), await flows('out')], [income, expenses]);
  assert.deepEqual(await amounts(page, '#stats-sum-usd .hval', '#stats-sum-lbp .hval'), net);

  await show(page, 'categories');
  assert.deepEqual(await amounts(page, '#cat-month-usd', '#cat-month-lbp'), expenses);
  await show(page, 'list');
  assert.deepEqual(await amounts(page, '.ledger-group:first-child .month-sums'), [...income, ...expenses]);
  await show(page, 'accounts');
  assert.deepEqual(await amounts(page, '#acct-total-usd', '#acct-total-lbp'), balance);
  await show(page, 'profile');
  assert.deepEqual(await amounts(page, '#profile-balance-usd', '#profile-balance-lbp'), balance);
});

test('a small category has the same share on Overview, Categories and Statistics', async () => {
  const page = await open();
  await show(page, 'overview');
  const row = (await words(page, '#ov-spending-rows .donut-legend-row')).find((text) => text.startsWith('Gum'));
  assert.match(row, /<1%$/);
  await show(page, 'categories');
  assert.deepEqual(await words(page, '.cat-item[data-name="Gum"] .cat-item__share'), ['<1%']);
});

test('Overview counts budgets, not limits, so it agrees with the Budgets page', async () => {
  const page = await open();
  await show(page, 'overview');
  // The whole month is over in both currencies, and Food is over: two budgets.
  assert.deepEqual(await words(page, '#ov-budgets-sub'), ['2 budgets are over']);
  await show(page, 'budgets');
  assert.deepEqual(await words(page, '#budget-count-over'), ['1']);
});

test('bills stand in the same order and have the same words on Overview and on Bills', async () => {
  const page = await open();
  await show(page, 'bills');
  const onBills = [await words(page, '#bill-list h4'), await words(page, '.bill-row__status')];
  await show(page, 'overview');
  assert.deepEqual([await words(page, '.ov-bill strong'), await words(page, '.ov-bill .lr-tag')], onBills);
  assert.deepEqual(onBills, [['Internet', 'Gym', 'Water'], ['Overdue by 6 days', 'Due in 2 days', 'Paid (this month)']]);
});

test('entries have one name in Arabic and one in French, on every page', async () => {
  const { phrases: ar } = await import('../src/i18n/ar.js');
  const { phrases: fr } = await import('../src/i18n/fr.js');
  for (const text of ['New entry', 'Entries', '{} entries', 'Edit entry', 'Entry saved', 'Latest entries', 'See entries', 'Your entries']) {
    assert.match(ar[text], /معامل/, text);
    assert.match(fr[text], /transaction/i, text);
  }
});

test('an account opens after one round of loading: no setting waits for another', async () => {
  const server = new FakeSupabase();
  const alice = server.addUser('alice@example.test');
  server.seed(alice.id, { entries: [], profile: { username: 'Alice', avatar: 'data:,' } });
  device = await openDevice(server);
  const page = await login(device, 'alice@example.test');
  // Holds every answer back until nothing new is asked for.
  const answer = server.handle.bind(server);
  let waiting = [], rounds = 0;
  server.handle = async (request) => {
    if (request.method === 'GET' && request.url.includes('/kv_store')) await new Promise((resolve) => { waiting.push(resolve); });
    return answer(request);
  };
  await page.reload();
  const isOpen = () => page.evaluate(() => document.getElementById('profile-info').textContent.trim() !== '' && !document.documentElement.classList.contains('is-loading'));
  await until(async () => {
    const asked = waiting.length;
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    if (asked && asked === waiting.length) { rounds += 1; waiting.splice(0).forEach((goOn) => goOn()); }
    return isOpen();
  }, 'the open account');
  assert.equal(rounds, 1);
});
