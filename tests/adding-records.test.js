'use strict';
// Adding a record must store it exactly once: also when a save fails and is
// tried again, when the reply gets lost, and when the button is pressed twice.
const { test, describe, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, shutdown, visible, login, submitForm, clickIn, textOf, until, pause } = require('./support/app');

const ALICE = 'alice@example.test';
const ledger = () => ({
  entries: [], recurring: [], bills: [],
  categories: { expense: ['Food', 'Other'], income: ['Business'] },
  accounts: {
    list: [
      { id: 'bank', name: 'Bank', type: 'bank', currency: 'USD', startingBalance: 100 },
      { id: 'cash', name: 'Cash', type: 'cash', currency: 'USD', startingBalance: 0 },
    ],
    legacyMigrated: true, startingCashAdded: true,
  },
  budgets: { overallUSD: 0, overallLBP: 0, categories: [] },
  activityTypes: [{ id: 'holiday', icon: 'H', name: 'Holiday', color: '#222222', enabled: true }],
  profile: { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] },
});

let server, alice, page, devices;
beforeEach(async () => {
  server = new FakeSupabase();
  alice = server.addUser(ALICE);
  server.seed(alice.id, ledger());
  devices = [];
  page = await open();
});
afterEach(async () => { for (const d of devices) await d.close(); });
after(shutdown);
async function open() {
  const device = await openDevice(server);
  devices.push(device);
  return login(device, ALICE);
}
const value = (key) => server.value(alice.id, key);
const failed = () => until(async () => /Could not save/.test(await textOf(page, '#toast')), 'the warning');

const FORMS = {
  entry: {
    key: 'entries', add: () => submitForm(page, { 'f-amount': '12', 'f-note': 'Lunch', 'f-account': 'bank' }, 'btn-add'),
    count: (v) => v.filter((e) => e.note === 'Lunch').length, field: ['f-amount', '12'],
  },
  transfer: {
    key: 'entries',
    add: async () => {
      await clickIn(page, '.type-toggle button[data-type="transfer"]');
      await submitForm(page, { 'f-account': 'bank', 'f-to-account': 'cash', 'f-amount': '20' }, 'btn-add');
    },
    count: (v) => v.filter((e) => e.type === 'transfer').length, field: ['f-amount', '20'],
  },
  bill: {
    key: 'bills', add: () => submitForm(page, { 'bill-name': 'Internet', 'bill-amount': '45' }, 'btn-bill-add'),
    count: (v) => v.length, field: ['bill-name', 'Internet'],
  },
  'recurring transaction': {
    key: 'recurring',
    add: () => submitForm(page, { 'rec-account': 'bank', 'rec-name': 'Gym', 'rec-amount': '30', 'rec-start': '2099-01-01' }, 'btn-rec-add'),
    count: (v) => v.length, field: ['rec-name', 'Gym'],
  },
  account: {
    key: 'accounts', add: () => submitForm(page, { 'acct-new-name': 'Savings' }, 'acct-add-btn'),
    count: (v) => v.list.filter((a) => a.name === 'Savings').length, field: ['acct-new-name', 'Savings'],
  },
  category: {
    key: 'categories', add: () => submitForm(page, { 'cat-new-expense': 'Pets' }, 'cat-add-expense'),
    count: (v) => v.expense.filter((c) => c === 'Pets').length, field: ['cat-new-expense', 'Pets'],
  },
  'category budget': {
    key: 'budgets', add: () => submitForm(page, { 'budget-new-cat': 'Food', 'budget-new-usd': '80' }, 'budget-cat-add'),
    count: (v) => v.categories.length, field: ['budget-new-usd', '80'],
  },
  'activity type': {
    key: 'activityTypes', add: () => submitForm(page, { 'acttype-name': 'Swim' }, 'acttype-add'),
    count: (v) => v.filter((a) => a.name === 'Swim').length, field: ['acttype-name', 'Swim'],
  },
  birthday: {
    key: 'birthdays',
    add: async () => {
      if (!await visible(page, 'modal-birthday')) await clickIn(page, '#birthday-add');
      await submitForm(page, { 'birthday-name': 'Sara', 'birthday-day': '5', 'birthday-month': '6' }, 'birthday-save');
    },
    count: (v) => (v || []).length, field: ['birthday-name', 'Sara'],
  },
  'own birthday': {
    key: 'birthdays',
    add: async () => {
      if (!await visible(page, 'modal-birthday')) await clickIn(page, '#birthday-add-mine');
      await submitForm(page, { 'birthday-day': '5', 'birthday-month': '6' }, 'birthday-save');
    },
    count: (v) => (v || []).length, field: ['birthday-day', '5'],
  },
};

for (const [name, form] of Object.entries(FORMS)) {
  describe(name, () => {
    test('a failed save, then pressing Add again', async () => {
      server.fail = (r) => r.method !== 'GET' && r.key === form.key && 'offline';
      await form.add();
      await failed();
      assert.equal(form.count(value(form.key)), 0);
      assert.equal(await page.inputValue('#' + form.field[0]), form.field[1], 'what was typed is still there');
      server.fail = null;
      await form.add();
      await until(() => form.count(value(form.key)) > 0, 'the record');
      await pause(150);
      assert.equal(form.count(value(form.key)), 1);
    });

    test('pressing Add twice while the first save is still running', async () => {
      let release;
      const held = new Promise((r) => { release = r; });
      server.beforeWrite = async ({ key }) => { if (key === form.key) await held; };
      await form.add();
      await form.add();
      await pause(100);
      release();
      await until(() => form.count(value(form.key)) > 0, 'the record');
      await pause(200);
      assert.equal(form.count(value(form.key)), 1);
      assert.deepEqual(page.problems, []);
    });

    test('the save arrives but the connection drops before the reply', async () => {
      let drops = 1;
      server.loseReply = ({ key }) => key === form.key && drops-- > 0;
      server.fail = (r) => r.method === 'GET' && r.key === form.key && drops <= 0 && 'offline';
      await form.add();
      await failed();
      server.fail = null;
      await form.add();
      await pause(400);
      assert.equal(form.count(value(form.key)), 1);
      assert.equal(await visible(page, 'sync-notice'), false);
    });
  });
}

test('a lost reply is noticed by itself when the connection is back at once', async () => {
  let drops = 1;
  server.loseReply = ({ key }) => key === 'entries' && drops-- > 0;
  await FORMS.entry.add();
  await until(async () => (await page.inputValue('#f-amount')) === '', 'the form to clear, as after any save');
  assert.equal(FORMS.entry.count(value('entries')), 1);
});

test('after a failed save, a different entry does not bring the first one along', async () => {
  server.fail = (r) => r.method !== 'GET' && r.key === 'entries' && 'error';
  await FORMS.entry.add();
  await failed();
  server.fail = null;
  await clickIn(page, '#btn-clear-form');
  await submitForm(page, { 'f-amount': '9', 'f-note': 'Taxi', 'f-account': 'bank' }, 'btn-add');
  await until(() => value('entries').length > 0, 'the entry');
  assert.deepEqual(value('entries').map((e) => e.note), ['Taxi']);
});

test('a new entry is stored once although an older change of this page could not be saved', async () => {
  server.seed(alice.id, { entries: [{ id: 'e1', date: '2026-03-04', type: 'expense', currency: 'USD', amount: 10, category: 'Food', note: 'old', accountId: 'bank', rate: 90000 }] });
  const other = await open();
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.edit-btn[data-id="e1"], .toggle-actions-btn[data-id="e1"]'));
  const edit = async (p, amount) => {
    await p.evaluate(() => document.querySelector('.toggle-actions-btn[data-id="e1"]')?.click());
    await clickIn(p, '.edit-btn[data-id="e1"]');
    await submitForm(p, { 'f-amount': amount }, 'btn-add');
  };
  server.fail = (r) => r.method !== 'GET' && r.key === 'entries' && 'offline';
  await edit(page, '50');
  await failed();
  server.fail = null;
  await edit(other, '70');
  await until(() => value('entries')[0].amount === 70, 'the other device');
  await clickIn(page, '#btn-cancel-edit');
  await FORMS.entry.add();
  await until(async () => (await page.inputValue('#f-amount')) === '', 'the form to clear, since the entry was stored');
  assert.equal(FORMS.entry.count(value('entries')), 1);
  assert.equal(value('entries').find((e) => e.id === 'e1').amount, 70);
});

test('Quick Add during a slow save waits its turn and is not lost', async () => {
  let release;
  const held = new Promise((r) => { release = r; });
  server.beforeWrite = async ({ key }) => { if (key === 'entries') await held; };
  await FORMS.entry.add();
  await clickIn(page, '#btn-fab-quickadd');
  await submitForm(page, { 'qa-amount': '3', 'qa-note': 'Coffee' }, 'qa-save');
  await clickIn(page, '#qa-account-row [data-acct="bank"]');
  await clickIn(page, '#qa-save');
  await pause(100);
  release();
  await until(() => value('entries').length === 2, 'both entries');
  await pause(200);
  assert.deepEqual(value('entries').map((e) => e.note).sort(), ['Coffee', 'Lunch']);
});

test('a backup that could not be restored can be restored again', async () => {
  const backup = await page.evaluate(async () => {
    const parts = [];
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => { parts.push(blob); return create(blob); };
    document.getElementById('btn-export-full-backup').click();
    URL.createObjectURL = create;
    return parts[0].text();
  });
  const data = JSON.parse(backup);
  data.data.entries = [{ id: 'x1', date: '2026-01-01', type: 'expense', currency: 'USD', amount: 4, category: 'Food', note: 'From backup', accountId: 'bank', rate: 90000 }];
  const restore = async () => {
    await page.setInputFiles('#backup-import-input', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
    await page.waitForFunction(() => document.getElementById('modal-import-preview').classList.contains('open'));
    await clickIn(page, '#import-preview-confirm');
    await page.waitForFunction(() => !document.getElementById('modal-import-preview').classList.contains('open'));
  };
  server.fail = (r) => r.method !== 'GET' && r.key === 'entries' && 'offline';
  await restore();
  assert.equal(value('entries').length, 0);
  server.fail = null;
  await restore();
  await until(() => value('entries').length === 1, 'the restored entry');
});
