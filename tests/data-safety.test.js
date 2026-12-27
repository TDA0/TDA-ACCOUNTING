'use strict';
const { test, describe, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const {
  openDevice, shutdown, visible, submitLogin, ready, login, submitForm, clickIn, textOf, until, pause,
} = require('./support/app');

const ALICE = 'alice@example.test';
const BOB = 'bob@example.test';
const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TODAY = local(new Date());

const entry = (id, over = {}) => ({
  id, date: '2026-03-04', type: 'expense', currency: 'USD', amount: 10, category: 'Food', note: id, accountId: 'acc1', rate: 90000, receipt: null, ...over,
});
const bill = (id, over = {}) => ({
  id, name: id, frequency: 'monthly', dueDay: 5, dueMonth: null, currency: 'USD', amount: 30, category: 'Rent', createdAt: '2026-01-01', paidPeriods: {}, ...over,
});
const ledger = (over = {}) => ({
  entries: [entry('e1'), entry('e2', { amount: 20 })],
  categories: { expense: ['Food', 'Rent'], income: ['Business'] },
  accounts: { list: [{ id: 'acc1', name: 'Wallet', type: 'cash', currency: 'USD', startingBalance: 5000 }], legacyMigrated: true, startingCashAdded: true },
  budgets: { overallUSD: 500, overallLBP: 0, categories: [{ id: 'b1', category: 'Food', usd: 100, lbp: 0 }] },
  recurring: [], bills: [bill('Office rent')],
  profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
  activityTypes: [{ id: 'work', icon: 'W', name: 'Work', color: '#111111', enabled: true }, { id: 'holiday', icon: 'H', name: 'Holiday', color: '#222222', enabled: true }],
  activityRecords: { '2026-03-04': { activities: ['work'], note: 'kept' } },
  ...over,
});
const dueRule = {
  id: 'r1', name: 'Internet', type: 'expense', amount: 40, currency: 'USD', category: 'Rent', accountId: 'acc1',
  frequency: 'monthly', startDate: TODAY, nextDate: TODAY, endDate: null, active: true,
};
const ids = (list) => list.map((x) => x.id).sort();

let server, alice, devices;
const device = async (options) => { const d = await openDevice(server, options); devices.push(d); return d; };
beforeEach(() => { server = new FakeSupabase(); alice = server.addUser(ALICE); devices = []; });
afterEach(async () => { for (const d of devices) await d.close(); });
after(shutdown);

const addEntry = (page, amount, note) => submitForm(page, { 'f-amount': String(amount), 'f-note': note }, 'btn-add');
const payBill = async (page) => { await clickIn(page, '.bill-toggle-btn'); await clickIn(page, '#btn-pay-bill'); };
async function openEntry(page, id) {
  await clickIn(page, `#panel-list .toggle-actions-btn[data-id="${id}"], .toggle-actions-btn[data-id="${id}"]`);
  await clickIn(page, `.edit-btn[data-id="${id}"]`);
}
const notes = (userId) => server.value(userId, 'entries').map((e) => e.note).sort();
const localItem = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('accounting:' + k)), key);

describe('a failed load never triggers a save', () => {
  // Startup writes on its own when it sees old data to migrate or a recurring
  // payment that is due, so both are present here.
  const risky = () => ledger({
    accounts: { list: [], legacyMigrated: false },
    entries: [entry('e1', { accountId: null }), entry('e2', { accountId: null })],
    recurring: [{ ...dueRule, type: 'income' }],
  });
  for (const key of ['entries', 'accounts', 'recurring', 'categories', 'activityTypes', 'activityRecords', 'profile', 'bills', 'budgets', 'birthdays']) {
    test(`${key} cannot be read`, async () => {
      server.seed(alice.id, risky());
      const before = server.snapshot(alice.id);
      server.fail = (r) => r.method === 'GET' && r.key === key && 'error';
      const page = await (await device()).newTab();
      await submitLogin(page, ALICE);
      await page.waitForSelector('#load-error-screen', { state: 'visible' }).catch(() => {});
      assert.deepEqual(server.snapshot(alice.id), before, 'the saved data must be untouched');
      assert.equal(await visible(page, 'load-error-screen'), true, 'the user must be told');

      server.fail = null;
      await page.click('#load-error-retry');
      await ready(page);
      assert.equal(await visible(page, 'load-error-screen'), false);
      assert.equal(server.value(alice.id, 'entries').length, 3, 'both old entries plus the one that was due');
      assert.deepEqual(server.value(alice.id, 'categories'), { expense: ['Food', 'Rent'], income: ['Business'] });
      assert.deepEqual(page.problems, []);
    });
  }

  test('no connection at all, then a manual save is attempted', async () => {
    server.seed(alice.id, ledger());
    const before = server.snapshot(alice.id);
    server.fail = (r) => r.method === 'GET' && 'offline';
    const page = await (await device()).newTab();
    await submitLogin(page, ALICE);
    await page.waitForSelector('#load-error-screen', { state: 'visible' }).catch(() => {});
    await addEntry(page, 99, 'typed too early');
    await pause(300);
    assert.deepEqual(server.snapshot(alice.id), before);
  });

  test('a brief failure recovers without bothering the user', async () => {
    server.seed(alice.id, ledger());
    let failures = 1;
    server.fail = (r) => r.method === 'GET' && r.key === 'entries' && failures-- > 0 && 'error';
    const page = await login(await device(), ALICE);
    await addEntry(page, 3, 'after');
    await until(() => notes(alice.id).includes('after'), 'the new entry');
    assert.deepEqual(notes(alice.id), ['after', 'e1', 'e2']);
  });

  test('unreadable data on this device is left alone', async () => {
    const page = await (await device({ localStorage: { 'accounting:entries': '[{"id":"e1", cut off' } })).newTab();
    await page.click('#auth-skip');
    await page.waitForSelector('#load-error-screen', { state: 'visible' }).catch(() => {});
    await addEntry(page, 5, 'new');
    await pause(200);
    assert.equal(await page.evaluate(() => localStorage.getItem('accounting:entries')), '[{"id":"e1", cut off');
  });

  test('an account with nothing saved yet still gets its defaults', async () => {
    const page = await (await device()).newTab();
    await submitLogin(page, ALICE);
    await ready(page);
    assert.ok(server.value(alice.id, 'categories').expense.includes('Food'));
    assert.equal(await page.locator('#modal-onboarding').evaluate((el) => el.classList.contains('open')), true);
  });

  test('a recurring payment is not marked as done when its entry could not be saved', async () => {
    server.seed(alice.id, ledger({ recurring: [dueRule] }));
    server.fail = (r) => r.method !== 'GET' && r.key === 'entries' && 'error';
    const page = await login(await device(), ALICE);
    assert.equal(server.value(alice.id, 'recurring')[0].nextDate, TODAY);
    server.fail = null;
    await page.reload();
    await ready(page);
    assert.equal(server.value(alice.id, 'entries').filter((e) => e.recurringId === 'r1').length, 1);
  });
});

describe("one user's data never reaches another", () => {
  let bob;
  beforeEach(() => {
    bob = server.addUser(BOB);
    server.seed(alice.id, ledger({ categories: { expense: ['Alice only'], income: ['Alice income'] } }));
    server.seed(bob.id, { profile: { username: 'Bob', avatar: 'data:,' }, accounts: { list: [{ id: 'cash-usd', name: 'Cash USD', type: 'cash', currency: 'USD', startingBalance: 100 }], legacyMigrated: true } });
  });
  const kickOut = async (page) => {
    // The client only gives a session up once its token has expired as well.
    await until(() => Date.now() > server.lastTokenExpiry + 100, 'the token to expire');
    server.revokeSessions(alice.id);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForSelector('#auth-screen', { state: 'visible' });
  };

  test('the next person to log in after a forced sign-out', async () => {
    server.tokenLifetime = 2;
    const page = await login(await device(), ALICE);
    assert.match(await textOf(page, '#bill-list'), /Office rent/);
    // fuelPricesSetting is left out: the page refreshes it by itself in the background.
    const aliceData = () => ({ ...server.snapshot(alice.id), fuelPricesSetting: undefined });
    const before = aliceData();
    await kickOut(page);
    assert.doesNotMatch(await textOf(page, 'body'), /Office rent/, 'nothing of Alice stays in the page');

    await submitLogin(page, BOB);
    await ready(page);
    assert.doesNotMatch(await textOf(page, '#bill-list'), /Office rent/);
    assert.ok(!server.value(bob.id, 'categories').expense.includes('Alice only'));
    await addEntry(page, 7, "Bob's");
    await until(() => server.value(bob.id, 'entries'), "Bob's entry");
    assert.deepEqual(notes(bob.id), ["Bob's"]);
    for (const key of Object.keys(before)) assert.deepEqual(aliceData()[key], before[key], key);
    assert.deepEqual(Object.keys(aliceData()), Object.keys(before));
  });

  const holdEntries = () => {
    let release;
    const held = new Promise((r) => { release = r; });
    server.beforeWrite = async ({ key }) => { if (key === 'entries') await held; };
    return release;
  };
  const deviceKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('accounting:')));

  test('signing out waits for a save that is still running', async () => {
    const page = await login(await device(), ALICE);
    const release = holdEntries();
    await payBill(page); // saves entries, then bills
    await clickIn(page, '#btn-signout');
    await pause(200);
    release();
    await page.waitForSelector('#auth-screen', { state: 'visible' });
    assert.equal(server.value(alice.id, 'entries').length, 3);
    assert.deepEqual(Object.values(server.value(alice.id, 'bills')[0].paidPeriods), [true]);
    assert.deepEqual(await deviceKeys(page), []);
  });

  test('a save cut off by a sign-out elsewhere does not land on the device', async () => {
    const d = await device();
    const page = await login(d, ALICE);
    const second = await d.newTab();
    await ready(second);
    const release = holdEntries();
    await payBill(page);
    await clickIn(second, '#btn-signout');
    await page.waitForSelector('#auth-screen', { state: 'visible' });
    release();
    await pause(300);
    assert.deepEqual(await deviceKeys(page), []);
  });

  test('another tab switching to a different account', async () => {
    const d = await device();
    const first = await login(d, ALICE);
    const second = await d.newTab();
    await ready(second);
    await second.evaluate(() => document.getElementById('btn-signout').click());
    await second.waitForSelector('#auth-screen', { state: 'visible' });
    await submitLogin(second, BOB);
    await ready(second);
    await until(async () => !/Office rent/.test(await textOf(first, 'body').catch(() => 'Office rent')), "the first tab to drop Alice's data");
    assert.ok(!server.value(bob.id, 'categories').expense.includes('Alice only'));
  });

  test('using the site without an account and then signing up', async () => {
    const page = await (await device({ localStorage: {
      'accounting:categories': JSON.stringify({ expense: ['Device only'], income: ['X'] }),
      'accounting:profile': JSON.stringify({ username: 'Device', avatar: 'data:,' }),
      'accounting:bills': JSON.stringify([bill('Device bill')]),
    } })).newTab();
    await page.click('#auth-skip');
    await ready(page);
    await clickIn(page, '#btn-goto-signup');
    await submitLogin(page, 'carol@example.test');
    await until(() => server.users.has('carol@example.test'), 'the sign-up');
    const carol = server.users.get('carol@example.test');
    await until(() => server.value(carol.id, 'categories'), "Carol's defaults");
    await ready(page);
    assert.ok(!server.value(carol.id, 'categories').expense.includes('Device only'));
    assert.doesNotMatch(await textOf(page, '#bill-list'), /Device bill/);
    assert.equal((await localItem(page, 'bills')).length, 1, 'the copy on the device is still there');
  });

  test('an admin returning from a user account gets their own account back', async () => {
    const admin = server.addUser('admin@example.test');
    server.seed(admin.id, ledger({ bills: [bill('Admin bill')] }));
    const s = server.session(admin);
    const page = await login(await device(), ALICE);
    await page.evaluate((flag) => sessionStorage.setItem('tda_impersonation', JSON.stringify(flag)),
      { access_token: s.access_token, refresh_token: s.refresh_token, adminEmail: admin.email, targetId: alice.id, targetEmail: ALICE });
    await page.reload();
    await ready(page);
    await clickIn(page, '#imp-return');
    await until(async () => /Admin bill/.test(await textOf(page, 'body').catch(() => '')), "the admin's own ledger");
    assert.doesNotMatch(await textOf(page, '#bill-list'), /Office rent/);
  });
});

describe('a second device cannot silently overwrite changes', () => {
  const twoDevices = async (data = ledger()) => {
    server.seed(alice.id, data);
    return [await login(await device(), ALICE), await login(await device(), ALICE)];
  };
  const saved = (key, check, what) => until(() => check(server.value(alice.id, key)), what);

  test('entries added on both are all kept, and shown', async () => {
    const [a, b] = await twoDevices();
    await addEntry(a, 1, 'from A');
    await saved('entries', (l) => l.length === 3, "A's entry");
    await addEntry(b, 2, 'from B');
    await saved('entries', (l) => l.length === 4, "B's entry");
    assert.deepEqual(notes(alice.id), ['e1', 'e2', 'from A', 'from B']);
    await until(async () => /from A/.test(await textOf(b, 'body')), "A's entry to appear on B");
    assert.equal(await visible(b, 'sync-notice'), false, 'nothing was lost, so nothing to report');
  });

  test('a deletion on one device is not undone by the other', async () => {
    const [a, b] = await twoDevices();
    await clickIn(a, '.toggle-actions-btn[data-id="e1"]');
    await clickIn(a, '.del-btn[data-id="e1"]');
    await clickIn(a, '.del-btn[data-id="e1"]'); // confirms
    await saved('entries', (l) => l.length === 1, 'the deletion');
    await addEntry(b, 2, 'from B');
    await saved('entries', (l) => l.some((e) => e.note === 'from B'), "B's entry");
    assert.deepEqual(notes(alice.id), ['e2', 'from B']);
  });

  test('the same entry edited on both: the second save is refused, then can be repeated', async () => {
    const [a, b] = await twoDevices();
    await openEntry(a, 'e1');
    await openEntry(b, 'e1');
    await submitForm(a, { 'f-amount': '111' }, 'btn-add');
    await saved('entries', (l) => l.find((e) => e.id === 'e1').amount === 111, "A's edit");
    await submitForm(b, { 'f-amount': '222' }, 'btn-add');
    await b.waitForSelector('#sync-notice', { state: 'visible' }).catch(() => {});
    assert.equal(server.value(alice.id, 'entries').find((e) => e.id === 'e1').amount, 111);
    assert.equal(await visible(b, 'sync-notice'), true);
    assert.equal(await b.inputValue('#f-amount'), '222', 'what was typed is still in the form');
    await clickIn(b, '#btn-add');
    await saved('entries', (l) => l.find((e) => e.id === 'e1').amount === 222, "B's deliberate second save");
    assert.equal(server.value(alice.id, 'entries').length, 2);
  });

  const withLira = { list: [...ledger().accounts.list, { id: 'lira', name: 'Lira', type: 'cash', currency: 'LBP', startingBalance: 1000000 }], legacyMigrated: true, startingCashAdded: true };
  test('amount changed on one device and currency on the other is a conflict, not a mix', async () => {
    const [a, b] = await twoDevices(ledger({ accounts: withLira }));
    await openEntry(a, 'e1');
    await openEntry(b, 'e1');
    await submitForm(a, { 'f-amount': '900' }, 'btn-add');
    await saved('entries', (l) => l.find((e) => e.id === 'e1').amount === 900, "A's edit");
    await submitForm(b, { 'f-account': 'lira' }, 'btn-add');
    await b.waitForSelector('#sync-notice', { state: 'visible' });
    const e1 = server.value(alice.id, 'entries').find((e) => e.id === 'e1');
    assert.deepEqual([e1.amount, e1.currency], [900, 'USD']);
  });

  test('an entry deleted on one device while being edited on the other', async () => {
    const [a, b] = await twoDevices();
    await openEntry(b, 'e1');
    await clickIn(a, '.toggle-actions-btn[data-id="e1"]');
    await clickIn(a, '.del-btn[data-id="e1"]');
    await clickIn(a, '.del-btn[data-id="e1"]');
    await saved('entries', (l) => l.length === 1, 'the deletion');
    await submitForm(b, { 'f-amount': '55' }, 'btn-add');
    await b.waitForSelector('#sync-notice', { state: 'visible' }).catch(() => {});
    assert.deepEqual(ids(server.value(alice.id, 'entries')), ['e2']);
    await clickIn(b, '#btn-add'); // saving again keeps it, as a new entry
    await saved('entries', (l) => l.some((e) => e.amount === 55), 'the edit saved as a new entry');
  });

  test('different parts of a bill changed on each device are combined', async () => {
    const [a, b] = await twoDevices();
    await payBill(a);
    await saved('bills', (l) => Object.values(l[0].paidPeriods).includes(true), 'the payment');
    await clickIn(b, '.bill-edit-btn');
    await submitForm(b, { 'bill-name': 'New office' }, 'btn-bill-add');
    await saved('bills', (l) => l[0].name === 'New office', 'the rename');
    assert.deepEqual(Object.values(server.value(alice.id, 'bills')[0].paidPeriods), [true]);
  });

  test('a bill marked paid on both devices is only charged once', async () => {
    const [a, b] = await twoDevices();
    await payBill(a);
    await saved('bills', (l) => Object.values(l[0].paidPeriods).includes(true), 'the first payment');
    const writes = server.writes.length;
    await payBill(b);
    await until(async () => /Mark unpaid/.test(await textOf(b, '#bill-list')), 'B to show it as paid');
    await pause(200);
    assert.equal(server.value(alice.id, 'entries').filter((e) => e.billId === 'Office rent').length, 1);
    assert.ok(server.writes.length >= writes);
  });

  test('both devices starting up when a recurring payment is due', async () => {
    server.seed(alice.id, ledger({ recurring: [dueRule] }));
    let waiting = 0, release;
    const both = new Promise((r) => { release = r; });
    server.beforeWrite = async ({ key }) => { if (key === 'entries') { if (++waiting === 2) release(); await both; } };
    const [d1, d2] = [await device(), await device()];
    const [a, b] = [await d1.newTab(), await d2.newTab()];
    await submitLogin(a, ALICE);
    await submitLogin(b, ALICE);
    await Promise.all([ready(a), ready(b)]);
    assert.equal(server.value(alice.id, 'entries').filter((e) => e.recurringId === 'r1').length, 1);
    assert.equal(server.value(alice.id, 'entries').length, 3);
  });

  test('both devices moving old entries into a first account', async () => {
    server.seed(alice.id, ledger({ accounts: { list: [], legacyMigrated: false }, entries: [entry('e1', { accountId: null }), entry('e2', { accountId: null })] }));
    let waiting = 0, release;
    const both = new Promise((r) => { release = r; });
    server.beforeWrite = async ({ key }) => { if (key === 'entries') { if (++waiting === 2) release(); await both; } };
    const [a, b] = [await (await device()).newTab(), await (await device()).newTab()];
    await submitLogin(a, ALICE);
    await submitLogin(b, ALICE);
    await Promise.all([ready(a), ready(b)]);
    const { list } = server.value(alice.id, 'accounts');
    assert.deepEqual(list.map((x) => x.name), ['Cash USD', 'Cash LBP'], 'one of each, not one per device');
    assert.deepEqual(server.value(alice.id, 'entries').map((e) => e.accountId), [list[0].id, list[0].id]);
  });

  test('categories, accounts and activity types from both are kept', async () => {
    const [a, b] = await twoDevices();
    for (const [page, tag] of [[a, 'A'], [b, 'B']]) {
      await submitForm(page, { 'cat-new-expense': 'Cat ' + tag }, 'cat-add-expense');
      await saved('categories', (c) => c.expense.includes('Cat ' + tag), 'category ' + tag);
      await submitForm(page, { 'acct-new-name': 'Bank ' + tag }, 'acct-add-btn');
      await saved('accounts', (c) => c.list.some((x) => x.name === 'Bank ' + tag), 'account ' + tag);
      await submitForm(page, { 'acttype-name': 'Act ' + tag }, 'acttype-add');
      await saved('activityTypes', (c) => c.some((x) => x.name === 'Act ' + tag), 'activity ' + tag);
    }
    assert.deepEqual(server.value(alice.id, 'categories').expense, ['Food', 'Rent', 'Cat A', 'Cat B']);
    assert.deepEqual(server.value(alice.id, 'accounts').list.map((x) => x.name), ['Wallet', 'Bank A', 'Bank B']);
    assert.equal(server.value(alice.id, 'activityTypes').length, 4);
  });

  test('several quick saves in a row while the other device has changed things', async () => {
    const [a, b] = await twoDevices(ledger({
      entries: [entry('e1'), entry('e2'), entry('Phone', { billId: 'Phone', billPeriod: TODAY.slice(0, 7) })],
      bills: [bill('Office rent'), bill('Phone', { paidPeriods: { [TODAY.slice(0, 7)]: true } })],
    }));
    await addEntry(a, 1, 'from A');
    await saved('entries', (l) => l.length === 4, "A's entry");
    // A bill paid, one marked unpaid and an entry, all saving the entries list at once.
    await b.evaluate(() => {
      for (const id of ['Office rent', 'Phone']) document.querySelector(`#bill-list .bill-toggle-btn[data-id="${id}"]`).click();
      document.getElementById('btn-pay-bill').click();
      document.getElementById('f-amount').value = '4';
      document.getElementById('f-note').value = 'typed';
      document.getElementById('btn-add').click();
    });
    await saved('entries', (l) => l.some((e) => e.note === 'typed') && l.some((e) => e.billId === 'Office rent') && !l.some((e) => e.id === 'Phone'), 'all three');
    await pause(200);
    assert.deepEqual(notes(alice.id), ['Office rent', 'e1', 'e2', 'from A', 'typed']);
    assert.equal(await visible(b, 'sync-notice'), false);
  });

  test('two tabs without an account', async () => {
    const seed = Object.fromEntries(Object.entries(ledger()).map(([k, v]) => ['accounting:' + k, JSON.stringify(v)]));
    const d = await device({ localStorage: seed });
    const open = async () => { const p = await d.newTab(); await p.click('#auth-skip'); await ready(p); return p; };
    const [a, b] = [await open(), await open()];
    await addEntry(a, 1, 'tab A');
    await until(async () => (await localItem(a, 'entries')).length === 3, "tab A's entry");
    await addEntry(b, 2, 'tab B');
    await until(async () => (await localItem(b, 'entries')).some((e) => e.note === 'tab B'), "tab B's entry");
    assert.deepEqual((await localItem(b, 'entries')).map((e) => e.note).sort(), ['e1', 'e2', 'tab A', 'tab B']);
  });
});

test('settings stored as plain text survive a reload', async () => {
  server.seed(alice.id, ledger());
  const page = await login(await device(), ALICE);
  const choice = await page.evaluate(() => {
    const el = document.getElementById('fuel-source-pref');
    el.value = [...el.options].map((o) => o.value).find((v) => v !== 'auto');
    el.dispatchEvent(new Event('change'));
    return el.value;
  });
  await until(() => server.value(alice.id, 'fuelSourcePref') === choice, 'the setting to be saved');
  await page.reload();
  await ready(page);
  assert.equal(await page.inputValue('#fuel-source-pref'), choice);
});
