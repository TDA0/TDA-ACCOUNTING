'use strict';
// Moving between pages with Back and refresh, and the movement on the pages:
// it ends where the page should be, and is absent when the device asks for less.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, login, openSample, shutdown, until, clickIn, pause } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const shownPage = (page) => page.evaluate(() => document.querySelector('.panel.active').id.slice(6));
const go = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
// The faded edges of a wide chart follow its scroll place, not the clock, and never end.
const still = (page) => until(() => page.evaluate(() => document.getAnimations().every((a) => a.playState !== 'running' || a.timeline !== document.timeline || a.effect.getTiming().iterations === Infinity)), 'the page to come to rest');
const open = (page) => page.evaluate(() => document.querySelectorAll('.modal-overlay.open').length);

test('Back and Forward move between pages, and return to the same place', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  await go(page, 'list');
  await page.evaluate(() => window.scrollTo(0, 900));
  await go(page, 'budgets');
  assert.equal(await page.evaluate(() => location.hash), '#budgets');
  assert.match(await page.title(), /^Budgets · /);
  await page.goBack();
  await until(async () => (await shownPage(page)) === 'list', 'Entries');
  assert.equal(await page.evaluate(() => Math.round(scrollY)), 900);
  await page.goForward();
  await until(async () => (await shownPage(page)) === 'budgets', 'Budgets');
  await page.goBack();
  await page.goBack();
  await until(async () => (await shownPage(page)) === 'add', 'New entry');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('Back closes a dialog or the menu first and keeps the page', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  await go(page, 'budgets');
  await clickIn(page, '#btn-fab-quickadd');
  await page.goBack();
  await until(async () => (await open(page)) === 0, 'the dialog to close');
  assert.equal(await shownPage(page), 'budgets');
  await clickIn(page, '#btn-menu-toggle');
  await page.goBack();
  await until(() => page.evaluate(() => !document.getElementById('nav-tabs').classList.contains('open')), 'the menu to close');
  assert.equal(await shownPage(page), 'budgets');
  await device.close();
});

test('a refresh stays on the page, with its figures', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  await go(page, 'stats');
  await page.reload();
  await clickIn(page, '#auth-skip');
  await until(() => page.evaluate(() => document.querySelector('#stats-sum').textContent.includes('$')), 'the statistics');
  assert.equal(await shownPage(page), 'stats');
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('is-loading')), false);
  await device.close();
});

test('a sign-in link keeps its part of the address', async () => {
  const { device, page } = await openSample();
  await page.goto('https://tda.test/?x#error=access_denied&error_code=otp_expired');
  assert.equal(await page.evaluate(() => document.querySelector('.panel.active').id), 'panel-add');
  assert.equal(await page.evaluate(() => history.state.page), 'add');
  await device.close();
});

test('a long ledger opens in parts, under its months', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  await go(page, 'list');
  const rows = () => page.locator('#ledger-list .ledger-row').count();
  assert.equal(await rows(), 50);
  assert.match(await page.locator('.ledger-month').first().textContent(), /^December 2026 \d+ entries$/);
  assert.equal(await page.locator('.ledger-more').textContent(), 'Show 10 more · 10 remaining');
  await clickIn(page, '.ledger-more');
  assert.equal(await rows(), 60);
  assert.equal(await page.locator('.ledger-more').count(), 0);
  assert.equal(await page.locator('.ledger-month').count(), 6);
  await page.selectOption('#list-sort', 'amount-high');
  assert.equal(await page.locator('.ledger-month').count(), 0, 'months only head a list in date order');
  await device.close();
});

test('with movement on, every page comes to rest as it looks without it', async () => {
  const look = (page) => page.evaluate(() => [...document.querySelectorAll('.panel.active :is(.card, .ticket, .bar, .budget-fill, .fill, .donut, .stat-box, h1)')]
    .map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width, r.height].map(Math.round).join() + getComputedStyle(el).opacity; }));
  const [moving, calm] = [await openSample({ viewport: PHONE, motion: true }), await openSample({ viewport: PHONE })];
  for (const tab of ['overview', 'add', 'budgets', 'stats', 'tracker', 'settings']) {
    await go(moving.page, tab);
    assert.ok(await moving.page.evaluate(() => document.getAnimations().length) > 0, `${tab} moves`);
    await still(moving.page);
    await go(calm.page, tab);
    assert.equal(await calm.page.evaluate(() => document.getAnimations().length), 0, `${tab} stands still`);
    // The greeting is chosen at random and may take one line or two.
    for (const { page } of [moving, calm]) await page.evaluate(() => { document.querySelectorAll('[data-greeting], #ov-greeting-message').forEach((el) => { el.textContent = 'Hello'; }); });
    assert.deepEqual(await look(moving.page), await look(calm.page), tab);
  }
  assert.deepEqual([...moving.page.problems, ...moving.page.consoleErrors], []);
  await moving.device.close();
  await calm.device.close();
});

test('a dialog on a phone closes when it is pulled down, and stays after a short pull', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true, touch: true });
  await clickIn(page, '#btn-fab-quickadd');
  await still(page);
  const finger = await page.context().newCDPSession(page);
  const pull = async (distance) => {
    const top = await page.evaluate(() => document.querySelector('#modal-quickadd .modal-box').getBoundingClientRect().top);
    const at = (y) => [{ x: 60, y: top + 30 + y }];
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let y = 10; y <= distance; y += 10) { await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y) }); await pause(20); }
    await pause(150);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await pull(50);
  assert.equal(await open(page), 1);
  await still(page);
  assert.equal(await page.evaluate(() => Math.round(document.querySelector('#modal-quickadd .modal-box').getBoundingClientRect().bottom)), PHONE.height);
  await pull(200);
  await until(async () => (await open(page)) === 0, 'the dialog to close');
  await until(async () => !(await page.locator('#modal-quickadd').isVisible()), 'the dialog to leave the screen');
  await device.close();
});

test('a deleted entry leaves the list, and a chosen button keeps its mark', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await go(page, 'list');
  const id = await page.locator('#ledger-list .ledger-row').first().getAttribute('data-id');
  await clickIn(page, '#ledger-list .toggle-actions-btn');
  await clickIn(page, '#ledger-list .del-btn');
  await clickIn(page, '#ledger-list .del-btn');
  await until(async () => (await page.locator(`#ledger-list [data-id="${id}"]`).count()) === 0, 'the entry to go');
  await go(page, 'overview');
  await clickIn(page, '#ov-chart-presets button:nth-child(5)');
  await still(page);
  const mark = await page.evaluate(() => {
    const chosen = document.querySelector('#ov-chart-presets .on'), style = getComputedStyle(chosen, '::before');
    return [chosen.textContent, Math.abs(parseFloat(style.width) - chosen.offsetWidth) < 1];
  });
  assert.deepEqual(mark, ['3 years', true]);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the jobs list stays open when the admin check answers late', async () => {
  const server = new FakeSupabase();
  server.addUser('alice@example.com');
  const answer = server.handle.bind(server);
  let checks = 0;
  server.handle = async (request) => {
    if (request.url.includes('admin-actions')) { await pause(600); checks++; }
    return answer(request);
  };
  const device = await openDevice(server);
  const page = await login(device, 'alice@example.com');
  await go(page, 'profile');
  await clickIn(page, '#btn-jobs-toggle');
  await page.evaluate(() => { document.getElementById('profile-info').replaceChildren(); });
  await until(async () => checks > 0 && await page.evaluate(() => document.getElementById('profile-info').textContent !== ''), 'the late redraw');
  assert.equal(await page.locator('#jobs-body').isVisible(), true);
  await device.close();
});
