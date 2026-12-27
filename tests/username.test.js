'use strict';
// The username beside the profile photo, the pen that changes it, and the user ID above them.

const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, shutdown, login, clickIn, textOf, until } = require('./support/app');
const layoutProblems = require('./support/layout-check');

const ALICE = 'alice@example.test';
let server, alice;
beforeEach(() => {
  server = new FakeSupabase();
  alice = server.addUser(ALICE);
  server.seed(alice.id, { profile: { username: 'Alice', avatar: 'data:,', jobTitle: '', jobTitleHistory: [] } });
});
after(shutdown);

const openProfile = (page) => clickIn(page, '.tab-btn[data-tab="profile"]');
const shownName = (page) => page.locator('.profile-username-text:visible').innerText();
const dialogOpen = (page) => page.locator('#modal-username').isVisible();
const box = (page, selector) => page.locator(selector).boundingBox();

test('the pen changes the username everywhere and saves it to the account', async () => {
  const device = await openDevice(server, { motion: false });
  const page = await login(device, ALICE);
  await openProfile(page);
  assert.equal(await shownName(page), 'Alice');
  await page.click('#btn-username-edit');
  assert.equal(await page.inputValue('#profile-username'), 'Alice');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'profile-username');
  await page.fill('#profile-username', '  <b>Alice</b> B ');
  await page.keyboard.press('Enter');
  await until(async () => !(await dialogOpen(page)), 'the window to close');
  assert.equal(await shownName(page), '<b>Alice</b> B');
  assert.equal(server.value(alice.id, 'profile').username, '<b>Alice</b> B');
  assert.match(await textOf(page, '#nav-profile-slot'), /<b>Alice<\/b> B/);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-username-edit', 'focus returns to the pen');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('cancel and a blank name change nothing; a failed save keeps what was typed', async () => {
  const device = await openDevice(server, { motion: false });
  const page = await login(device, ALICE);
  await openProfile(page);
  const before = server.value(alice.id, 'profile');
  await page.click('#btn-username-edit');
  await page.fill('#profile-username', 'Someone');
  await page.click('#btn-username-cancel');
  assert.equal(await shownName(page), 'Alice');
  await page.click('#btn-username-edit');
  assert.equal(await page.inputValue('#profile-username'), 'Alice');
  await page.fill('#profile-username', '   ');
  await page.click('#btn-username-save');
  assert.equal(await page.locator('#username-error').innerText(), 'Pick a username');
  server.fail = (r) => r.method !== 'GET' && r.key === 'profile' && 'error';
  await page.fill('#profile-username', 'Alice B');
  await page.click('#btn-username-save');
  await until(async () => /Could not save/.test(await textOf(page, '#toast')), 'the message');
  assert.equal(await dialogOpen(page), true);
  assert.equal(await page.inputValue('#profile-username'), 'Alice B');
  assert.equal(await shownName(page), 'Alice');
  assert.deepEqual(server.value(alice.id, 'profile'), before);
  server.fail = null;
  await page.click('#btn-username-save');
  await until(async () => !(await dialogOpen(page)), 'the window to close');
  assert.equal(server.value(alice.id, 'profile').username, 'Alice B');
  await device.close();
});

test('the user ID is above the name and can be copied', async () => {
  const device = await openDevice(server, { motion: false });
  const page = await login(device, ALICE);
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; } } }); });
  await openProfile(page);
  assert.equal(await page.locator('#profile-user-id').innerText(), alice.id);
  await page.click('#btn-copy-user-id');
  await until(async () => (await textOf(page, '#toast')) === 'User ID copied', 'the message');
  assert.equal(await page.evaluate(() => window.copied), alice.id);
  await device.close();
});

test('without an account there is no user ID', async () => {
  const { device, page } = await openSample();
  await openProfile(page);
  assert.equal(await page.locator('#profile-id-row').isVisible(), false);
  assert.equal(await page.locator('#btn-username-edit').isVisible(), true);
  await device.close();
});

for (const [lang, width] of [['en', 320], ['en', 360], ['fr', 360], ['ar', 360], ['en', 820], ['en', 1440]]) {
  test(`the name, pen and ID fit beside and above the photo (${lang}, ${width}px)`, async () => {
    server.seed(alice.id, {
      profile: { username: 'Muhammad Abdelrahman Al-Masri', avatar: 'data:,', jobTitle: '', jobTitleHistory: [] },
    });
    const device = await openDevice(server, { motion: false, viewport: { width, height: 800 } });
    const page = await login(device, ALICE);
    await page.evaluate((l) => { const s = document.getElementById('setting-language'); s.value = l; s.dispatchEvent(new Event('change', { bubbles: true })); }, lang);
    await until(() => page.evaluate((l) => document.documentElement.lang === l, lang), lang);
    await openProfile(page);
    const [photo, name, pen, id] = await Promise.all(['#avatar-circle', '#profile-username-shown', '#btn-username-edit', '#profile-user-id'].map((s) => box(page, s)));
    const beside = lang === 'ar' ? name.x + name.width <= photo.x && pen.x + pen.width <= name.x : name.x >= photo.x + photo.width && pen.x >= name.x + name.width;
    assert.ok(beside, 'photo, then name, then pen');
    assert.ok(name.y < photo.y + photo.height && name.y + name.height > photo.y, 'level with the photo');
    assert.ok(id.y + id.height <= Math.min(photo.y, name.y), 'the ID is on top');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    await page.click('#btn-username-edit');
    assert.deepEqual(await page.evaluate(layoutProblems), []);
    if (lang !== 'en') assert.doesNotMatch(await page.locator('#modal-username').innerText(), /\b(username|edit|save|cancel)\b/i);
    await device.close();
  });
}
