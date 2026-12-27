'use strict';
// The moving picture on the sign-in page: it moves, keeps clear of the words,
// respects "less motion", and stops once the user is in.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDevice, shutdown, until, clickIn, pause } = require('./support/app');

after(shutdown);

const noServer = { handle: async () => ({ status: 500, body: {} }) };
async function openSignIn({ width = 1440, height = 900, lang = 'en' } = {}) {
  const device = await openDevice(noServer, { viewport: { width, height }, localStorage: { tda_language: lang } });
  const page = await device.newTab();
  await until(() => page.evaluate((l) => document.documentElement.lang === l, lang), 'the language');
  return { device, page };
}
const picture = (page) => page.evaluate(() => document.getElementById('money-flow').toDataURL());
const isBlank = (page) => page.evaluate(() => {
  const c = document.getElementById('money-flow');
  return !c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean);
});

for (const [width, height] of [[320, 640], [360, 740], [820, 1180], [900, 700], [1440, 900]]) {
  for (const lang of ['en', 'ar', 'fr']) {
    test(`the picture moves and covers no words at ${width}px (${lang})`, async () => {
      const { device, page } = await openSignIn({ width, height, lang });
      await until(async () => !(await isBlank(page)), 'the streams');
      const before = await picture(page);
      await until(async () => (await picture(page)) !== before, 'movement');
      const problems = await page.evaluate(() => {
        const range = document.createRange();
        const textBoxes = (el) => { range.selectNodeContents(el); return [...range.getClientRects()]; };
        const found = [];
        if (document.documentElement.scrollWidth > innerWidth) found.push('wider than the screen');
        const words = [...document.querySelectorAll('.auth-brand .brand, .auth-brand__words p')];
        for (const place of document.querySelectorAll('.money-places li > *')) {
          const p = place.getBoundingClientRect();
          if (!p.width) continue;
          if (p.left < 0 || p.right > innerWidth) found.push('off the screen: ' + place.textContent);
          for (const el of words) for (const r of textBoxes(el)) {
            if (r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top) found.push('covers: ' + el.textContent);
          }
        }
        return found;
      });
      assert.deepEqual([...problems, ...page.problems, ...page.consoleErrors], []);
      await device.close();
    });
  }
}

test('the picture stands still when the device asks for less motion', async () => {
  const { device, page } = await openSignIn();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await pause(300);
  assert.equal(await isBlank(page), false);
  const before = await picture(page);
  await pause(400);
  assert.equal(await picture(page), before);
  await device.close();
});

test('the picture stops after signing in and is hidden from screen readers', async () => {
  const { device, page } = await openSignIn();
  assert.equal(await page.locator('#money-flow[aria-hidden="true"], #money-places[aria-hidden="true"]').count(), 2);
  await clickIn(page, '#auth-skip');
  await until(() => page.evaluate(() => !document.getElementById('auth-screen').getClientRects().length), 'the app');
  await pause(200);
  const before = await picture(page);
  await pause(400);
  assert.equal(await picture(page), before);
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});
