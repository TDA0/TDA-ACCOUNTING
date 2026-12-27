'use strict';
// Everyone starts with cash accounts in USD and LBP, and no money is recorded without an account.
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, submitLogin, ready, submitForm, clickIn, textOf, until, pause } = require('./support/app');
const layoutProblems = require('./support/layout-check');

const ALICE = 'alice@example.test';
const profile = { username: 'Alice', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] };
const account = (id, type, currency, over = {}) => ({ id, name: id, type, currency, startingBalance: 0, ...over });
const TWO_USD = [account('wallet', 'cash', 'USD'), account('bank', 'bank', 'USD', { startingBalance: 45 }), account('lira', 'cash', 'LBP')];

let server, alice, devices;
beforeEach(() => { server = new FakeSupabase(); alice = server.addUser(ALICE); devices = []; });
afterEach(async () => { for (const d of devices) await d.close(); });
after(shutdown);

const value = (key) => server.value(alice.id, key);
const accounts = () => value('accounts')?.list.map((a) => [a.name, a.type, a.currency, a.startingBalance]);
async function device() {
  const d = await openDevice(server);
  devices.push(d);
  return d;
}
async function open(data = {}) {
  server.seed(alice.id, { profile, entries: [], recurring: [], bills: [], ...data });
  return login(await device(), ALICE);
}
const says = (page, words) => until(async () => (await textOf(page, '#toast')).includes(words), words);
const STARTING = [['Cash USD', 'cash', 'USD', 0], ['Cash LBP', 'cash', 'LBP', 0]];

test('a new user has both cash accounts, and a first entry lands in one', async () => {
  const page = await login(await device(), ALICE);
  assert.deepEqual(accounts(), STARTING);
  await clickIn(page, '.type-toggle [data-type="income"]');
  await submitForm(page, { 'f-amount': '5' }, 'btn-add');
  await until(() => value('entries')?.length === 1, 'the entry');
  assert.equal(value('entries')[0].accountId, 'cash-usd');
});

test('an existing user only gets the one that is missing, and old entries stay as they are', async () => {
  const old = { id: 'e1', date: '2026-03-04', type: 'expense', currency: 'LBP', amount: 10, category: 'Other', note: '', accountId: null, rate: 90000 };
  const page = await open({ entries: [old], accounts: { list: [account('My wallet', 'cash', 'USD', { startingBalance: 7 }), account('Bank', 'bank', 'LBP')], legacyMigrated: true } });
  assert.deepEqual(accounts(), [['My wallet', 'cash', 'USD', 7], ['Bank', 'bank', 'LBP', 0], ['Cash LBP', 'cash', 'LBP', 0]]);
  assert.deepEqual(value('entries'), [old]);
  // Deleted by hand, it doesn't come back.
  const press = () => clickIn(page, '.acct-item[data-id="cash-lbp"] .acct-del');
  await clickIn(page, '.tab-btn[data-tab="accounts"]');
  await clickIn(page, '.acct-item[data-id="cash-lbp"] .acct-toggle');
  await press();
  await press();
  await until(() => accounts().length === 2, 'the delete');
  await page.reload();
  await ready(page);
  await pause(200);
  assert.equal(accounts().length, 2);
});

test('two devices starting at the same moment make one of each', async () => {
  server.seed(alice.id, { profile, entries: [] });
  let waiting = 0, release;
  const both = new Promise((r) => { release = r; });
  server.beforeWrite = async ({ key }) => { if (key === 'accounts') { if (++waiting === 2) release(); await both; } };
  const pages = [await (await device()).newTab(), await (await device()).newTab()];
  for (const page of pages) await submitLogin(page, ALICE);
  await Promise.all(pages.map(ready));
  assert.deepEqual(accounts(), STARTING);
});

test('the last account in a currency cannot be deleted', async () => {
  const page = await open();
  await clickIn(page, '.tab-btn[data-tab="accounts"]');
  await clickIn(page, '.acct-item[data-id="cash-usd"] .acct-toggle');
  await clickIn(page, '.acct-item[data-id="cash-usd"] .acct-del');
  await clickIn(page, '.acct-item[data-id="cash-usd"] .acct-del');
  await says(page, 'only USD account');
  assert.deepEqual(accounts(), STARTING);
  assert.equal(await page.locator('#acct-list .acct-item').count(), 2);
});

test('no form records money until an account is chosen', async () => {
  const page = await open({
    accounts: { list: TWO_USD, legacyMigrated: true, startingCashAdded: true },
    bills: [{ id: 'b1', name: 'Internet', amount: 45, currency: 'USD', category: '', frequency: 'monthly', dueDay: 5, paidPeriods: {}, createdAt: '2026-01-01' }],
  });
  await clickIn(page, '.type-toggle [data-type="transfer"]');
  await clickIn(page, '.type-toggle [data-type="expense"]');
  // "No account" is gone, and what is shown instead can't be picked.
  for (const id of ['f-account', 'f-to-account', 'rec-account']) {
    assert.deepEqual(await page.$$eval(`#${id} option[value=""]`, (o) => o.map((x) => [x.textContent, x.disabled])), [['Choose an account', true]], id);
  }
  const refused = async (what, press) => {
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
    await press();
    await says(page, 'Choose an account');
    await pause(100);
    assert.deepEqual([value('entries'), value('recurring')], [[], []], what);
  };
  await refused('entry', () => submitForm(page, { 'f-amount': '5' }, 'btn-add'));
  await refused('recurring', () => submitForm(page, { 'rec-name': 'Gym', 'rec-amount': '5' }, 'btn-rec-add'));
  await clickIn(page, '#btn-fab-quickadd');
  await refused('Quick Add', () => submitForm(page, { 'qa-amount': '5' }, 'qa-save'));
  await clickIn(page, '#modal-quickadd-close');
  await clickIn(page, '.bill-toggle-btn[data-id="b1"]');
  await refused('bill', () => clickIn(page, '#btn-pay-bill'));
  assert.deepEqual(value('bills')[0].paidPeriods, {});
  await page.selectOption('#pay-usd-account', 'bank');
  await clickIn(page, '#btn-pay-bill');
  await until(() => value('entries').length === 1, 'the payment');
  assert.equal(value('entries')[0].accountId, 'bank');
});

test('a backup restored into a new account does not leave two cash accounts', async () => {
  const page = await open();
  const restore = async (list) => {
    const file = { schema: 'tda-accounting-full-backup', data: { accounts: list } };
    file.schema = await page.evaluate(async () => {
      const parts = [], create = URL.createObjectURL;
      URL.createObjectURL = (blob) => { parts.push(blob); return create(blob); };
      document.getElementById('btn-export-full-backup').click();
      URL.createObjectURL = create;
      return JSON.parse(await parts[0].text()).schema;
    });
    await page.setInputFiles('#backup-import-input', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await page.waitForFunction(() => document.getElementById('modal-import-preview').classList.contains('open'));
    if (await page.isEnabled('#import-preview-confirm')) await clickIn(page, '#import-preview-confirm');
    else await clickIn(page, '#modal-import-preview .modal-close');
    await page.waitForFunction(() => !document.getElementById('modal-import-preview').classList.contains('open'));
  };
  // One has another id, the other the same id and money in it.
  const own = [account('mine', 'cash', 'USD', { startingBalance: 20 }), account('cash-lbp', 'cash', 'LBP', { name: 'Cash LBP', startingBalance: 900 })];
  await restore(own);
  await until(() => accounts().some((a) => a[0] === 'mine'), 'the restored accounts');
  assert.deepEqual(accounts(), [['mine', 'cash', 'USD', 20], ['Cash LBP', 'cash', 'LBP', 900]]);
  await restore(own);
  await pause(200);
  assert.equal(accounts().length, 2);
});

for (const lang of ['en', 'ar', 'fr']) for (const width of [320, 390, 1280]) {
  test(`the forms that ask for an account fit (${lang}, ${width}px)`, async () => {
    const { device: d, page } = await openSample({ lang, viewport: { width, height: 740 } });
    devices.push(d);
    for (const name of ['add', 'recurring', 'bills', 'accounts']) {
      await clickIn(page, `.tab-btn[data-tab="${name}"]`);
      if (name === 'add') await clickIn(page, '.type-toggle [data-type="transfer"]');
      assert.deepEqual(await page.evaluate(layoutProblems), [], name);
    }
  });
}
