// Two-step sign-in, with the real supabase-js against a stand-in for Supabase.
const { test, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDevice, login, ready, shutdown, submitLogin, textOf, until, visible, clickIn } = require('../support/app');
const { FakeSupabase } = require('../support/fake-supabase');

const ME = 'me@example.test';
let server, device, me;
beforeEach(async () => {
  server = new FakeSupabase();
  me = server.addUser(ME);
  server.seed(me.id, { profile: { username: 'Me' }, entries: [{ id: 'e1', date: '2026-01-02', type: 'expense', category: 'Food', amount: 5, currency: 'USD', rate: 90000 }] });
  device = await openDevice(server, { motion: false });
});
afterEach(() => device.close());
after(shutdown);

const asked = (page) => until(() => visible(page, 'code-screen'), 'the question for a code');
const openWindow = async (page) => {
  await clickIn(page, '.tab-btn[data-tab="profile"]');
  await page.click('#btn-second-step');
  await page.waitForSelector('#modal-second-step.open');
};
const isOn = () => (me.factors || []).some((f) => f.status === 'verified');

test('turning it on needs a right code, and leaves no key on the page', async () => {
  const page = await login(device, ME);
  await openWindow(page);
  assert.equal(await textOf(page, '#second-step-key'), 'MADEUPSETUPKEY');
  assert.match(await page.getAttribute('#second-step-link', 'href'), /^otpauth:\/\/totp\//);
  assert.ok(await page.evaluate(() => document.getElementById('second-step-picture').decode().then(() => true)), 'the picture may be shown');
  await page.fill('#second-step-code', '12');
  await page.click('#second-step-save');
  assert.match(await textOf(page, '#second-step-error'), /Type the 6 digits/);
  await page.fill('#second-step-code', '000000');
  await page.click('#second-step-save');
  await until(async () => /not right/.test(await textOf(page, '#second-step-error')), 'the refusal');
  assert.equal(isOn(), false);
  await page.click('#second-step-cancel');
  assert.equal(await textOf(page, '#second-step-key'), '');
  await openWindow(page); // what was started before does not stand in the way
  await page.fill('#second-step-code', '١٢٣ ٤٥٦');
  await page.click('#second-step-save');
  await until(isOn, 'it to be on');
  await until(async () => !(await page.locator('#modal-second-step.open').count()), 'the window to close');
  assert.equal(await textOf(page, '#second-step-key'), '');
  await page.reload();
  await ready(page);
  assert.equal(await visible(page, 'code-screen'), false, 'this device has given its code');
  assert.deepEqual(page.problems, []);
});

test('a stolen password alone shows nothing and saves nothing', async () => {
  server.addPhone(me);
  const page = await device.newTab();
  await submitLogin(page, ME);
  await asked(page);
  const nothingShown = async () => {
    assert.equal(await visible(page, 'main-app'), false);
    assert.equal(await page.evaluate(() => document.getElementById('list-count')?.textContent.includes('1') ?? false), false);
  };
  await nothingShown();
  await page.fill('#code-input', '999999');
  await until(async () => /not right/.test(await textOf(page, '#code-error')), 'the refusal');
  await page.reload(); // the session is kept, and still owes its code
  await asked(page);
  await nothingShown();
  assert.deepEqual([server.writes, server.refused], [[], undefined], 'the site did not even ask for the data');
  await page.fill('#code-input', '123456'); // goes on by itself at the sixth digit
  await ready(page);
  assert.match(await textOf(page, '#profile-info'), /me@example\.test/);
  assert.deepEqual(page.problems, []);
});

test('leaving the question goes back to the sign-in page', async () => {
  server.addPhone(me);
  const page = await device.newTab();
  await submitLogin(page, ME);
  await asked(page);
  const reloaded = page.waitForEvent('load'); // leaving opens a fresh page, after the sign-in page is already shown
  await page.click('#code-leave');
  await reloaded;
  await until(() => visible(page, 'auth-email'), 'the sign-in page');
  await page.reload();
  await until(() => visible(page, 'auth-email'), 'the sign-in page, still');
});

test('a device that does not know yet is refused, never shown an empty account', async () => {
  const page = await login(device, ME);
  const before = server.snapshot(me.id);
  server.addPhone(me); // turned on elsewhere
  await page.reload();
  await until(async () => (await visible(page, 'code-screen')) || (await visible(page, 'load-error-screen')), 'the question or the refusal');
  assert.deepEqual(server.snapshot(me.id), before);
});

test('turning it off takes a code as well', async () => {
  server.addPhone(me);
  const page = await device.newTab();
  await submitLogin(page, ME);
  await asked(page);
  await page.fill('#code-input', '123456');
  await ready(page);
  await openWindow(page);
  assert.equal(await visible(page, 'second-step-setup'), false);
  await page.fill('#second-step-code', '000000');
  await page.click('#second-step-save');
  await until(async () => /not right/.test(await textOf(page, '#second-step-error')), 'the refusal');
  assert.equal(isOn(), true);
  await page.fill('#second-step-code', '123456');
  await page.click('#second-step-save');
  await until(() => !isOn(), 'it to be off');
});

test('the Admin page stays shut until two-step sign-in is on, then opens', async () => {
  const seen = [];
  server.adminActions = ({ action }, { aal }) => {
    seen.push(`${action} ${aal}`);
    if (action === 'whoami') return { status: 200, body: { isAdmin: true, secondStep: aal === 'aal2' } };
    return aal === 'aal2' ? { status: 200, body: { users: [{ id: me.id, email: ME, created_at: '2026-01-01T00:00:00Z', secondStep: true }], photos: {} } } : { status: 403, body: { error: 'no' } };
  };
  const page = await login(device, ME);
  await until(() => page.evaluate(() => !document.getElementById('nav-admin-tab').hidden), 'the Admin tab');
  await clickIn(page, '#nav-admin-tab');
  assert.equal(await visible(page, 'admin-second-step'), true);
  assert.equal(await visible(page, 'admin-summary'), false);
  assert.deepEqual(seen.filter((s) => !s.startsWith('whoami')), [], 'nothing is asked for before');
  await page.click('#btn-admin-second-step');
  await page.waitForSelector('#modal-second-step.open');
  await page.fill('#second-step-code', '123456');
  await page.click('#second-step-save');
  await page.waitForSelector('.admin-user-row');
  assert.equal(await visible(page, 'admin-second-step'), false);
  assert.deepEqual(page.problems, []);
});
