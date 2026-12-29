'use strict';
// From opening the site to the open page: one screen takes over from the other, and nothing
// that is not meant to be seen shows in between.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, login, submitLogin, ready, shutdown, visible, clickIn, until, pause, ORIGIN } = require('./support/app');
const { siteFile } = require('./support/site-files');

after(shutdown);
const EMAIL = 'a@example.com';
const SITE = process.env.SITE_DIR || path.join(__dirname, '..', 'dist-check');

function slowServer() {
  const server = new FakeSupabase();
  server.addUser(EMAIL);
  return { wait: 0, async handle(request) { await pause(this.wait); return server.handle(request); } };
}
/* Notes in every frame what a person sees through the coin's screen, which is see-through while it comes and goes. */
const watch = (page) => page.addInitScript(() => {
  window.seen = [];
  const look = () => {
    const at = (id) => document.getElementById(id);
    const shows = (el) => Boolean(el?.getClientRects().length) && getComputedStyle(el).visibility === 'visible';
    if (at('main-app')) {
      const covered = shows(at('opening')) && Number(getComputedStyle(at('opening')).opacity) > 0.99;
      const asked = shows(at('lock-screen')) || Boolean(document.querySelector('.is-leaving'));
      window.seen.push({
        signIn: !covered && !asked && shows(at('auth-screen')),
        emptyPage: !covered && !asked && shows(at('main-app')) && document.documentElement.classList.contains('is-loading'),
      });
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const wasSeen = (page, what) => page.evaluate((key) => window.seen.filter((frame) => frame[key]).length, what);

test('with a PIN, the coin makes way for the question and comes back after it, with nothing in between', async () => {
  const server = slowServer();
  const device = await openDevice(server);
  const page = await login(device, EMAIL);
  if (await visible(page, 'modal-onboarding')) await page.evaluate(() => document.getElementById('modal-onboarding').classList.remove('open'));
  await clickIn(page, '.tab-btn[data-tab="settings"]');
  await clickIn(page, '#pin-choose');
  await page.keyboard.type('2580');
  await until(() => page.evaluate(() => document.getElementById('pin-window-title').textContent === 'Type it again'), 'the second time');
  await page.keyboard.type('2580');
  await until(() => visible(page, 'pin-window-done'), 'the PIN to be on');
  await watch(page);
  server.wait = 150;
  await page.reload();
  await until(() => visible(page, 'lock-screen'), 'the question');
  await until(async () => !(await visible(page, 'opening')), 'the coin to go');
  await page.keyboard.type('2580');
  await ready(page);
  await until(async () => !(await visible(page, 'opening')), 'the page');
  assert.equal(await wasSeen(page, 'signIn'), 0, 'the sign-in page never shows');
  assert.equal(await wasSeen(page, 'emptyPage'), 0, 'nor the page without its figures');
  assert.equal(await visible(page, 'lock-screen'), false);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('after signing in the coin covers the sign-in page, and the empty page never shows', async () => {
  const server = slowServer();
  const device = await openDevice(server);
  const page = await device.newTab();
  await watch(page);
  await page.reload();
  server.wait = 200;
  await submitLogin(page, EMAIL);
  await ready(page);
  await until(async () => !(await visible(page, 'opening')), 'the page');
  assert.equal(await wasSeen(page, 'emptyPage'), 0);
  assert.equal(await page.locator('.is-leaving').count(), 0, 'the sign-in page is gone');
  assert.equal(await visible(page, 'auth-screen'), false);
  await device.close();
});

test('the page has the styles of the coin in itself, and shows nothing else before the stylesheet is there', async () => {
  const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  const [coin, link, signIn] = ['id="opening"', '<link rel="stylesheet"', 'id="auth-screen"'].map((part) => html.indexOf(part));
  assert.ok(html.indexOf('@keyframes coin-hop') < coin && coin < link && link < signIn);
  const device = await openDevice(new FakeSupabase(), { localStorage: { 'sb-tests-auth-token': 'not a session' } });
  await device.context.route('**/*.css', (route) => route.abort());
  const page = await device.context.newPage();
  await page.goto(ORIGIN + '/');
  const shown = await page.evaluate(() => [...document.body.children].filter((el) => el.id !== 'opening' && getComputedStyle(el).visibility !== 'hidden').map((el) => el.id || el.tagName).filter((name) => !['SCRIPT', 'LINK'].includes(name)));
  assert.deepEqual(shown, []);
  await device.close();
});

test('a button pressed before the site works does what it says once it does', async () => {
  const device = await openDevice({ handle: async () => ({ status: 500, body: {} }) });
  let letGo;
  const held = new Promise((resolve) => { letGo = resolve; });
  await device.context.route('**/assets/index-*.js', async (route) => { await held; await route.fulfill(siteFile(SITE, new URL(route.request().url()).pathname)); });
  const page = await device.context.newPage();
  await page.goto(ORIGIN + '/', { waitUntil: 'commit' });
  await page.click('#auth-submit');
  await page.click('#auth-skip');
  assert.equal(await page.getAttribute('#auth-submit', 'aria-busy'), null, 'only the last press counts');
  assert.equal(await page.getAttribute('#auth-skip', 'aria-busy'), 'true');
  letGo();
  await until(() => visible(page, 'main-app'), 'the page');
  await device.close();
});

test('a new page starts at its top, also when the sign-in page was scrolled down', async () => {
  const { device, page } = await openSample({ viewport: { width: 360, height: 500 } });
  assert.equal(await page.evaluate(() => scrollY), 0);
  await device.close();
});
