// Run: node --test tests/security/*.test.js      (needs Node 20+ and Playwright)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, openApp, showTab } = require('./harness');
const { openDevice, submitLogin, shutdown } = require('../support/app');
const { FakeSupabase } = require('../support/fake-supabase');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

const now = new Date();
const TODAY = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');

// Breaks out of text, and of double- or single-quoted attributes. The tag names
// where the payload was planted, so a failure says which field leaked.
const evil = (where) => `"'><img src=x onerror="(window.__ran=window.__ran||[]).push('${where}')"><b class="injected" data-where="${where}">`;

const entry = (over) => ({
  id: 'e1', date: TODAY, type: 'expense', category: 'Food', note: '', amount: 5, currency: 'USD', rate: 90000, ...over
});

async function assertClean(page, where){
  await page.waitForTimeout(50); // let any injected image fail to load and fire
  const found = await page.evaluate(() => ({
    ran: window.__ran || [],
    injected: [...document.querySelectorAll('.injected, img[src="x"]')].map(n => n.dataset.where || n.outerHTML.slice(0, 120))
  }));
  assert.deepEqual(found, { ran: [], injected: [] }, `injected content reached the page: ${where}`);
}

const ENTRY_FIELDS = ['id', 'date', 'type', 'category', 'note', 'amount', 'currency', 'rate'];

test('admin opening a user never runs code hidden in any entry field', async () => {
  for(const currency of ['USD', 'LBP']){
    for(const field of ENTRY_FIELDS){
      const target = { id: 'u1', email: 'user@example.test', created_at: '2026-01-01T00:00:00Z' };
      const { page } = await openApp(browser, {
        admin: true, users: [target], userEntries: [entry({ currency, [field]: evil(field) })]
      });
      await page.waitForSelector('#profile-info .sync-badge.admin', { state: 'attached' });
      await showTab(page, 'admin');
      await page.click('.admin-view-btn');
      await page.waitForSelector('#admin-user-entries .ledger-row');
      await assertClean(page, `entry.${field} (${currency})`);
      await page.close();
    }
  }
});

test('admin user list, ban box and log never run code from account fields', async () => {
  const target = {
    id: evil('user.id'), email: evil('user.email'), created_at: evil('user.created_at'), last_sign_in_at: evil('user.last'),
    banned: true, ban_reason: evil('user.ban_reason'), ban_until: evil('user.ban_until'), entryCount: evil('user.entryCount')
  };
  const { page } = await openApp(browser, { admin: true, users: [target], userEntries: [] });
  await page.waitForSelector('#profile-info .sync-badge.admin', { state: 'attached' });
  await showTab(page, 'admin');
  await page.waitForSelector('.admin-user-row');
  await assertClean(page, 'admin list');
  await page.click('.admin-view-btn');
  await assertClean(page, 'admin user window');
});

test('an admin reaches the Admin page from the menu, on a phone and a computer; Profile only names the role', async () => {
  for(const width of [360, 1280]){
    const { page } = await openApp(browser, { admin: true, users: [{ id: 'u1', email: 'user@example.test' }] });
    await page.setViewportSize({ width, height: 740 });
    await showTab(page, 'profile');
    await page.waitForSelector('#profile-info .sync-badge.admin');
    assert.equal(await page.locator('#panel-profile [data-tab="admin"]').count(), 0);
    if(width < 600) await page.click('#btn-menu-toggle');
    await page.click('#nav-admin-tab');
    await page.waitForSelector('#panel-admin.active .admin-user-row');
    await page.close();
  }
  const { page } = await openApp(browser, {});
  assert.equal(await page.locator('#nav-admin-tab').isVisible(), false, 'others do not see it');
  await page.close();
});

test('saved data and storage that claim to be an admin open nothing', async () => {
  const claims = { isAdmin: true, isAdminUser: true, admin: true, role: 'admin' };
  const { page } = await openApp(browser, {
    user: { id: 'me', email: 'me@example.test', created_at: '2026-01-01T00:00:00Z', user_metadata: claims, role: 'service_role' },
    kv: { profile: { username: 'Me', ...claims }, isAdmin: true, isAdminUser: true, admin_users: [{ email: 'me@example.test' }] }
  });
  await page.waitForFunction(() => window.__calls.length > 0);
  assert.equal(await page.isVisible('#nav-admin-tab'), false);
  assert.deepEqual(await page.evaluate(() => [...new Set(window.__calls.map((call) => call.action))]), ['whoami']);
  await page.close();
});

test('admin can still view, edit and delete an entry with an awkward id', async () => {
  const id = `a"b'c<d>&e`;
  const target = { id: 'u1', email: 'user@example.test', created_at: '2026-01-01T00:00:00Z' };
  const { page } = await openApp(browser, { admin: true, users: [target], userEntries: [entry({ id, note: 'Tom & <Jerry>' })] });
  await page.waitForSelector('#profile-info .sync-badge.admin', { state: 'attached' });
  await showTab(page, 'admin');
  await page.click('.admin-view-btn');
  await page.waitForSelector('#admin-user-entries .ledger-row');
  assert.equal(await page.textContent('#admin-user-entries .lr-cat .n'), 'Tom & <Jerry>');
  await page.click('.admin-entry-edit');
  await page.fill('#admin-e-amount', '9');
  await page.click('#admin-e-save');
  const lastSave = () => page.evaluate(() => window.__calls.filter(c => c.action === 'save_user_entries').at(-1));
  await page.waitForFunction(() => window.__calls.some(c => c.action === 'save_user_entries'));
  assert.deepEqual((await lastSave()).entries.map(e => [e.id, e.amount]), [[id, 9]]);
  await page.click('.admin-entry-del');
  await page.click('.admin-entry-del');
  await page.waitForFunction(() => window.__calls.filter(c => c.action === 'save_user_entries').length === 2);
  assert.deepEqual((await lastSave()).entries, []);
});

// "Log in as user" shows an admin every screen of that user's account, so each
// of those screens has to be as safe as the admin panel itself.
test('no screen of an account runs code hidden in its saved data', async () => {
  const e = evil;
  const kv = {
    profile: { username: e('username'), avatar: e('avatar'), jobTitle: e('jobTitle'), jobTitleHistory: [{ date: e('job.date'), title: e('job.title') }, { date: '2020-01-01', title: e('job.title2') }] },
    categories: { expense: ['Food', e('expenseCat')], income: ['Gift', e('incomeCat')] },
    accounts: [
      { id: e('acct.id'), name: e('acct.name'), type: e('acct.type'), currency: e('acct.currency'), startingBalance: e('acct.balance') },
      { id: 'acc2', name: e('acct2.name'), type: 'cash', currency: 'LBP', startingBalance: 10 }
    ],
    entries: [
      entry({ id: e('entry.id'), type: 'expense', category: e('entry.category'), note: e('entry.note'), accountId: e('acct.id'), receipt: { name: e('receipt.name'), type: e('receipt.type'), dataUrl: e('receipt.dataUrl') } }),
      entry({ id: 'i1', type: 'income', category: e('income.category'), accountId: e('entry.accountId'), currency: 'LBP', amount: 900000 }),
      entry({ id: 's1', type: 'expense', category: 'Food', amount: e('entry.amountLBP'), currency: 'LBP' }),
      entry({ id: 's2', type: 'expense', category: 'Food', amount: e('entry.amountUSD'), currency: 'USD' }),
      entry({ id: 't1', type: 'transfer', accountId: 'acc2', toAccountId: e('entry.toAccountId'), currency: 'LBP', toCurrency: e('entry.toCurrency'), toAmount: e('entry.toAmount') }),
      entry({ id: 't1-fee', category: 'Fees', amount: e('fee.amount'), currency: e('fee.currency') }),
      entry({ id: 'x1', type: e('entry.type') }),
      entry({ id: 'x2', date: TODAY.slice(0, 8) + e('entry.date') })
    ],
    budgets: { overallUSD: 100, overallLBP: 100, categories: [{ id: e('budget.id'), category: e('entry.category'), usd: e('budget.usd'), lbp: 50 }, { id: 'b2', category: 'Food', usd: 10, lbp: e('budget.lbp') }] },
    recurring: [{ id: e('rec.id'), name: e('rec.name'), type: e('rec.type'), category: e('rec.category'), amount: e('rec.amount'), currency: 'LBP', frequency: e('rec.frequency'), accountId: 'acc2', startDate: '2999-01-01', nextDate: '2999' + e('rec.nextDate'), endDate: '2999' + e('rec.endDate'), active: true }],
    bills: ['daily', 'monthly', 'yearly'].map(f => ({ id: e('bill.id.' + f), name: e('bill.name'), category: e('bill.category'), amount: e('bill.amount'), currency: 'LBP', frequency: f, dueDay: e('bill.dueDay.' + f), dueMonth: 3, paidPeriods: { [e('bill.period.' + f)]: true, '2999-01': true }, createdAt: '2020-01-01' + e('bill.createdAt') })),
    activityTypes: [{ id: e('act.id'), icon: e('act.icon'), name: e('act.name'), color: e('act.color'), enabled: true }, { id: 'holiday', icon: e('act.icon2'), name: 'Holiday', color: '#9C4438', enabled: true }],
    activityRecords: { [TODAY]: { activities: [e('act.id'), 'holiday'], note: e('act.note'), holidays: [e('holiday.name'), e('holiday.name2')] } },
    birthdays: [{ id: e('bday.id'), name: e('bday.name'), who: e('bday.who'), day: +TODAY.slice(8), month: +TODAY.slice(5, 7), year: null, enabled: true },
      { id: 'bad', name: e('bday.name2'), who: 'family', day: e('bday.day'), month: e('bday.month'), year: e('bday.year'), enabled: true }]
  };
  const notifications = [
    { id: e('notif.id'), subject: e('notif.subject'), body: e('notif.body'), targets: ['all'], created_at: e('notif.date') },
    { id: 'n2', subject: '[update] ' + e('post.subject'), body: e('post.body'), targets: ['all'], created_at: TODAY }
  ];
  const { page, pageErrors } = await openApp(browser, { kv, notifications });
  await assertClean(page, 'startup');
  for(const tab of ['add', 'list', 'recurring', 'bills', 'budgets', 'accounts', 'categories', 'overview', 'stats', 'tracker', 'report', 'profile']){
    await showTab(page, tab);
    await assertClean(page, tab);
  }
  assert.deepEqual(pageErrors, [], 'every screen rendered to the end');
  // Open the per-row editors, pickers and pop-ups that only render on demand.
  for(const selector of ['.toggle-actions-btn', '.budget-toggle', '.budget-edit', '.acct-toggle', '.acct-edit', '.cat-toggle', '.cat-edit', '.rec-open', '.bill-edit-btn',
    '.job-edit', '.acttype-edit', '.birthday-edit', '.actcal-cell.today', '.cal-cell.has-data', '.view-receipt-btn', '#btn-bell', '[data-bell-tab]', '#btn-fab-quickadd']){
    const count = await page.evaluate(s => document.querySelectorAll(s).length, selector);
    for(let i = 0; i < count; i++) await page.evaluate(([s, n]) => { const el = document.querySelectorAll(s)[n]; if(el) el.click(); }, [selector, i]);
    await assertClean(page, selector);
  }
  // Every report type and period.
  const options = await page.evaluate(() => ({
    scopes: [...document.querySelectorAll('#rep-scope button')].map(b => b.dataset.repscope),
    types: document.querySelectorAll('#rep-type-toggle button').length
  }));
  assert.ok(options.scopes.length && options.types, 'report controls were found');
  for(let type = 0; type < options.types; type++){
    for(const scope of options.scopes){
      await page.evaluate(([t, s]) => {
        document.querySelectorAll('#rep-type-toggle button')[t].click();
        document.querySelector(`[data-repscope="${s}"]`).click();
        document.querySelectorAll('#rep-month-grid input').forEach(cb => { if(!cb.checked) cb.closest('label, div').click(); });
        document.getElementById('btn-generate').click();
      }, [type, scope]);
      await assertClean(page, `report ${type}/${scope}`);
    }
  }
});

test('receipts and photos only load embedded files, never links or scripts', async () => {
  const kv = {
    profile: { username: 'Me', avatar: 'https://tracker.example/p.png' },
    entries: [
      entry({ id: 'bad', receipt: { name: 'r.pdf', type: 'application/pdf', dataUrl: 'javascript:window.__ran=["receipt"]' } }),
      entry({ id: 'good', receipt: { name: 'r.png', type: 'image/png', dataUrl: 'data:image/png;base64,AAAA' } })
    ]
  };
  const { page } = await openApp(browser, { kv });
  await showTab(page, 'list');
  const open = async (id) => {
    await page.evaluate(i => document.querySelector(`.view-receipt-btn[data-id="${i}"]`).click(), id);
    return page.evaluate(() => ({
      shown: document.querySelector('#receipt-view-body').firstElementChild?.getAttribute('src') ?? null,
      download: document.getElementById('receipt-view-download').getAttribute('href')
    }));
  };
  assert.ok(!JSON.stringify(await open('bad')).includes('javascript:'));
  assert.deepEqual(await open('good'), { shown: 'data:image/png;base64,AAAA', download: 'data:image/png;base64,AAAA' });
  assert.equal(await page.evaluate(() => document.querySelectorAll('img[src^="https://tracker"]').length), 0);
});

test('activity colours cannot smuggle in other styling', async () => {
  const kv = { profile: { username: 'Me' }, activityTypes: [
    { id: 'a', icon: 'A', name: 'A', color: 'red;position:fixed;background:url(https://tracker.example/x)', enabled: true },
    { id: 'b', icon: 'B', name: 'B', color: '#2F6478', enabled: true }
  ] };
  const { page } = await openApp(browser, { kv });
  await showTab(page, 'tracker');
  const styles = await page.$$eval('#acttype-list .acttype-swatch', els => els.map(x => x.getAttribute('style')));
  assert.ok(styles.length >= 2);
  assert.ok(!styles[0].includes('position') && !styles[0].includes('url('));
  assert.equal(styles[1], '--c:#2F6478');
  assert.equal(styles[0], '--c:#7a7358', 'an unsafe colour falls back to the neutral one');
});

test('the online list shares no email, and admins still see who is online', async () => {
  const { page: user } = await openApp(browser, {});
  const sent = await user.evaluate(() => window.__tracked);
  assert.ok(sent.length > 0);
  assert.ok(!JSON.stringify(sent).includes('@'), 'presence must not carry an email');
  assert.equal(await user.evaluate(() => window.__channel.private), true, 'the database decides who may listen');

  const { page: admin } = await openApp(browser, { admin: true, users: [
    { id: 'me', email: 'me@example.test' }, { id: 'u1', email: 'on@example.test' }, { id: 'u2', email: 'off@example.test' }
  ] });
  await admin.waitForSelector('#profile-info .sync-badge.admin', { state: 'attached' });
  await showTab(admin, 'admin');
  await admin.waitForSelector('.admin-user-row');
  await admin.evaluate(() => { window.__presence.u1 = [{}]; window.__syncPresence(); });
  const online = await admin.$$eval('.admin-user-row', rows => rows.filter(r => r.querySelector('.adm-on')).map(r => r.dataset.id));
  assert.deepEqual(online.sort(), ['me', 'u1']);
});

test('the inbox asks the database for this account only, never the whole table', async () => {
  const { page } = await openApp(browser, { notifications: [
    { id: 'n1', subject: 'Hello', body: 'For me', targets: ['me@example.test'], created_at: TODAY }
  ] });
  await page.evaluate(() => { document.getElementById('btn-bell').click(); document.querySelector('[data-bell-tab="notifications"]').click(); });
  assert.match(await page.textContent('#notif-popover-list'), /Hello/);
  const used = await page.evaluate(() => ({ rpcs: window.__rpcs, tables: window.__tables }));
  assert.ok(used.rpcs.includes('my_notifications'));
  assert.ok(!used.tables.includes('notifications'));
});

const target = { id: 'u1', email: 'user@example.test', created_at: '2026-01-01T00:00:00Z' };
async function openTarget(answers){
  const opened = await openApp(browser, { admin: true, users: [target], answers });
  await opened.page.waitForSelector('#profile-info .sync-badge.admin', { state: 'attached' });
  await showTab(opened.page, 'admin');
  await opened.page.click('.admin-view-btn');
  return opened.page;
}
const addEntry = async (page, amount) => {
  if(await page.locator('#admin-e-form').isHidden()) await page.click('#admin-e-toggle');
  await page.fill('#admin-e-amount', String(amount));
  await page.click('#admin-e-save');
};
const saves = (page) => page.evaluate(() => window.__calls.filter(c => c.action === 'save_user_entries'));

test('a transfer the admin turns into an expense loses its second account and its fee', async () => {
  const list = [entry({ id: 't1', type: 'transfer', toAccountId: 'a2', toCurrency: 'USD', toAmount: 5 }), entry({ id: 't1-fee', category: 'Fees' })];
  const page = await openTarget({ get_user_data: [{ entries: list, entriesUpdatedAt: 'v1' }], save_user_entries: [{ ok: true, entriesUpdatedAt: 'v2' }] });
  await page.click('.admin-entry-edit[data-id="t1"]');
  await page.selectOption('#admin-e-type', 'expense');
  await page.click('#admin-e-save');
  await page.waitForFunction(() => document.querySelectorAll('#admin-user-entries .ledger-row').length === 1);
  const [saved] = await saves(page);
  assert.deepEqual(saved.entries.map((e) => [e.id, e.type, 'toAccountId' in e]), [['t1', 'expense', false]]);
});

test('when the user changed their entries meanwhile, the admin sees the new list and keeps what they typed', async () => {
  const mine = entry({ id: 'e1' }), theirs = entry({ id: 'e2', note: 'added by the user' });
  const page = await openTarget({
    get_user_data: [{ entries: [mine], entriesUpdatedAt: 'v1' }, { entries: [mine, theirs], entriesUpdatedAt: 'v2' }],
    save_user_entries: [{ status: 409, body: { error: 'changed', code: 'entries_changed' } }, { ok: true, entriesUpdatedAt: 'v3' }]
  });
  await page.waitForSelector('#admin-user-entries .ledger-row');
  await addEntry(page, 7);
  await page.waitForSelector('#admin-user-entries .ledger-row[data-id="e2"]');
  assert.equal(await page.locator('#admin-user-entries .ledger-row').count(), 2);
  assert.equal(await page.inputValue('#admin-e-amount'), '7');
  await page.click('#admin-e-save');
  await page.waitForFunction(() => document.querySelectorAll('#admin-user-entries .ledger-row').length === 3);
  const sent = await saves(page);
  assert.deepEqual(sent.map(s => [s.expectedUpdatedAt, s.entries.length]), [['v1', 2], ['v2', 3]]);
  await addEntry(page, 8);
  await page.waitForFunction(() => document.querySelectorAll('#admin-user-entries .ledger-row').length === 4);
  assert.equal((await saves(page))[2].expectedUpdatedAt, 'v3');
});

test('an account that failed to load is never saved over', async () => {
  const page = await openTarget({ get_user_data: [{ status: 500, body: { error: 'timeout' } }] });
  await page.waitForFunction(() => /timeout/.test(document.getElementById('admin-user-summary').textContent));
  await addEntry(page, 7);
  assert.deepEqual(await saves(page), []);
});

// The open page checks again when the person comes back to its tab.
const banNow = (page) => page.evaluate(() => { window.__banned = true; document.dispatchEvent(new Event('visibilitychange')); });

test('a banned person sees the reason for their own ban, found without an email', async () => {
  const { page } = await openApp(browser, { banInfo: [{ reason: 'Spam', until: null }] });
  await banNow(page);
  await page.waitForSelector('#banned-lock-screen', { state: 'visible' });
  assert.match(await page.textContent('#banned-lock-reason'), /Reason: Spam/);
  assert.match(await page.textContent('#banned-lock-until'), /does not expire/);
  assert.ok(!(await page.evaluate(() => window.__calls)).some(c => c.action === 'get_ban_info'));
});

test('if the ban details cannot be read, the page says who to ask', async () => {
  const { page } = await openApp(browser, {});
  await banNow(page);
  await page.waitForSelector('#banned-lock-screen', { state: 'visible' });
  assert.match(await page.textContent('#banned-lock-reason'), /write to \S+@\S+/);
});

test('signing in to a banned account shows no reason, and asks the server nothing about it', async () => {
  const server = new FakeSupabase(), paths = [];
  const handle = async (request) => {
    const { pathname } = new URL(request.url);
    paths.push(pathname);
    if(pathname === '/auth/v1/token') return { status: 400, body: { code: 'user_banned', message: 'User is banned' } };
    return server.handle(request);
  };
  const device = await openDevice({ handle });
  try{
    const page = await device.newTab();
    await submitLogin(page, 'user@example.test');
    await page.waitForSelector('#auth-ban-notice', { state: 'visible' });
    assert.match(await page.textContent('#auth-ban-notice'), /This account is banned\s+To ask why, or for how long, write to \S+@\S+/);
    assert.ok(!paths.some(p => p.includes('functions')), paths.join());
  } finally { await device.close(); await shutdown(); }
});

test('categories named like built-in properties count like any other', async () => {
  const names = ['__proto__', 'constructor', 'toString', 'Food'];
  for(const lang of ['en', 'ar']){
    const { page, pageErrors } = await openApp(browser, { kv: {
      profile: { username: 'Me' }, appLanguage: { lang }, categories: { expense: names, income: ['Other'] },
      entries: names.map((category, i) => entry({ id: 'e' + i, category, amount: 10 }))
    } });
    for(const tab of ['overview', 'stats', 'report', 'list']){
      await showTab(page, tab);
      const text = await page.evaluate(() => document.querySelector('.panel.active, [id^="panel-"].active').textContent);
      assert.doesNotMatch(text, /NaN|undefined|native code/, `${tab} in ${lang}`);
    }
    await showTab(page, 'overview');
    const legend = await page.$$eval('#ov-donut .donut-legend-row', rows => rows.map(r => r.textContent));
    assert.equal(legend.length, 4, legend.join());
    assert.ok(legend.every(l => l.includes('25%')), legend.join());
    assert.deepEqual(pageErrors, []);
    await page.close();
  }
});

test('changing a password asks for the current one, and refuses short ones', async () => {
  const { page } = await openApp(browser, {});
  await page.waitForSelector('#btn-change-password', { state: 'attached' });
  await page.evaluate(() => document.getElementById('btn-change-password').click());
  const attempt = async (current, next) => {
    await page.fill('#change-password-current', current);
    await page.fill('#change-password-new', next);
    await page.fill('#change-password-confirm', next);
    await page.click('#change-password-submit');
    return page.textContent('#change-password-error');
  };
  assert.match(await attempt('', 'a new password'), /Enter your current password/);
  assert.match(await attempt('my old password', 'short12'), /at least 8/);
  assert.equal(await page.evaluate(() => window.__passwordChange), undefined);
  await attempt('wrong', 'a new password');
  await page.waitForFunction(() => /not your current password/.test(document.getElementById('change-password-error').textContent));
  await attempt('my old password', 'a new password');
  await page.waitForFunction(() => !document.getElementById('modal-change-password').classList.contains('open'));
  assert.deepEqual(await page.evaluate(() => window.__passwordChange), { password: 'a new password', current_password: 'my old password' });
});
