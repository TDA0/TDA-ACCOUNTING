'use strict';
// The footer: its place on short pages, the email switch, the way back to the
// top, and its figures and links in every language and size.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, login, shutdown, until, clickIn, textOf } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);

test('on a page shorter than the screen the footer sits at the bottom', async () => {
  const { device, page } = await openSample({ viewport: { width: 1280, height: 2600 } });
  await clickIn(page, '.tab-btn[data-tab="recurring"]');
  const gap = await page.evaluate(() => innerHeight - document.querySelector('.site-footer').getBoundingClientRect().bottom);
  assert.ok(Math.abs(gap) < 1, `${gap}px below the footer`);
  // On a small screen it comes after the page and covers none of it.
  await page.setViewportSize({ width: 360, height: 780 });
  assert.ok(await page.evaluate(() => {
    scrollTo(0, 0);
    return document.querySelector('.site-footer').getBoundingClientRect().top >= document.getElementById('main').getBoundingClientRect().bottom - 1;
  }));
  await device.close();
});

test('Back to top goes to the top and takes the keyboard along', async () => {
  const { device, page } = await openSample({ viewport: { width: 360, height: 780 } });
  await page.locator('#btn-footer-top').scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(() => scrollY > 0));
  await page.click('#btn-footer-top');
  await until(() => page.evaluate(() => scrollY === 0), 'the top');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main');
  await device.close();
});

test('the email switch is saved, and goes back when it cannot be', async () => {
  const server = new FakeSupabase();
  const { id: userId } = server.addUser('owner@example.com');
  server.seed(userId, { profile: { username: 'Owner', avatar: 'data:,', notifyOptIn: false, jobTitle: '', jobTitleHistory: [] } });
  const device = await openDevice(server, { motion: false });
  const page = await login(device, 'owner@example.com');
  const isOn = () => page.isChecked('#btn-notify-optin');
  const saved = () => JSON.stringify(server.snapshot(userId)).includes('"notifyOptIn":true');
  assert.equal(await textOf(page, '#footer-sync-label'), 'Synced to cloud');
  assert.equal(await isOn(), false);
  await page.click('#notify-optin-title');
  await until(saved, 'the choice to be saved');
  assert.equal(await isOn(), true);
  await page.reload();
  await until(isOn, 'the switch to be on after a refresh');
  await until(async () => (await textOf(page, '#save-indicator')) === 'All changes saved', 'the page to be ready');
  server.fail = ({ method }) => method !== 'GET' && 'error';
  await page.click('#btn-notify-optin');
  await until(isOn, 'the switch to go back');
  assert.equal(saved(), true);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('without an account the email switch stays off and says why', async () => {
  const { device, page } = await openSample();
  await page.click('#btn-notify-optin');
  await until(async () => (await textOf(page, '#toast')).includes('Sign in'), 'the message');
  assert.equal(await page.isChecked('#btn-notify-optin'), false);
  await device.close();
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`the footer fits every screen, with large amounts (${lang})`, async () => {
    const { device, page } = await openSample({ lang, large: true, viewport: { width: 320, height: 780 } });
    for (const width of [320, 360, 393, 600, 700, 768, 999, 1000, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      const problems = (await page.evaluate(layoutProblems)).filter((p) => /footer|social|notify|page is/.test(p));
      assert.deepEqual(problems, [], `${width}px`);
    }
    await device.close();
  });
}
