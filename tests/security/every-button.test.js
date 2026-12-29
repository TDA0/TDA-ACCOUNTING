// Fills an account with hidden code and presses every button on every page. New
// buttons, menus and windows are covered without adding them here.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, openApp, showTab } = require('./harness');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const evil = (where) => `"'><img src=x onerror="(window.__ran=window.__ran||[]).push('${where}')"><b class="injected" data-where="${where}">`;
const entry = (over) => ({ id: 'e1', date: TODAY, type: 'expense', category: 'Food', note: '', amount: 5, currency: 'USD', rate: 90000, ...over });

// Every text is hostile, while dates and amounts are real, so that the records
// take part in lists, totals and reports like any other.
const ACCOUNT = {
  profile: { username: evil('username'), jobTitle: evil('job'), avatar: 'data:image/png;base64,' + evil('avatar'), jobTitleHistory: [{ date: '2020-01-01', title: evil('job.title') }] },
  categories: { expense: ['Food', evil('category')], income: ['Gift', evil('income')] },
  accounts: [
    { id: evil('account.id'), name: evil('account.name'), type: 'cash', currency: 'USD', startingBalance: 100 },
    { id: 'a2', name: evil('account2.name'), type: evil('account2.type'), currency: 'LBP', startingBalance: 1e7 }
  ],
  entries: [
    entry({ id: evil('entry.id'), category: evil('category'), note: evil('entry.note'), accountId: evil('account.id'), receipt: { name: evil('receipt.name'), type: evil('receipt.type'), dataUrl: 'data:' + evil('receipt.file') } }),
    entry({ id: 't', type: 'transfer', category: 'Transfer', accountId: evil('account.id'), toAccountId: 'a2', toCurrency: 'LBP', toAmount: 9e5, note: evil('transfer.note') }),
    entry({ id: 't-fee', category: 'Fees', accountId: evil('account.id'), amount: 1 }),
    entry({ id: 'i', type: 'income', category: evil('income'), amount: 500, accountId: evil('account.id') })
  ],
  budgets: { overallUSD: 100, overallLBP: 1e6, categories: [{ id: evil('budget.id'), category: evil('category'), usd: 3, lbp: 5e5 }] },
  recurring: ['expense', 'income', 'salary'].map((type) => ({ id: evil('rule.id.' + type), name: evil('rule.name.' + type), type, category: evil('category'), amount: 5, currency: 'USD', frequency: 'monthly', accountId: evil('account.id'), startDate: '2026-01-05', nextDate: '2999-01-05', active: type !== 'income' })),
  bills: ['daily', 'monthly', 'yearly'].map((frequency) => ({ id: evil('bill.id.' + frequency), name: evil('bill.name.' + frequency), category: evil('category'), amount: 5, currency: 'USD', frequency, dueDay: 28, dueMonth: 12, accountId: evil('account.id'), paidPeriods: {}, createdAt: '2026-01-01' })),
  activityTypes: [{ id: evil('activity.id'), icon: evil('activity.icon'), name: evil('activity.name'), color: '#123456', enabled: true }, { id: 'holiday', icon: evil('holiday.icon'), name: evil('holiday.type'), color: '#9C4438', enabled: true }],
  activityRecords: { [TODAY]: { activities: [evil('activity.id'), 'holiday'], note: evil('day.note'), holidays: [evil('holiday.name')] } },
  birthdays: [{ id: evil('birthday.id'), name: evil('birthday.name'), who: 'family', day: +TODAY.slice(8), month: +TODAY.slice(5, 7), year: 1990, enabled: true }]
};
const NOTIFICATIONS = [{ id: evil('message.id'), subject: evil('message.subject'), body: evil('message.body'), targets: [evil('message.target')], created_at: TODAY }];

const LEAVES_THE_PAGE = 'logout|sign-?out|download|export|excel|csv|print';
// Presses a button that was not pressed yet and says which one, or null when none is
// left. What the last press brought up goes first, before another press closes it.
const pressNext = (page, pressed) => page.evaluate(([skip, done]) => {
  const nameOf = (button) => {
    const row = button.closest('[data-id], [data-billid]')?.dataset ?? {};
    return [button.id || button.className, ...Object.values(button.dataset), 'of', row.id ?? row.billid, 'in', button.closest('.modal-overlay')?.id].join(' ');
  };
  const shown = [...document.querySelectorAll('.modal-overlay.open button, .modal-overlay.open summary, .panel.active button, .panel.active summary')]
    .filter((button) => !button.disabled && button.getClientRects().length);
  const seen = window.__seen ??= new WeakSet();
  const next = [...shown.filter((button) => !seen.has(button)), ...shown.filter((button) => seen.has(button))]
    .find((button) => !done.includes(nameOf(button)) && !new RegExp(skip, 'i').test(nameOf(button)));
  shown.forEach((button) => seen.add(button));
  const name = next && nameOf(next);
  next?.click();
  return name ?? null;
}, [LEAVES_THE_PAGE, pressed]);

async function pressEverything(page, tabs) {
  let total = 0;
  for (const tab of tabs) {
    await showTab(page, tab);
    const pressed = [];
    for (let name = 'opening the page'; name && pressed.length < 150; name = await pressNext(page, pressed)) {
      pressed.push(name);
      // Some buttons lead to another page, which has a turn of its own.
      if (!(await page.evaluate((id) => document.getElementById(id).classList.contains('active'), `panel-${tab}`))) await showTab(page, tab);
      await page.waitForTimeout(20); // an injected picture needs a moment to fail
      const found = await page.evaluate(() => [...(window.__ran || []), ...[...document.querySelectorAll('.injected, img[src="x"]')].map((el) => el.dataset.where || el.outerHTML.slice(0, 100))]);
      assert.deepEqual(found, [], `hidden code came through on ${tab}, after ${name}`);
    }
    total += pressed.length;
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.open').forEach((el) => el.classList.remove('open')));
  }
  return total;
}

for (const tabs of [['add', 'list', 'recurring', 'bills', 'budgets', 'accounts', 'categories'], ['overview', 'stats', 'tracker', 'report', 'profile', 'settings']]) {
  test(`no button runs code hidden in an account: ${tabs.join(', ')}`, async () => {
    const { page, pageErrors } = await openApp(browser, { kv: ACCOUNT, notifications: NOTIFICATIONS });
    const total = await pressEverything(page, tabs);
    assert.ok(total > 60, `only ${total} buttons were found`);
    assert.deepEqual(pageErrors, []);
  });
}

test('no button on the Admin page runs code hidden in other accounts', async () => {
  const users = [1, 2, 3].map((n) => ({ id: evil('user.id' + n), email: evil('user.email' + n), created_at: TODAY, last_sign_in_at: TODAY, banned: n === 2, ban_reason: evil('ban.reason'), ban_until: TODAY, entryCount: 3 }));
  const { page, pageErrors } = await openApp(browser, {
    admin: true, users, notifications: NOTIFICATIONS,
    answers: {
      user_photos: [{ photos: Object.fromEntries(users.map((u) => [u.id, 'data:image/png;base64,' + evil('photo')])) }],
      get_user_data: [{ entries: ACCOUNT.entries, entriesUpdatedAt: 'v1', categories: ACCOUNT.categories, profile: ACCOUNT.profile }]
    }
  });
  await page.waitForSelector('#profile-info .sync-badge.admin', { state: 'attached' });
  await showTab(page, 'admin');
  await page.waitForSelector('.au-avatar img', { state: 'attached' });
  assert.ok(await pressEverything(page, ['admin']) > 15);
  assert.deepEqual(pageErrors, []);
});
