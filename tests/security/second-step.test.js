// Two-step sign-in, with the real supabase-js against a stand-in for Supabase.
const { test, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDevice, login, ready, shutdown, submitLogin, textOf, until, visible, clickIn } = require('../support/app');
const layoutProblems = require('../support/layout-check');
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
const next = (page) => page.click('#second-step-save');
const isOn = () => (me.factors || []).some((f) => f.status === 'verified');

test('turning it on needs a right code, and leaves no key on the page', async () => {
  const page = await login(device, ME);
  await openWindow(page);
  assert.match(await page.getAttribute('#second-step-link', 'href'), /^otpauth:\/\/totp\//);
  assert.ok(await page.evaluate(() => document.getElementById('second-step-picture').decode().then(() => true)), 'the picture may be shown');
  await next(page);
  assert.equal(await textOf(page, '#second-step-key'), 'MADEUPSETUPKEY');
  await next(page);
  await page.fill('#second-step-code', '12');
  await next(page);
  assert.match(await textOf(page, '#second-step-error'), /Type the 6 digits/);
  await page.fill('#second-step-code', '000000');
  await until(async () => /not right/.test(await textOf(page, '#second-step-error')), 'the refusal');
  assert.equal(isOn(), false);
  assert.equal(await page.inputValue('#second-step-code'), '', 'the next code can be typed at once');
  await page.click('#second-step-back');
  assert.equal(await textOf(page, '#second-step-key'), 'MADEUPSETUPKEY');
  await page.click('#second-step-close');
  assert.equal(await textOf(page, '#second-step-key'), '');
  await openWindow(page); // what was started before does not stand in the way
  await next(page);
  await next(page);
  await page.fill('#second-step-code', '١٢٣ ٤٥٦'); // goes on by itself at the sixth digit
  await until(isOn, 'it to be on');
  await until(() => page.locator('[data-part="done"]').isVisible(), 'the answer');
  assert.equal(await textOf(page, '#second-step-key'), '');
  assert.equal(await page.getAttribute('#second-step-picture', 'src'), null);
  await next(page);
  assert.equal(await page.locator('#modal-second-step.open').count(), 0);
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

test('the six boxes show what the field holds, typed, pasted or taken back', async () => {
  server.addPhone(me);
  const page = await device.newTab();
  await submitLogin(page, ME);
  await asked(page);
  assert.equal(await textOf(page, '#code-email'), ME);
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('#code-form .code-boxes i')].map((i) => i.textContent).join('|'));
  await page.keyboard.type('1a2 ٣'); // the field already has the focus
  assert.equal(await boxes(), '1|2|3|||');
  await page.keyboard.press('Backspace');
  assert.equal(await boxes(), '1|2||||');
  await page.click('#code-form .code-boxes', { position: { x: 5, y: 20 } }); // a press on the first box still goes on at the end
  await page.keyboard.type('3');
  assert.equal(await boxes(), '1|2|3|||');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('123 456'); // in one go, as when pasting
  await ready(page);
  assert.deepEqual(page.problems, []);
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`nothing is cut off in the window on a small phone (${lang})`, async () => {
    const small = await openDevice(server, { motion: false, viewport: { width: 320, height: 568 }, touch: true });
    try {
      server.seed(me.id, { profile: { username: 'Me' }, appLanguage: { lang } });
      const page = await login(small, ME);
      await openWindow(page);
      const fits = async (part) => assert.deepEqual((await page.evaluate(layoutProblems)).filter((p) => !/code-boxes|and input\./.test(p)), [], part);
      await fits('connect');
      await next(page);
      await fits('key');
      await next(page);
      await fits('confirm');
      await page.fill('#second-step-code', '123456');
      await until(() => page.locator('[data-part="done"]').isVisible(), 'the answer');
      await fits('done');
      const left = await page.evaluate(() => document.getElementById('modal-second-step').innerText);
      if (lang !== 'en') assert.doesNotMatch(left, /\b(the|your|you|code from)\b/i);
    } finally { await small.close(); }
  });
}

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
  assert.equal(await visible(page, 'second-step-path'), false);
  assert.equal(await textOf(page, '#second-step-key'), '');
  await page.fill('#second-step-code', '123456');
  await page.waitForTimeout(300);
  assert.equal(isOn(), true, 'typing alone never turns it off');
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
  await next(page);
  await next(page);
  await page.fill('#second-step-code', '123456');
  await page.waitForSelector('.admin-user-row');
  assert.equal(await visible(page, 'admin-second-step'), false);
  assert.deepEqual(page.problems, []);
});
