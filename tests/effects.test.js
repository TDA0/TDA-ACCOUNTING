'use strict';
// The effects that answer what was done: money that counts, a saved check mark,
// a new row that glows, months that turn by swiping, and buttons that stay in reach.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const go = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
const quickAdd = async (page, amount) => {
  await clickIn(page, '#btn-fab-quickadd');
  await page.fill('#qa-amount', amount);
  await clickIn(page, '#qa-save');
};

test('the balance counts to its exact amount, from the old one when it changes', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await page.evaluate(() => {
    window.seen = [];
    new MutationObserver(() => window.seen.push(document.getElementById('ov-kpi-balance-usd').textContent))
      .observe(document.getElementById('ov-kpi-balance-usd'), { childList: true });
  });
  const amounts = () => page.evaluate(() => window.seen.map((t) => Number(t.replace(/[$,]/g, ''))));
  await go(page, 'overview');
  await until(async () => (await textOf(page, '#ov-kpi-balance-usd')) === '$434.50' && (await amounts()).length > 3, 'the balance');
  await page.evaluate(() => { window.seen = []; });
  await quickAdd(page, '34.50');
  await until(async () => (await textOf(page, '#ov-kpi-balance-usd')) === '$400.00', 'the new balance');
  const between = await amounts();
  assert.ok(between.every((n) => n >= 400 && n <= 434.5), 'never outside the two amounts: ' + between);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('without movement a figure is written at once', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  assert.equal(await page.evaluate(() => {
    document.querySelector('.tab-btn[data-tab="overview"]').click();
    return document.getElementById('ov-kpi-balance-usd').textContent;
  }), '$434.50');
  await device.close();
});

test('a saved entry is confirmed with a check mark, a refusal is not, and its row glows once', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await go(page, 'list');
  const toastIs = (kind) => page.evaluate((k) => document.getElementById('toast').matches(`.show.${k}`), kind);
  await quickAdd(page, '0');
  await until(() => toastIs('err'), 'the refusal');
  assert.equal(await toastIs('done'), false);
  await page.fill('#qa-amount', '5');
  await clickIn(page, '#qa-save');
  await until(() => toastIs('done'), 'the confirmation');
  const glowing = () => page.evaluate(() => [...document.querySelectorAll('#ledger-list .ledger-row')]
    .filter((row) => row.getAnimations().some((a) => a.effect.getKeyframes().some((k) => k.backgroundColor)))
    .map((row) => row.querySelector('.lr-amt').textContent.trim()));
  assert.deepEqual(await glowing(), ['-$5.00']);
  await until(async () => (await glowing()).length === 0, 'the glow to end');
  await page.fill('#list-search', 'food');
  await page.fill('#list-search', '');
  assert.deepEqual(await glowing(), [], 'rows that come back after a search are not new');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('swiping the calendar turns the month, the other way round in Arabic, and scrolling does not', async () => {
  for (const [lang, next] of [['en', 'January 2027'], ['ar', null]]) {
    const { device, page } = await openSample({ lang, viewport: PHONE, motion: true, touch: true });
    await go(page, 'tracker');
    const finger = await page.context().newCDPSession(page);
    const month = () => textOf(page, '#actcal-title');
    const first = await month();
    const swipe = async (x, y) => {
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 480 }] });
      for (let i = 1; i <= 5; i++) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180 + (x * i) / 5, y: 480 + (y * i) / 5 }] });
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(20, -60);
    assert.equal(await month(), first, 'scrolling keeps the month');
    await swipe(lang === 'ar' ? 120 : -120, 5);
    await until(async () => (await month()) !== first, 'the next month');
    const later = await month();
    if (next) assert.equal(later, next);
    assert.match(later, /2027/);
    await swipe(lang === 'ar' ? -120 : 120, 5);
    await until(async () => (await month()) === first, 'the first month again');
    assert.equal(await page.evaluate(() => document.querySelectorAll('.modal-overlay.open').length), 0, 'a swipe opens no day');
    assert.deepEqual(page.problems, []);
    await device.close();
  }
});

test('the save button of a long window stays on the screen, and at its end covers nothing', async () => {
  const { device, page } = await openSample({ viewport: { width: 360, height: 600 } });
  await clickIn(page, '#btn-fab-quickadd');
  await clickIn(page, '#qa-type-toggle [data-qatype="transfer"]');
  const at = () => page.evaluate(() => {
    const box = document.querySelector('#modal-quickadd .modal-box');
    const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
    return { long: box.scrollHeight > box.clientHeight, save: rect('#qa-save').bottom, top: rect('#qa-save').top, last: rect('#qa-note-toggle').bottom };
  });
  const before = await at();
  assert.ok(before.long && before.save <= 600, JSON.stringify(before));
  await page.evaluate(() => { document.querySelector('#modal-quickadd .modal-box').scrollTop = 9999; });
  const end = await at();
  assert.ok(end.last <= end.top, JSON.stringify(end));
  await device.close();
});
