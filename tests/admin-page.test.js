'use strict';
// The Admin page: the list of accounts, the window of one account and the cards beside the list.
// tests/security covers what an admin may do and what is refused.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, openApp, showTab } = require('./security/harness');
const layoutProblems = require('./support/layout-check');

let browser;
before(async () => { browser = await chromium.launch(); });
after(() => browser.close());

const DAY = 864e5;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const user = (id, days, more) => ({ id, email: `${id}@example.test`, created_at: ago(days), last_sign_in_at: ago(days / 2), email_confirmed_at: ago(days), entryCount: days, ...more });
const people = () => [
  user('me', 300, { isAdmin: true }), user('banned', 3, { banned: true, ban_reason: 'Spam', ban_until: null }), user('waiting', 4, { email_confirmed_at: null }),
  ...Array.from({ length: 25 }, (_, i) => user('person' + String(i).padStart(2, '0'), 10 + i)),
];
const entries = (n) => Array.from({ length: n }, (_, i) => ({ id: 'e' + i, date: ago(i).slice(0, 10), type: 'expense', currency: 'USD', amount: i + 1, category: i === 40 ? 'Travel' : 'Food', note: '', rate: 90000 }));

async function openAdmin(state = {}) {
  const { page, pageErrors } = await openApp(browser, { admin: true, users: people(), userEntries: entries(45), ...state });
  page.pageErrors = pageErrors;
  await page.waitForSelector('#profile-info .sync-badge.admin', { state: 'attached' });
  await showTab(page, 'admin');
  await page.waitForSelector('#admin-users-list > :not(.adm-skel)');
  return page;
}
const rows = (page) => page.$$eval('.admin-user-row', (all) => all.map((row) => row.dataset.id));
const calls = (page, action) => page.evaluate((name) => window.__calls.filter((c) => c.action === name), action);
const openAccount = async (page, id) => {
  await page.click(`.admin-user-row[data-id="${id}"] .admin-view-btn`);
  await page.waitForSelector('#admin-user-entries .ledger-row');
};
const setOnline = (page, id, on) => page.evaluate(([key, here]) => {
  if (here) window.__presence[key] = [{}]; else delete window.__presence[key];
  window.__syncPresence();
}, [id, on]);

test('the green card adds up, and its figures end at the exact numbers', async () => {
  const page = await openAdmin();
  await page.waitForFunction(() => document.getElementById('admin-entries').textContent === '857');
  const text = (id) => page.textContent('#' + id);
  assert.equal(await text('admin-total'), '28');
  assert.deepEqual(await page.$$eval('#admin-mix-names b', (all) => all.map((b) => b.textContent)), ['26', '1', '1']);
  assert.equal(await text('admin-active'), '27');
  assert.equal(await text('admin-top'), 'me@example.test');
  assert.equal(await text('admin-top-entries'), '300 entries');
  assert.equal(await text('admin-entries-each'), '31 per account');
  await page.close();
});

test('choices, search and order change the list; "Show more" adds to it', async () => {
  const page = await openAdmin();
  assert.equal((await rows(page)).length, 15);
  await page.click('#admin-users-list .adm-more');
  assert.equal((await rows(page)).length, 28);
  const filter = (name) => page.click(`#admin-user-filter [data-filter="${name}"]`);
  await filter('banned');
  assert.deepEqual(await rows(page), ['banned']);
  assert.equal(await page.getAttribute('[data-filter="banned"]', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('[data-filter="all"]', 'aria-pressed'), 'false');
  await filter('unconfirmed');
  assert.deepEqual(await rows(page), ['waiting']);
  await filter('admins');
  assert.deepEqual(await rows(page), ['me']);
  await filter('all');
  await page.selectOption('#admin-user-sort', 'entries-desc');
  assert.deepEqual((await rows(page)).slice(0, 2), ['me', 'person24']);
  await page.fill('#admin-user-search', 'person07');
  await page.waitForFunction(() => document.querySelectorAll('.admin-user-row').length === 1);
  await page.fill('#admin-user-search', 'nobody like this');
  await page.waitForFunction(() => /No accounts match/.test(document.getElementById('admin-users-list').textContent));
  await page.close();
});

test('someone coming online changes the dots and the count, and leaves an open menu open', async () => {
  const page = await openAdmin();
  await page.click('.admin-user-row[data-id="banned"] .adm-menu-btn');
  await setOnline(page, 'waiting', true);
  assert.ok(await page.isVisible('.admin-user-row[data-id="waiting"] .adm-on'));
  assert.ok(await page.isVisible('.admin-user-row[data-id="banned"] .adm-menu'));
  await page.waitForFunction(() => document.getElementById('admin-online').textContent === '2');
  assert.equal(await page.locator('.adm-face').count(), 2);
  await setOnline(page, 'waiting', false);
  assert.equal(await page.locator('.admin-user-row[data-id="waiting"] .adm-on').count(), 0);
  await page.click('.adm-face');
  assert.ok(await page.isVisible('#modal-admin-user.open'));
  await page.close();
});

test('accounts show their own photo, once it is there; without one the letter stays', async () => {
  const photo = (colour) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9" fill="${colour}"/></svg>`)}`;
  const page = await openAdmin({
    kv: { profile: { username: 'Me', avatar: photo('red') } },
    answers: {
      user_photos: [{ photos: { waiting: photo('blue'), banned: 'https://example.test/tracker.png' } }, { photos: { banned: photo('green') } }],
      get_user_data: [{ entries: entries(3), profile: { avatar: photo('gold') } }],
    },
  });
  const shown = (id, where = '#admin-users-list') => page.evaluate(([w, i]) => document.querySelector(`${w} .au-avatar[data-user="${i}"] img`)?.getAttribute('src') ?? null, [where, id]);
  await page.waitForSelector('[data-user="waiting"] img');
  assert.equal(await shown('waiting'), photo('blue'));
  assert.equal(await shown('banned'), null, 'an address is never loaded');
  assert.equal(await page.textContent('#admin-users-list [data-user="banned"]'), 'B');
  const asked = await calls(page, 'user_photos');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].userIds.length, 15, 'only the accounts on the screen');
  assert.ok(!asked[0].userIds.includes('me'));
  assert.equal(await shown('me', '#admin-online-people'), photo('red'), 'the admin\'s own is already here');
  await page.click('.admin-user-row[data-id="banned"] .adm-menu-btn');
  await setOnline(page, 'waiting', true);
  assert.equal(await shown('waiting', '#admin-online-people'), photo('blue'));
  assert.equal((await calls(page, 'user_photos')).length, 1, 'not asked for again');
  await page.keyboard.press('Escape');
  await openAccount(page, 'person00');
  await page.waitForSelector('#admin-user-avatar img');
  assert.equal(await shown('person00', '#admin-user-avatar'), photo('gold'));
  await page.click('#modal-admin-user-close');
  await page.click('#admin-refresh-users');
  await page.waitForSelector('#admin-users-list [data-user="banned"] img');
  assert.equal(await shown('waiting'), null, 'a photo that was removed goes');
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});

test('when photos cannot load, the page works with letters', async () => {
  const page = await openAdmin({ answers: { user_photos: [{ status: 400, body: { error: 'Unknown action.' } }] } });
  await page.waitForFunction(() => window.__calls.some((c) => c.action === 'user_photos'));
  assert.equal(await page.locator('.au-avatar img').count(), 0);
  assert.equal((await rows(page)).length, 15);
  assert.doesNotMatch(await page.textContent('#admin-log-list, #panel-admin'), /Unknown action/);
  await page.close();
});

test('the menu of an account works with the keyboard and stays on the screen', async () => {
  const page = await openAdmin();
  await page.focus('.admin-user-row[data-id="person00"] .adm-menu-btn');
  await page.keyboard.press('Enter');
  const focused = () => page.evaluate(() => document.activeElement.className);
  assert.match(await focused(), /admin-login-as-btn/);
  await page.keyboard.press('ArrowDown');
  assert.match(await focused(), /admin-reset-btn/);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  assert.match(await focused(), /admin-ban-btn/);
  await page.keyboard.press('Escape');
  assert.match(await focused(), /adm-menu-btn/);
  assert.equal(await page.locator('.adm-menu:not([hidden])').count(), 0);
  // A row at the bottom edge opens its menu upwards.
  await page.evaluate(() => {
    const button = document.querySelector('.admin-user-row[data-id="person05"] .adm-menu-btn');
    window.scrollBy({ top: button.getBoundingClientRect().bottom - innerHeight + 10, behavior: 'instant' });
    button.click();
  });
  const box = await page.locator('.admin-user-row[data-id="person05"] .adm-menu').evaluate((el) => ({ top: el.offsetParent.getBoundingClientRect().top + el.offsetTop, height: el.offsetHeight }));
  assert.ok(box.top + box.height <= 900, JSON.stringify(box));
  await page.close();
});

test('chosen accounts bring up the bar, which writes to exactly those', async () => {
  const page = await openAdmin();
  assert.equal(await page.isVisible('#admin-bulk'), false);
  await page.click('.admin-user-row[data-id="banned"] .au-pick');
  await page.click('.admin-user-row[data-id="waiting"] .au-pick');
  assert.equal(await page.textContent('#admin-bulk-count'), '2 selected');
  assert.equal(await page.isVisible('#modal-admin-user.open'), false, 'choosing does not open the account');
  await page.click('#admin-bulk-notify');
  await page.fill('#notify-subject', 'Hello');
  await page.fill('#notify-body', 'Text');
  await page.click('#notify-send');
  await page.waitForFunction(() => window.__calls.some((c) => c.action === 'send_notification'));
  const [sent] = await calls(page, 'send_notification');
  assert.deepEqual(sent.targets.toSorted(), ['banned@example.test', 'waiting@example.test']);
  await page.waitForSelector('#modal-admin-notify.open', { state: 'detached' });
  await page.click('#admin-bulk-clear');
  await page.waitForSelector('#admin-bulk', { state: 'hidden' });
  await page.close();
});

test('the account window: its parts, long lists, search, and deleting an entry', async () => {
  const page = await openAdmin();
  await openAccount(page, 'person00');
  const shown = () => page.locator('#admin-user-entries .ledger-row').count();
  assert.equal(await shown(), 30);
  await page.click('#admin-user-entries .adm-more');
  assert.equal(await shown(), 45);
  await page.fill('#admin-entry-search', 'travel');
  assert.equal(await shown(), 1);
  await page.fill('#admin-entry-search', '');
  await page.click('.admin-entry-del >> nth=0');
  assert.deepEqual(await calls(page, 'save_user_entries'), [], 'the first press only asks');
  await page.click('.admin-entry-del >> nth=0');
  await page.waitForFunction(() => !document.querySelector('#admin-user-entries [data-id="e0"]'));
  assert.equal((await calls(page, 'save_user_entries'))[0].entries.length, 44);

  await page.click('.admin-entry-edit >> nth=0');
  assert.equal(await page.inputValue('#admin-e-amount'), '2');
  await page.click('#admin-e-cancel-edit');
  await page.waitForSelector('#admin-e-form', { state: 'hidden' });

  await page.click('.adm-figures-more');
  assert.ok(await page.isVisible('#admin-user-summary >> text=Savings rate'));
  await page.click('[data-part="admin-user-part-moderation"]');
  assert.equal(await page.isVisible('#admin-user-part-entries'), false);
  assert.ok(await page.isVisible('#admin-btn-ban'));
  // The next account starts at the first part again.
  await page.click('#modal-admin-user-close');
  await openAccount(page, 'person01');
  assert.ok(await page.isVisible('#admin-user-part-entries'));
  assert.equal(await shown(), 30);
  await page.close();
});

test('every action in the window reaches the server for the account that is open', async () => {
  const page = await openAdmin();
  await openAccount(page, 'person00');
  const press = async (id, action, more = {}) => {
    await page.click('#' + id);
    if (more.type) await page.fill('#confirm-type', more.type);
    if (more.confirm) await page.click('#confirm-ok');
    await page.waitForFunction((name) => window.__calls.some((c) => c.action === name), action);
    assert.equal((await calls(page, action))[0].userId, 'person00', action);
    await page.waitForFunction((el) => document.getElementById(el).getAttribute('aria-busy') !== 'true', id);
  };
  await page.click('[data-part="admin-user-part-access"]');
  await press('admin-btn-signout', 'sign_out_user');
  await press('admin-btn-resend-confirm', 'resend_confirmation');
  await press('admin-btn-toggle-admin', 'set_admin');
  await page.waitForFunction(() => document.getElementById('admin-btn-toggle-admin').textContent === 'Remove admin');
  assert.ok(await page.isVisible('#admin-user-part-access'), 'stays on the same part');
  await page.click('#admin-btn-set-password');
  await page.fill('#admin-setpw-value', 'long enough');
  await press('admin-setpw-submit', 'admin_set_password');
  await page.click('[data-part="admin-user-part-moderation"]');
  await page.click('#admin-btn-ban');
  await page.fill('#admin-ban-reason', 'Testing');
  await press('admin-ban-submit', 'ban_user');
  await page.waitForSelector('#admin-btn-unban', { state: 'visible' });
  assert.match(await page.textContent('#admin-user-ban-box'), /Testing/);
  await press('admin-btn-unban', 'unban_user');
  await page.waitForSelector('#admin-btn-ban', { state: 'visible' });
  await press('admin-btn-wipe', 'wipe_user_data', { confirm: true });
  await press('admin-btn-delete-user', 'delete_user', { confirm: true, type: 'person00@example.test' });
  await page.waitForSelector('#modal-admin-user.open', { state: 'detached' });
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});

test('an admin cannot act on their own account', async () => {
  const page = await openAdmin();
  await page.click('[data-filter="admins"]');
  await openAccount(page, 'me');
  await page.click('[data-part="admin-user-part-moderation"]');
  assert.ok(await page.isVisible('#admin-user-part-moderation [data-own-account]'));
  for (const id of ['ban', 'wipe', 'delete-user']) assert.ok(await page.isDisabled('#admin-btn-' + id), id);
  await page.close();
});

test('a sent notification can be opened again, and taken back', async () => {
  const note = (id, days, targets) => ({ id, subject: 'About ' + id, body: 'Text', date: ago(days), created_at: ago(days), targets });
  const page = await openAdmin({ notifications: [note('n1', 1, ['all']), note('n2', 2, ['a@x.test', 'b@x.test', 'c@x.test', 'd@x.test'])] });
  await page.waitForSelector('.adm-msg');
  assert.deepEqual(await page.$$eval('.adm-msg__to', (all) => all.map((el) => el.textContent.trim())), ['All users', 'a@x.test, b@x.test and 2 more']);
  await page.click('.admin-notif-edit >> nth=1');
  assert.equal(await page.inputValue('#notify-subject'), 'About n2');
  await page.click('#modal-admin-notify-close');
  await page.click('.admin-notif-delete >> nth=0');
  await page.click('#confirm-ok');
  await page.waitForFunction(() => window.__calls.some((c) => c.action === 'delete_notification'));
  assert.equal((await calls(page, 'delete_notification'))[0].id, 'n1');
  await page.close();
});

test('when the list cannot load, the page says so and tries again', async () => {
  const page = await openAdmin({ answers: { list_users: [{ status: 500, body: { error: 'timeout' } }, { users: people() }] } });
  assert.match(await page.textContent('#admin-users-list'), /timeout/);
  assert.equal(await page.isVisible('#admin-summary'), false);
  await page.click('.adm-retry');
  await page.waitForSelector('.admin-user-row');
  assert.ok(await page.isVisible('#admin-summary'));
  await page.close();
});

test('nothing is cut off or covered, from a small phone to a wide screen, in all languages', async () => {
  for (const [lang, width] of [['en', 360], ['ar', 360], ['fr', 390], ['fr', 800], ['ar', 1200], ['en', 1440]]) {
    const page = await openAdmin({ kv: { profile: { username: 'Me' }, appLanguage: { lang } } });
    await page.waitForFunction((l) => document.documentElement.lang === l, lang);
    await page.setViewportSize({ width, height: 800 });
    // What scrolls inside its own box is not cut off, and the picture and its check mark share a place.
    await page.addStyleTag({ content: '#toast, .adm-filters, .adm-search kbd { display: none !important; } .adm-tabs { position: static !important; }' });
    await page.waitForFunction(() => !document.querySelector('.is-loading') && !document.getAnimations().some((a) => a.playState === 'running' && a.timeline === document.timeline && a.effect.getComputedTiming().iterations !== Infinity));
    assert.deepEqual(await page.evaluate(layoutProblems), [], `${lang} ${width}`);
    await openAccount(page, 'banned');
    for (const part of ['entries', 'access', 'moderation']) {
      await page.click(`[data-part="admin-user-part-${part}"]`);
      await page.waitForTimeout(450);
      assert.deepEqual(await page.evaluate(layoutProblems), [], `${lang} ${width}, ${part}`);
    }
    await page.close();
  }
});

test('Enter searches the accounts that are loaded, by email or ID, and the figures stay those of all', async () => {
  const page = await openAdmin({ users: [...people(), user('short', 1, { email: 'someone@example.test' })] });
  await page.waitForFunction(() => document.getElementById('admin-total').textContent === '29'); // it counts up
  await page.click('.admin-user-row[data-id="banned"] .adm-chk');
  for (const words of ['short', 'someone@']) {
    await page.fill('#admin-user-search', words);
    await page.press('#admin-user-search', 'Enter');
    assert.deepEqual(await rows(page), ['short']);
    assert.equal(await page.textContent('#admin-total'), '29');
    assert.equal(await page.textContent('[data-filter="all"] b'), '29');
  }
  assert.equal((await calls(page, 'list_users')).length, 1);
  await page.fill('#admin-user-search', '');
  await page.waitForFunction(() => document.querySelectorAll('.admin-user-row').length > 1);
  assert.equal(await page.isChecked('.admin-user-row[data-id="banned"] .adm-chk'), true);
  await page.close();
});

test('at the end of the page the bar marks the last part, also when it is short', async () => {
  const page = await openAdmin({ users: people().slice(0, 1) });
  await page.setViewportSize({ width: 768, height: 1024 });
  const marked = () => page.textContent('#admin-jump .on');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForFunction(() => document.querySelector('#admin-jump .on').dataset.part === 'admin-part-log');
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForFunction(() => document.querySelector('#admin-jump .on').dataset.part === 'admin-part-users');
  await page.click('#admin-jump [data-part="admin-part-log"]');
  await page.waitForTimeout(1300);
  await page.evaluate(() => scrollBy(0, -3));
  await page.waitForTimeout(200);
  assert.equal(await marked(), 'Activity');
  await page.close();
});
