// A page that is already open when something about its account's security changes elsewhere.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDevice, login, ready, shutdown, submitForm, textOf, until, visible, clickIn } = require('../support/app');
const { FakeSupabase } = require('../support/fake-supabase');

after(shutdown);
const ME = 'me@example.test';
async function withPausedAccount(run) {
  const server = new FakeSupabase();
  const me = server.addUser(ME);
  server.seed(me.id, { profile: { username: 'Me' }, accounts: { list: [{ id: 'a1', name: 'Cash', type: 'cash', currency: 'USD', startingBalance: 500 }], legacyMigrated: true, startingCashAdded: true }, entries: [{ id: 'e1', date: '2026-01-02', type: 'expense', category: 'Food', amount: 5, currency: 'USD', rate: 90000 }] });
  server.addPhone(me);
  const pause = (ms) => { me.app_metadata = { ...me.app_metadata, second_step_paused_until: new Date(Date.now() + ms).toISOString() }; };
  pause(60_000);
  const device = await openDevice(server, { motion: false });
  try { await run({ server, me, device, endPause: () => pause(-1000) }); } finally { await device.close(); }
}
const lookAgain = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const asked = (page) => until(() => visible(page, 'code-screen'), 'the question for a code');

test('when the pause ends, an open page asks for the code and keeps what was being typed', () => withPausedAccount(async ({ server, me, device, endPause }) => {
  const page = await login(device, ME);
  await lookAgain(page);
  await page.waitForTimeout(300);
  assert.equal(await visible(page, 'code-screen'), false, 'not while it is paused');
  await clickIn(page, '.tab-btn[data-tab="add"]');
  await page.fill('#f-note', 'half typed');
  await clickIn(page, '#btn-footer-support'); // a window is open over the page
  endPause();
  await lookAgain(page);
  await asked(page);
  assert.equal(await visible(page, 'main-app'), false);
  assert.equal(await visible(page, 'modal-contact'), false);
  assert.equal(await textOf(page, '#code-leave'), 'Use another account');
  await lookAgain(page); // asked once, however often it is checked
  await page.fill('#code-input', '999999');
  await until(async () => /not right/.test(await textOf(page, '#code-error')), 'the refusal');
  assert.equal(await visible(page, 'main-app'), false);
  await page.fill('#code-input', '123456');
  await until(() => visible(page, 'modal-contact'), 'the page as it was');
  assert.equal(await visible(page, 'code-screen'), false);
  await page.click('#modal-contact-close');
  assert.equal(await page.inputValue('#f-note'), 'half typed');
  await submitForm(page, { 'f-amount': '12', 'f-account': 'a1' }, 'btn-add');
  await until(() => server.snapshot(me.id).entries.length === 2, 'the entry to be saved');
  await lookAgain(page);
  await page.waitForTimeout(300);
  assert.equal(await visible(page, 'code-screen'), false);
  assert.deepEqual(page.problems, []);
}));

test('a check that fails neither asks nor opens anything', () => withPausedAccount(async ({ server, device, endPause }) => {
  const page = await login(device, ME);
  endPause();
  await lookAgain(page);
  await asked(page);
  const handle = server.handle;
  server.handle = async () => 'offline';
  await lookAgain(page);
  await page.waitForTimeout(300);
  assert.equal(await visible(page, 'code-screen'), true);
  assert.equal(await visible(page, 'main-app'), false);
  server.handle = handle;
}));

test('an admin in the account is offered the way back to their own', () => withPausedAccount(async ({ server, me, device, endPause }) => {
  const admin = server.addUser('admin@example.test');
  const page = await login(device, ME);
  const own = server.session(admin);
  await page.evaluate((s) => sessionStorage.setItem('tda_impersonation', JSON.stringify(s)), { access_token: own.access_token, refresh_token: own.refresh_token, adminEmail: admin.email, targetId: me.id, targetEmail: ME });
  endPause();
  await lookAgain(page);
  await asked(page);
  assert.equal(await textOf(page, '#code-leave'), 'Back to my account');
  const reloaded = page.waitForEvent('load');
  await page.click('#code-leave');
  await reloaded;
  await ready(page);
  assert.match(await textOf(page, '#profile-info'), /admin@example\.test/);
}));

test('a PIN that is set in one tab is known in the other, and is not replaced there without being typed', async () => {
  const device = await openDevice({ handle: async () => ({ status: 500, body: {} }) }, { motion: false });
  const tabs = [await device.newTab(), await device.newTab()];
  for (const page of tabs) {
    await clickIn(page, '#auth-skip');
    await ready(page);
    await clickIn(page, '.tab-btn[data-tab="settings"]');
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.open').forEach((m) => m.classList.remove('open')));
  }
  const [first, second] = tabs;
  await second.click('#pin-choose');
  await first.bringToFront();
  await first.click('#pin-choose');
  await first.keyboard.type('2580');
  await first.keyboard.type('2580');
  await until(() => visible(first, 'pin-window-done'), 'the PIN to be on');
  await until(() => second.isChecked('#pin-toggle'), 'the other tab to know');
  assert.equal(await visible(second, 'modal-pin'), false, 'its window for a first PIN is closed');
  assert.equal(await visible(second, 'btn-lock'), true);
  await second.bringToFront();
  await second.click('#pin-toggle');
  assert.equal(await textOf(second, '#pin-window-title'), 'Turn off the PIN');
  assert.deepEqual([...first.problems, ...second.problems], []);
  await device.close();
});
