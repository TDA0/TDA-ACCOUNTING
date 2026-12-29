// The PIN that opens the app: setting it, being asked for it, and what happens without it.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDevice, openSample, login, ready, shutdown, submitLogin, textOf, until, visible, clickIn } = require('../support/app');
const { FakeSupabase } = require('../support/fake-supabase');
const layoutProblems = require('../support/layout-check');

after(shutdown);
const ME = 'me@example.test';
const type = (page, digits) => page.keyboard.type(digits);
const openSettings = (page) => clickIn(page, '.tab-btn[data-tab="settings"]');
const locked = (page) => visible(page, 'lock-screen');
const unlocked = (page) => until(async () => !(await locked(page)), 'the app to open');
const saved = (page) => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('tda_pin:')).map(([k, v]) => [k, JSON.parse(v)])[0]);

async function setPin(page, digits = '2580') {
  await openSettings(page);
  await page.click('#pin-choose');
  if (digits.length === 6) await page.click('#pin-length [data-length="6"]');
  await type(page, digits);
  await until(async () => (await textOf(page, '#pin-window-title')) === 'Type it again', 'the second time');
  await type(page, digits);
  await until(() => visible(page, 'pin-window-done'), 'the PIN to be on');
  await page.click('#pin-done-close');
}
async function withAccount(run) {
  const server = new FakeSupabase();
  const me = server.addUser(ME);
  server.seed(me.id, { profile: { username: 'Me' }, entries: [{ id: 'e1', date: '2026-01-02', type: 'expense', category: 'Food', amount: 5, currency: 'USD', rate: 90000 }] });
  const device = await openDevice(server, { motion: false });
  try { await run({ server, me, device }); } finally { await device.close(); }
}

test('choosing a PIN: easy ones and two different ones are refused, and it is not readable afterwards', async () => {
  const { device, page } = await openSample();
  await openSettings(page);
  assert.equal(await visible(page, 'btn-lock'), false);
  await page.click('#pin-toggle');
  assert.equal(await page.isChecked('#pin-toggle'), false, 'not on before the PIN is set');
  for (const easy of ['1111', '1234', '8765']) {
    await type(page, easy);
    assert.match(await textOf(page, '#pin-new-error'), /easy to guess/, easy);
  }
  await type(page, '2580');
  await type(page, '2581');
  assert.match(await textOf(page, '#pin-new-error'), /not the same/);
  assert.equal(await saved(page), undefined);
  // On the keys this time, with a mistake taken back.
  const press = (key) => page.click(`#pin-new-pad [data-key="${key}"]`);
  for (const key of ['2', '9', 'back', '5', '8', '0']) await press(key);
  assert.equal(await textOf(page, '#pin-window-title'), 'Type it again');
  for (const key of '2580') await press(key);
  await until(() => visible(page, 'pin-window-done'), 'the PIN to be on');
  await page.click('#pin-done-close');
  assert.equal(await page.isChecked('#pin-toggle'), true);
  assert.equal(await visible(page, 'btn-lock'), true);
  const [key, pin] = await saved(page);
  assert.equal(key, 'tda_pin:local');
  assert.ok(!JSON.stringify(pin).includes('2580'));
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('a random PIN is shown, can be drawn again, and is typed once before it counts', async () => {
  const { device, page } = await openSample();
  await openSettings(page);
  await page.click('#pin-random');
  const shown = () => textOf(page, '#pin-new-pad .pin-dots');
  assert.match(await shown(), /^\d{4}$/);
  await page.click('#pin-length [data-length="6"]');
  const seen = new Set();
  for (let i = 0; i < 5; i++) { await page.click('#pin-new-random'); seen.add(await shown()); }
  assert.ok(seen.size > 1);
  const pin = await shown();
  assert.match(pin, /^\d{6}$/);
  await page.click('#pin-new-use');
  assert.equal(await shown(), '', 'no longer on the screen');
  await type(page, pin);
  await until(() => visible(page, 'pin-window-done'), 'the PIN to be on');
  await page.click('#pin-done-try');
  assert.equal(await locked(page), true);
  await type(page, pin);
  await unlocked(page);
  await device.close();
});

test('with an account: nothing is loaded before the PIN, and a reload asks again', () => withAccount(async ({ me, server, device }) => {
  const page = await login(device, ME);
  await setPin(page);
  assert.equal((await saved(page))[0], 'tda_pin:' + me.id);
  assert.ok(!JSON.stringify(server.snapshot(me.id)).includes((await saved(page))[1].hash), 'it stays on the device');
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/kv_store')) asked.push(r.url()); });
  await page.reload();
  await until(() => locked(page), 'the question');
  assert.equal(await visible(page, 'main-app'), false);
  assert.equal(await textOf(page, '#lock-who'), 'Me');
  assert.ok(!(await page.innerText('#lock-screen')).includes('@'), 'the email is not shown');
  await type(page, '2581');
  await until(async () => /Tries left: 4/.test(await textOf(page, '#lock-error')), 'the refusal');
  assert.deepEqual(asked, [], 'the site did not even ask for the data');
  // An Arabic keyboard.
  await page.evaluate(() => { for (const key of '٢٥٨٠') document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
  await unlocked(page);
  await ready(page);
  assert.equal((await saved(page))[1].tries, 0);
  assert.deepEqual(page.problems, []);
}));

test('a new username is on the lock screen, and a PIN from before names were kept gets one', () => withAccount(async ({ device }) => {
  const page = await login(device, ME);
  await setPin(page);
  const who = async () => { await page.reload(); await until(() => locked(page), 'the question'); return textOf(page, '#lock-who'); };
  const openAgain = async () => { await type(page, '2580'); await unlocked(page); await ready(page); };
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('tda_pin:'));
    const old = JSON.parse(localStorage.getItem(key));
    delete old.name;
    localStorage.setItem(key, JSON.stringify(old));
  });
  assert.equal(await who(), 'Welcome back');
  await openAgain();
  await page.evaluate(() => document.getElementById('btn-username-edit').click());
  await page.fill('#profile-username', 'Close');
  await page.click('#btn-username-save');
  await until(async () => !(await page.locator('#modal-username.open').count()), 'the new name');
  await page.click('#btn-lock');
  assert.equal(await textOf(page, '#lock-who'), 'Close');
  assert.equal(await who(), 'Close');
  await openAgain();
  assert.deepEqual(page.problems, []);
}));

test('after five wrong tries the next one waits, also after a reload', () => withAccount(async ({ device }) => {
  const page = await login(device, ME);
  await setPin(page);
  await page.click('#btn-lock');
  for (let left = 4; left >= 0; left--) {
    await type(page, '9042');
    await until(async () => (left ? new RegExp('left: ' + left) : /Too many/).test(await textOf(page, '#lock-error')), left + ' tries left');
  }
  assert.match(await textOf(page, '#lock-wait'), /Try again in 0:(30|2\d)/);
  await type(page, '2580');
  assert.equal(await locked(page), true, 'the right one has to wait too');
  await page.reload();
  await until(() => visible(page, 'lock-wait'), 'the wait, still');
  assert.equal(await page.isDisabled('#lock-pad [data-key="1"]'), true);
  await page.evaluate(() => { // half a minute later
    const key = Object.keys(localStorage).find((k) => k.startsWith('tda_pin:'));
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), until: Date.now() - 1 }));
  });
  await until(async () => !(await visible(page, 'lock-wait')), 'the end of the wait');
  await type(page, '9042');
  await until(async () => /Try again in (1:00|0:5\d)/.test(await textOf(page, '#lock-wait')), 'a longer wait');
}));

test('forgotten: the password is needed, then the PIN is off', () => withAccount(async ({ me, server, device }) => {
  const page = await login(device, ME);
  await setPin(page);
  const before = server.snapshot(me.id);
  await page.reload();
  await until(() => locked(page), 'the question');
  await page.click('#lock-forgot');
  const reloaded = page.waitForEvent('load');
  await page.click('#lock-leave');
  await reloaded;
  await until(async () => (await visible(page, 'auth-email')) && !(await locked(page)), 'the sign-in page');
  await page.reload();
  assert.equal(await visible(page, 'main-app'), false, 'signed out for good');
  await submitLogin(page, ME);
  await ready(page);
  assert.equal(await saved(page), undefined);
  assert.deepEqual(server.snapshot(me.id), before);
  assert.deepEqual(page.problems, []);
}));

test('forgotten while the app is open and offline: signed out all the same', () => withAccount(async ({ server, device }) => {
  const page = await login(device, ME);
  await setPin(page);
  server.handle = async () => 'offline';
  await clickIn(page, '#pin-toggle');
  await page.click('#pin-ask-forgot');
  assert.equal(await visible(page, 'lock-help'), true);
  await page.click('#lock-leave');
  await until(async () => (await visible(page, 'auth-email')) && !(await locked(page)), 'the sign-in page');
  assert.equal(await saved(page), undefined);
}));

test('the password opens the account without the PIN, and another account has its own', () => withAccount(async ({ server, device }) => {
  server.addUser('other@example.test');
  const page = await login(device, ME);
  await setPin(page);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('sb-')) localStorage.removeItem(k); });
  await page.reload();
  await submitLogin(page, 'other@example.test');
  await until(() => visible(page, 'main-app'), 'the other account');
  assert.equal(await locked(page), false);
  assert.ok(await saved(page), 'the first one keeps its PIN');
}));

test('without an account the PIN is asked after "Continue without an account"', async () => {
  const { device, page } = await openSample();
  await setPin(page, '258013');
  await page.reload();
  await clickIn(page, '#auth-skip');
  await until(() => locked(page), 'the question');
  assert.equal(await visible(page, 'main-app'), false);
  await page.click('#lock-forgot');
  assert.match(await textOf(page, '#lock-help-words'), /nothing is ever deleted/);
  const reloaded = page.waitForEvent('load');
  await page.click('#lock-leave');
  await reloaded;
  await until(() => visible(page, 'auth-email'), 'the sign-in page');
  await clickIn(page, '#auth-skip');
  await until(() => locked(page), 'the question');
  await type(page, '258013');
  await unlocked(page);
  await until(() => visible(page, 'main-app'), 'the app');
  await device.close();
});

test('locking keeps what is being typed, and nothing below can be reached', async () => {
  const { device, page } = await openSample();
  await setPin(page);
  await clickIn(page, '.tab-btn[data-tab="add"]');
  await page.fill('#f-amount', '12.5');
  await clickIn(page, '#btn-forgot-password'); // any window
  await page.evaluate(() => document.getElementById('btn-lock').click());
  assert.equal(await page.evaluate(() => [...document.body.children].every((el) => el.inert || ['lock-screen', 'opening'].includes(el.id))), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#modal-forgot.open').count(), 1, 'the window below stays');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => !document.activeElement.closest('#main-app, .modal-overlay')), true);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.isVisible('body'), false, 'not on paper either');
  await page.emulateMedia({ media: 'screen' });
  await type(page, '2580');
  await unlocked(page);
  assert.equal(await page.inputValue('#f-amount'), '12.5');
  assert.equal(await page.evaluate(() => [...document.body.children].some((el) => el.inert)), false);
  await device.close();
});

test('on a small phone the help for a forgotten PIN comes into view', async () => {
  for (const motion of [true, false]) {
    const { device, page } = await openSample({ viewport: { width: 360, height: 640 }, motion });
    await setPin(page);
    await clickIn(page, '#btn-lock');
    await page.click('#lock-forgot');
    await until(() => page.evaluate(() => document.getElementById('lock-leave').getBoundingClientRect().bottom <= innerHeight), 'the way out to be on the screen');
    await device.close();
  }
});

test('it locks after the chosen time away, and when left untouched', async () => {
  const { device, page } = await openSample();
  await setPin(page);
  let now = new Date('2026-12-26T10:00:00').getTime();
  const later = async (minutes) => { now += minutes * 60e3; await page.clock.setFixedTime(new Date(now)); };
  const hide = (hidden) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  const away = async (minutes) => { await hide(true); await later(minutes); await hide(false); return locked(page); };
  await later(0);
  await page.mouse.move(5, 5);
  if (await locked(page)) { await type(page, '2580'); await unlocked(page); }
  assert.equal(await away(0.5), false);
  assert.equal(await away(1), true);
  await type(page, '2580');
  await unlocked(page);
  await clickIn(page, '#pin-after [data-minutes="15"]');
  assert.match(await textOf(page, '#pin-after-hint'), /15 minutes/);
  assert.equal(await away(14), false);
  await later(14);
  await page.mouse.move(20, 20);
  assert.equal(await locked(page), false);
  await later(16);
  await page.mouse.move(40, 40);
  assert.equal(await locked(page), true, 'a touch after a long time does not count as having been here');
  await type(page, '2580');
  await unlocked(page);
  await clickIn(page, '#pin-after [data-minutes="0"]');
  await hide(true);
  assert.equal(await locked(page), true, 'at once');
  await hide(false);
  await type(page, '2580');
  await unlocked(page);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await hide(true);
  assert.equal(await locked(page), false, 'the print window of a phone must not print an empty page');
  await hide(false);
  assert.equal(await locked(page), true, 'but it locks on the way back');
  await device.close();
});

test('the lock button locks the other open tabs too, a tab that locks by itself does not', () => withAccount(async ({ device }) => {
  const page = await login(device, ME);
  await setPin(page);
  const other = await device.newTab();
  await until(() => locked(other), 'the question in the new tab');
  await type(other, '2580');
  await unlocked(other);
  await ready(other);
  await clickIn(page, '#btn-lock');
  await until(() => locked(other), 'the other tab to lock');
  for (const tab of [page, other]) { await type(tab, '2580'); await unlocked(tab); }
  await other.mouse.move(5, 5);
  await other.mouse.move(30, 30);
  assert.equal(await locked(other), false, 'one press locks a tab once');
  await clickIn(page, '#pin-after [data-minutes="0"]');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await locked(page), true);
  await other.waitForTimeout(300);
  assert.equal(await locked(other), false, 'the tab in use stays open');
}));

test('changing and turning off take the PIN in use', async () => {
  const { device, page } = await openSample();
  await setPin(page);
  await clickIn(page, '#pin-after [data-minutes="60"]');
  await page.click('#pin-change');
  await type(page, '1379');
  await until(async () => /not right/.test(await textOf(page, '#pin-ask-error')), 'the refusal');
  await type(page, '2580');
  await until(() => visible(page, 'pin-window-new'), 'the new PIN');
  await type(page, '7306');
  await type(page, '7306');
  await until(() => visible(page, 'pin-window-done'), 'the change');
  await page.click('#pin-done-close');
  assert.equal((await saved(page))[1].minutes, 60, 'the time stays');
  await page.click('#pin-toggle');
  await type(page, '2580');
  await until(async () => /not right/.test(await textOf(page, '#pin-ask-error')), 'the old one to be refused');
  assert.equal(await page.isChecked('#pin-toggle'), true);
  await type(page, '7306');
  await until(async () => !(await page.isChecked('#pin-toggle')), 'it to be off');
  assert.equal(await saved(page), undefined);
  assert.equal(await page.locator('#modal-pin.open').count(), 0);
  assert.equal(await visible(page, 'btn-lock'), false);
  assert.deepEqual(page.problems, []);
  await device.close();
});

for (const [lang, width, height] of [['en', 320, 568], ['ar', 360, 740], ['fr', 360, 740], ['fr', 740, 360], ['ar', 1280, 800]]) {
  test(`it fits and is translated (${lang}, ${width}x${height})`, async () => {
    const { device, page } = await openSample({ lang, viewport: { width, height } });
    const found = [];
    const check = async (where) => { await page.evaluate(() => scrollTo(0, 0)); for (const p of await page.evaluate(layoutProblems)) found.push(`${where}: ${p}`); };
    await openSettings(page);
    await check('off');
    await page.click('#pin-random');
    await page.click('#pin-length [data-length="6"]');
    await check('random');
    await page.click('#pin-new-use');
    await check('again');
    await page.click('#pin-new-back');
    await type(page, '258013');
    await type(page, '258013');
    await until(() => visible(page, 'pin-window-done'), 'the PIN to be on');
    await check('done');
    await page.click('#pin-done-close');
    await check('on');
    await page.click('#btn-lock');
    await page.click('#lock-forgot');
    const lock = await page.evaluate(() => {
      const screen = document.getElementById('lock-screen');
      const last = document.getElementById('lock-leave').getBoundingClientRect();
      return { wide: screen.scrollWidth > screen.clientWidth, reachable: last.bottom <= screen.getBoundingClientRect().top + screen.scrollHeight, words: screen.innerText.replace(document.getElementById('lock-who').textContent, '') };
    });
    assert.deepEqual([lock.wide, lock.reachable], [false, true]);
    if (lang === 'ar') assert.doesNotMatch(lock.words, /[A-Za-z]{2}/);
    assert.deepEqual(found, []);
    await device.close();
  });
}
