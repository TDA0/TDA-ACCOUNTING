'use strict';
// A page of the PDF on the whole screen, to zoom into anywhere.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };

const open = async (options = {}) => {
  const { device, page } = await openSample({ large: true, viewport: PHONE, touch: true, ...options });
  await clickIn(page, '.tab-btn[data-tab="report"]');
  await clickIn(page, '[data-quick="this-month"]');
  await clickIn(page, '#btn-generate');
  await clickIn(page, '#btn-pdf');
  await until(() => page.evaluate(() => /^blob:/.test(document.getElementById('btn-download-pdf').getAttribute('href') || '')), 'the PDF', 60000);
  await page.click('#btn-pdf-zoom');
  await until(() => page.evaluate(() => document.querySelector('#viewer-page iframe')?.style.visibility === ''), 'the sheet');
  return { device, page };
};
/* The stage, the page on it, and how much it is zoomed. */
const look = (page) => page.evaluate(() => {
  const box = (id) => { const { left, top, right, bottom, width } = document.getElementById(id).getBoundingClientRect(); return { left, top, right, bottom, width }; };
  return {
    stage: box('viewer-stage'), page: box('viewer-page'), percent: parseInt(document.getElementById('viewer-whole').textContent.replace(/\D/g, ''), 10),
    number: Number(document.getElementById('viewer-label').textContent.match(/\d+/)[0]), open: !document.getElementById('page-viewer').hidden,
  };
});
const isWhole = ({ stage, page, percent }) => percent === 100 && page.left >= stage.left && page.right <= stage.right && page.top >= stage.top && page.bottom <= stage.bottom;
const fingers = async (page) => {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, spots) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: spots.map(([x, y], id) => ({ x, y, id })) });
  return async (from, to, steps = 8) => {
    await send('touchStart', from);
    for (let i = 1; i <= steps; i++) {
      await send('touchMove', from.map(([x, y], k) => [x + (to[k][0] - x) * i / steps, y + (to[k][1] - y) * i / steps]));
    }
    await send('touchEnd', []);
  };
};

test('the button shows the whole page on the whole screen, on phones upright and on their side', async () => {
  for (const [lang, viewport] of [['en', PHONE], ['ar', PHONE], ['fr', { width: 740, height: 360 }]]) {
    const { device, page } = await open({ lang, viewport });
    const seen = await look(page);
    assert.ok(isWhole(seen), JSON.stringify(seen));
    assert.ok(seen.page.width > seen.stage.width * 0.9 || seen.page.bottom - seen.page.top > (seen.stage.bottom - seen.stage.top) * 0.9, 'as large as fits');
    await until(() => page.evaluate(() => !!document.fullscreenElement), 'full screen');
    const covered = await page.evaluate(() => { const { width, height } = document.getElementById('page-viewer').getBoundingClientRect(); return width === innerWidth && height === innerHeight; });
    assert.equal(covered, true);
    for (const id of ['viewer-close', 'viewer-prev', 'viewer-out', 'viewer-whole', 'viewer-in', 'viewer-next']) {
      const { left, top, right, bottom } = await page.evaluate((i) => document.getElementById(i).getBoundingClientRect().toJSON(), id);
      assert.ok(left >= 0 && top >= 0 && right <= viewport.width && bottom <= viewport.height, id + ' is on the screen');
    }
    assert.deepEqual(page.problems, []);
    await device.close();
  }
});

test('two fingers zoom into the spot between them, one finger moves the page, and it never leaves the screen', async () => {
  const { device, page } = await open();
  const drag = await fingers(page);
  const before = await look(page);
  const spot = [120, 300];
  const under = ({ page: p }) => [(spot[0] - p.left) / p.width, (spot[1] - p.top) / p.width];
  await drag([[spot[0] - 20, spot[1]], [spot[0] + 20, spot[1]]], [[spot[0] - 100, spot[1]], [spot[0] + 100, spot[1]]]);
  await page.waitForTimeout(50);
  const near = await look(page);
  assert.ok(near.percent > 450 && near.percent < 550, near.percent + '%');
  under(near).forEach((at, i) => assert.ok(Math.abs(at - under(before)[i]) < 0.01, 'the same spot is under the fingers'));
  await drag([[200, 400]], [[140, 360]]);
  const there = await look(page);
  assert.ok(Math.abs(there.page.left - near.page.left + 60) < 10 && Math.abs(there.page.top - near.page.top + 40) < 10, 'it follows the finger');
  for (let i = 0; i < 12; i++) await drag([[40, 200]], [[320, 600]], 3);
  const corner = await look(page);
  assert.ok(corner.page.left <= corner.stage.left + 9 && corner.page.top <= corner.stage.top + 9, 'the corner is as far as it goes');
  assert.equal(corner.number, 1, 'moving a zoomed page does not turn it');
  await drag([[40, 300], [320, 300]], [[170, 300], [190, 300]]);
  await until(async () => isWhole(await look(page)), 'the whole page again');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a double tap goes near and back, and the buttons zoom to a limit', async () => {
  const { device, page } = await open();
  const twice = async () => { await page.touchscreen.tap(100, 300); await page.touchscreen.tap(100, 300); };
  await twice();
  assert.equal((await look(page)).percent, 250);
  await twice();
  assert.ok(isWhole(await look(page)));
  assert.equal(await page.isDisabled('#viewer-out'), true);
  for (let i = 0; i < 12; i++) await page.click('#viewer-in');
  assert.equal((await look(page)).percent, 1600);
  await page.click('#viewer-whole');
  assert.ok(isWhole(await look(page)));
  await device.close();
});

test('zoomed in, the letters are drawn again and not a stretched picture', async () => {
  const { device, page } = await open();
  for (let i = 0; i < 6; i++) await page.click('#viewer-in');
  const shown = await page.evaluate(() => {
    const frame = document.querySelector('#viewer-page iframe');
    const wordsWidth = frame.contentDocument.querySelector('.rpt-cover').getBoundingClientRect().width;
    return { words: frame.contentDocument.body.innerText, wordsWidth, moving: document.getElementById('viewer-page').classList.contains('is-moving') };
  });
  assert.match(shown.words, /December 2026/);
  assert.ok(shown.wordsWidth > 600, 'laid out as on paper, not as on a phone');
  await until(() => page.evaluate(() => !document.getElementById('viewer-page').classList.contains('is-moving')), 'the page to come to rest');
  await device.close();
});

test('a swipe turns the whole page the way the language reads, and each page starts whole', async () => {
  for (const [lang, to] of [['en', 60], ['ar', 300]]) {
    const { device, page } = await open({ lang });
    const drag = await fingers(page);
    await drag([[180, 300]], [[to, 300]]);
    const second = await look(page);
    assert.equal(second.number, 2, lang);
    assert.ok(isWhole(second));
    await page.click('#viewer-in');
    await page.click('#viewer-next');
    const third = await look(page);
    assert.equal(third.number, 3);
    assert.ok(isWhole(third));
    await until(() => page.evaluate(() => /3/.test(document.querySelector('#viewer-page iframe').contentDocument.querySelector('.pdf-sheet-foot').lastChild.textContent)), 'the third sheet');
    await drag([[180, 300]], [[180 - (to - 180) / 6, 300]]);
    assert.equal((await look(page)).number, 3, 'a small move turns nothing');
    await device.close();
  }
});

test('Back, Escape and the cross close it, and the report is as it was', async () => {
  const { device, page } = await open();
  const closed = async (how) => {
    await until(async () => !(await look(page)).open, how + ' to close it');
    const after = await page.evaluate(() => ({ hash: location.hash, overflow: getComputedStyle(document.body).overflow, inert: document.getElementById('main-app').inert }));
    assert.equal(after.hash, '#report', how);
    assert.notEqual(after.overflow, 'hidden', how);
    assert.equal(after.inert, false, how);
    await until(() => page.evaluate(() => !document.fullscreenElement), 'full screen to end');
  };
  await page.goBack();
  await closed('Back');
  await page.click('#pdf-page-img');
  await page.keyboard.press('Escape');
  await closed('Escape');
  await page.click('#btn-pdf-zoom');
  await page.click('#viewer-close');
  await closed('the cross');
  await page.click('#btn-pdf-zoom');
  await until(() => page.evaluate(() => !!document.fullscreenElement), 'full screen');
  await page.evaluate(() => document.exitFullscreen());
  await closed('leaving full screen');
  assert.deepEqual(page.problems, []);
  await device.close();
});
