'use strict';
// The loading coin: over the whole screen until the account's data is ready, and
// on the button or line that is waiting. It must always go away again.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, login, submitLogin, shutdown, visible, clickIn, until } = require('./support/app');

after(shutdown);

const EMAIL = 'a@example.com';
const opening = (page) => page.evaluate(() => document.documentElement.dataset.opening);
const uncovered = (page) => until(async () => (await opening(page)) === undefined, 'the coin to go away');
const animated = (page, selector, pseudo) => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s), p).animationName, [selector, pseudo]);

// A database that answers only once it is let go.
function heldServer() {
  const server = new FakeSupabase();
  server.addUser(EMAIL);
  let letGo = () => {};
  let gate = null;
  return {
    server,
    hold: () => { gate = new Promise((resolve) => { letGo = () => { gate = null; resolve(); }; }); },
    letGo: () => letGo(),
    handle: async (request) => { await gate; return server.handle(request); },
  };
}

test('the coin faces match the logo in the code', async () => {
  const { coinFaces } = await import('../src/icons/logo.js');
  const saved = fs.readFileSync(path.join(__dirname, '../src/icons/coin-faces.svg'), 'utf8');
  assert.equal(saved.trim(), coinFaces(), 'run npm run icons');
});

test('someone signed in sees the coin, never the sign-in page, until their data is ready', async () => {
  const held = heldServer();
  const device = await openDevice(held);
  const page = await login(device, EMAIL);
  await uncovered(page);
  held.hold();
  await page.reload();
  assert.equal(await opening(page), 'start');
  assert.equal(await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#opening') !== null), true);
  assert.equal(await animated(page, '#opening .coin', null), 'coin-hop');
  held.letGo();
  await uncovered(page);
  assert.equal(await visible(page, 'opening'), false);
  assert.equal(await visible(page, 'main-app'), true);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('is-loading')), false);
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('a visitor who is not signed in gets the sign-in page at once', async () => {
  const device = await openDevice(new FakeSupabase());
  const page = await device.newTab();
  assert.equal(await opening(page), undefined);
  assert.equal(await visible(page, 'auth-email'), true);
  await device.close();
});

test('when the data cannot load, the coin makes way for Try again', async () => {
  const server = new FakeSupabase();
  server.addUser(EMAIL);
  const device = await openDevice(server);
  const page = await login(device, EMAIL);
  server.fail = ({ method }) => method === 'GET' && 'error';
  await page.reload();
  await until(() => visible(page, 'load-error-screen'), 'the message');
  await uncovered(page);
  server.fail = null;
  await page.click('#load-error-retry');
  await until(() => page.evaluate(() => document.getElementById('save-indicator').textContent === 'All changes saved'), 'the data');
  await uncovered(page);
  assert.equal(await visible(page, 'main-app'), true);
  await device.close();
});

test('a session that has ended uncovers the sign-in page', async () => {
  const device = await openDevice(new FakeSupabase(), { localStorage: { 'sb-tests-auth-token': 'not a session' } });
  const page = await device.newTab();
  await uncovered(page);
  assert.equal(await visible(page, 'auth-email'), true);
  await device.close();
});

test('the sign-in button works with a coin, and gets its words back after a mistake', async () => {
  const held = heldServer();
  const device = await openDevice(held);
  const page = await device.newTab();
  held.hold();
  await submitLogin(page, 'nobody@example.com');
  const button = page.locator('#auth-submit');
  assert.equal(await button.isDisabled(), true, 'at once, so it is not pressed twice');
  await until(async () => (await button.getAttribute('aria-busy')) === 'true', 'the coin, when the answer is not there at once');
  assert.equal(await button.textContent(), 'Logging in…');
  assert.match(await animated(page, '#auth-submit', '::before'), /coin-turn/);
  held.letGo();
  await until(() => visible(page, 'auth-error'), 'the error');
  assert.equal(await button.getAttribute('aria-busy'), null);
  assert.equal(await button.isDisabled(), false);
  assert.equal(await button.textContent(), 'Log in');
  await device.close();
});

test('live prices show the coin while they are fetched, and a refresh button keeps its icon', async () => {
  const { device, page } = await openSample();
  await until(() => page.evaluate(() => document.getElementById('ov-kpi-liverate-sub').dataset.tone === 'bad'), 'the refused request');
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  let answer;
  const asked = new Promise((resolve) => { answer = resolve; });
  await page.route('https://open.er-api.com/**', async (route) => {
    await asked;
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { result: 'success', rates: { LBP: 89500 } } });
  });
  await clickIn(page, '#ov-liverate-refresh');
  await until(async () => (await page.locator('#ov-liverate-refresh').getAttribute('aria-busy')) === 'true', 'the coin');
  assert.equal(await page.locator('#ov-liverate-refresh .icon').isVisible(), false);
  answer();
  await until(async () => (await page.locator('#ov-kpi-liverate').textContent()).includes('89,500'), 'the rate');
  assert.equal(await page.locator('#ov-liverate-refresh .icon').isVisible(), true);
  assert.equal(await page.locator('#ov-liverate-refresh').isDisabled(), false);
  await device.close();
});

test('the coin keeps still when the device asks for less motion', async () => {
  const held = heldServer();
  const device = await openDevice(held, { motion: false });
  const page = await login(device, EMAIL);
  held.hold();
  await page.reload();
  assert.equal(await opening(page), 'start');
  assert.equal(await animated(page, '#opening .coin', null), 'none');
  held.letGo();
  await uncovered(page);
  await device.close();
});
