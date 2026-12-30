'use strict';
// Arabic and French: nothing on any page, report or dialog may stay in
// English, and changing language must never change saved data.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');

let ar, fr;
before(async () => {
  ar = await import('../src/i18n/ar.js');
  fr = await import('../src/i18n/fr.js');
});
after(shutdown);

const TABS = ['overview', 'add', 'list', 'recurring', 'categories', 'accounts', 'budgets', 'bills', 'tracker', 'stats', 'report', 'settings', 'profile'];

const { chromium, openApp, showTab } = require('./security/harness');
const openTab = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);

// Text that is right to keep in Latin letters: currencies, formats, names.
const KEPT = [
  'TDA Accounting', 'TDA', 'LBP', 'USD', 'XAU', 'PDF', 'CSV', 'JSON', 'JS', 'Excel', 'A4', 'oz', 'Supabase', 'README', 'md', 'xlsx', 'json', 'ics',
  'Cloudflare', 'Calendarific', 'Nager.Date', 'IPT', 'Coinbase', 'Netflix', 'Wi-Fi', 'Bluetooth',
  'Google Authenticator', 'GitHub', 'WhatsApp', 'Instagram', 'Facebook', 'Twitter', 'English', 'Français', 'http', 'https', 'name@example.com', 'you@example.com',
  'Internet', 'Tax', 'Designer', // typed by the user in the sample data
  'BTC', 'ETH', 'USDT', 'BNB', 'SOL', 'XRP', 'USDC', 'DOGE', 'ADA', 'TON', 'LTC', 'SHIB', 'EUR', 'GBP', 'SAR', 'AED', 'QAR', 'KWD', 'TRY', 'CAD', 'AUD',
  'thefuelprice.com', 'globalpetrolprices.com', 'calendarific.com/signup',
];
const englishLeft = (page) => page.evaluate((kept) => {
  const pattern = new RegExp('(?<![A-Za-z])(?:' + kept.map((k) => k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|') + ')(?![A-Za-z])', 'g');
  const skip = 'script, style, code, textarea, [translate="no"], [data-saved]';
  const left = new Set();
  const check = (text) => { if (/[A-Za-z]{2}/.test(text.replace(pattern, ''))) left.add(text.replace(/\s+/g, ' ').trim()); };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (!walker.currentNode.parentElement.closest(skip)) check(walker.currentNode.data);
  for (const name of ['placeholder', 'title', 'aria-label', 'alt', 'data-l']) {
    for (const el of document.querySelectorAll(`[${name}]`)) if (!el.closest('[translate="no"]')) check(el.getAttribute(name));
  }
  return [...left];
}, KEPT);

test('Arabic and French cover exactly the same phrases', () => {
  for (const part of ['names', 'dates', 'phrases']) {
    assert.deepEqual(Object.keys(ar[part]), Object.keys(fr[part]));
  }
});

test('nothing stays in English on any page, report or dialog', async () => {
  const { device, page } = await openSample({ lang: 'ar' });
  const found = new Set();
  const collect = async (where) => { for (const text of await englishLeft(page)) found.add(`${where}: ${text}`); };
  for (const tab of TABS) {
    await openTab(page, tab);
    await collect(tab);
  }
  await openTab(page, 'stats');
  for (const scope of ['day', 'month', 'year', 'range']) {
    await clickIn(page, `[data-scope="${scope}"]`);
    await collect('stats ' + scope);
  }
  await openTab(page, 'report');
  for (const type of ['financial', 'activity', 'combined']) {
    for (const scope of ['month', 'multi', 'year', 'all']) {
      await clickIn(page, `[data-reptype="${type}"]`);
      await page.evaluate((s) => {
        document.querySelector(`[data-repscope="${s}"]`).click();
        document.getElementById('btn-generate').click();
      }, scope);
      await collect(`${type} report, ${scope}`);
    }
  }
  assert.deepEqual([...found].filter((t, i, all) => all.findIndex((o) => o.split(': ').slice(1).join(': ') === t.split(': ').slice(1).join(': ')) === i), []);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('Arabic reads right to left; switching languages and back restores the English page', async () => {
  const { device, page } = await openSample({ lang: 'en' });
  // The daily fuel price check notes its own time in the background.
  const saved = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('accounting:') && !/appLanguage|fuelPricesSetting/.test(k))));
  const words = () => page.evaluate(() => {
    const all = [];
    const walker = document.createTreeWalker(document.getElementById('main-app'), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (walker.currentNode.data.trim()) all.push(walker.currentNode.data.replace(/\s+/g, ' '));
    return all;
  });
  const choose = async (lang) => {
    await clickIn(page, `#setting-language [data-lang="${lang}"]`);
    await until(() => page.evaluate((l) => document.documentElement.lang === l, lang), lang);
  };
  await openTab(page, 'settings');
  // The report's caption is filled in shortly after the page opens.
  await until(async () => (await words()).some((w) => w === 'Financial report'), 'the report caption');
  const [dataBefore, wordsBefore] = [await saved(), await words()];
  await choose('ar');
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
  assert.ok((await words()).includes('الإعدادات'));
  await choose('fr');
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'ltr');
  assert.ok((await words()).includes('Paramètres'));
  await choose('en');
  assert.deepEqual((await words()).filter((w, i) => w !== wordsBefore[i]), []);
  assert.deepEqual(await saved(), dataBefore);
  await device.close();
});

test('text the user typed is shown and saved as typed', async () => {
  const { device, page } = await openSample({ lang: 'ar' });
  await openTab(page, 'add');
  await page.fill('#f-amount', '12.5');
  await page.selectOption('#f-category', 'Food');
  await page.fill('#f-note', 'Settings');
  await page.selectOption('#f-account', 'a1');
  await clickIn(page, '#btn-add');
  const entry = await (async () => {
    await until(() => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:entries')).some((e) => e.note === 'Settings')), 'the entry');
    return page.evaluate(() => JSON.parse(localStorage.getItem('accounting:entries')).find((e) => e.note === 'Settings'));
  })();
  assert.equal(entry.category, 'Food');
  await openTab(page, 'list');
  const row = page.locator('.ledger-row', { hasText: 'Settings' }).first();
  assert.equal(await row.locator('.t').textContent(), 'طعام');
  assert.equal(await row.locator('.n').textContent(), 'Settings');
  await device.close();
});

test('nothing stays in English on the admin page and its windows', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const day = '2026-06-01T08:00:00Z';
  const user = (id, more) => ({ id, email: id + '@example.com', created_at: day, last_sign_in_at: day, email_confirmed_at: day, entryCount: 3, ...more });
  const { page, pageErrors } = await openApp(browser, {
    admin: true,
    kv: { profile: { username: 'Me' }, appLanguage: { lang: 'ar' } },
    users: [user('me', { is_admin: true }), user('one', { secondStep: true }), user('two', { secondStep: true, secondStepPausedUntil: new Date(Date.now() + 3e6).toISOString(), email_confirmed_at: null, last_sign_in_at: null }),
      user('three', { banned: true, ban_reason: 'spam', ban_until: '2027-01-01T00:00:00Z' })],
    userEntries: [{ id: 'e1', date: '2026-06-02', type: 'expense', amount: 5, currency: 'USD', category: 'Food', note: 'x' }],
    notifications: [{ id: 'n1', subject: 'Hello', body: 'Text', date: day, target: 'all', type: 'update' }],
  });
  await until(() => page.evaluate(() => document.documentElement.lang === 'ar'), 'Arabic');
  await showTab(page, 'admin');
  await until(() => page.locator('.admin-user-row .au-email').first().isVisible(), 'the user list');
  const mine = /@example\.(com|test)|spam|Hello/;
  const left = async () => (await englishLeft(page)).filter((text) => !mine.test(text) && !/^(me|one|two|three|Me|admin_users)$/.test(text));
  const found = await left();
  if (process.env.KEEP_FILES) await page.screenshot({ path: process.env.KEEP_FILES + '/admin.jpg', type: 'jpeg', fullPage: true });
  await page.locator('.admin-user-row', { hasText: 'one@' }).getByRole('button').first().click();
  await until(() => page.locator('#modal-admin-user').isVisible(), 'the account window');
  found.push(...await left());
  if (process.env.KEEP_FILES) await page.screenshot({ path: process.env.KEEP_FILES + '/admin-user.jpg', type: 'jpeg' });
  await page.click('[data-part="admin-user-part-access"]');
  await page.click('#admin-btn-pause-step');
  await page.waitForSelector('#modal-confirm.open');
  found.push(...await left());
  await page.click('#confirm-cancel');
  await page.click('#modal-admin-user-close');
  await page.locator('.admin-user-row', { hasText: 'two@' }).getByRole('button').first().click();
  await page.click('[data-part="admin-user-part-access"]');
  await until(() => page.locator('#admin-pause-words').isVisible(), 'the paused account');
  found.push(...await left());
  assert.deepEqual([...new Set(found)], []);
  assert.deepEqual(pageErrors, []);
});

test('reminders due today or tomorrow are translated', async () => {
  const { createTranslator } = await import('../src/i18n/translate.js');
  for (const lang of ['ar', 'fr']) {
    const { translate } = createTranslator(await import(`../src/i18n/${lang}.js`), { rtl: lang === 'ar' });
    for (const when of ['today', 'tomorrow', 'in 2 days']) {
      assert.doesNotMatch(translate(`Generator subscription ($45.00) is due ${when}.`), /due|day|tomorrow/, `${lang}: ${when}`);
    }
  }
});

for (const lang of ['ar', 'fr']) {
  test(`the entry form saves the real type while the page is in another language (${lang})`, async () => {
    const { device, page } = await openSample({ lang });
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:entries')));
    await openTab(page, 'add');
    // Expense comes second: pressing another type first is what used to go wrong.
    for (const [at, type] of [[1, 'income'], [0, 'expense'], [2, 'salary']]) {
      await page.locator('.type-toggle button').nth(at).click();
      await page.fill('#f-amount', '5');
      await page.fill('#f-note', 'typed ' + type);
      await page.selectOption('#f-account', 'a1');
      await clickIn(page, '#btn-add');
      await until(async () => (await stored()).some((e) => e.note === 'typed ' + type), type);
      assert.equal((await stored()).find((e) => e.note === 'typed ' + type).type, type);
    }
    await page.locator('.type-toggle button').nth(3).click();
    assert.equal(await page.isVisible('#f-to-account'), true);
    await device.close();
  });
}

test('entries saved with a translated type count as what they are', async () => {
  const entry = (id, type) => ({ id, type, date: '2026-12-27', currency: 'USD', amount: 10, category: 'Other', note: '', accountId: 'a1', rate: 89500 });
  const { device, page } = await openSample({ storage: { 'accounting:entries': JSON.stringify([entry('1', 'مصروف'), entry('2', 'dépense'), entry('3', 'راتب')]) } });
  await openTab(page, 'accounts');
  // Starts at 200: two expenses out, one salary in.
  assert.match(await page.locator('.acct-item[data-id="a1"] .acct-balance').textContent(), /190\.00/);
  await device.close();
});
