'use strict';
// The logo: one drawing, used by the pages, the report and the app icons.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openSample, shutdown, clickIn, until } = require('./support/app');

after(shutdown);

const file = (name) => fs.readFileSync(path.join(__dirname, '..', 'dist-check', name));

test('the browser tab icon matches the logo in the code', async () => {
  const { logoTile } = await import('../src/icons/logo.js');
  assert.equal(file('favicon.svg').toString().trim(), logoTile({ radius: 12 }), 'run npm run icons');
});

test('every home screen icon exists at the size it claims', () => {
  const { icons } = JSON.parse(file('site.webmanifest'));
  const pictures = icons.filter((i) => i.type === 'image/png').map((i) => [i.src, i.sizes]);
  assert.equal(pictures.length, 3);
  for (const [name, sizes] of [...pictures, ['apple-touch-icon.png', '180x180']]) {
    const png = file(name);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, name);
  }
});

test('the logo shows in the menu, the phone header and the report', async () => {
  const { device, page } = await openSample({ viewport: { width: 1280, height: 900 } });
  assert.equal(await page.locator('#btn-brand-home .brand__mark').isVisible(), true);
  await clickIn(page, '.tab-btn[data-tab="report"]');
  await clickIn(page, '#btn-generate');
  await until(() => page.locator('.lh-logo').first().isVisible(), 'the logo on the report');
  await page.setViewportSize({ width: 360, height: 740 });
  assert.equal(await page.locator('.topbar .brand__mark').isVisible(), true);
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});
