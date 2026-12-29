'use strict';
// How things move from one state to the next: nothing flashes, flies off or jumps,
// also when it is pressed again before it came to rest.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const go = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
// The faded edges of a wide chart follow its scroll place, not the clock, and never end.
const atRest = (page) => until(() => page.evaluate(() => document.getAnimations().every((a) => a.playState !== 'running' || a.timeline !== document.timeline || a.effect.getTiming().iterations === Infinity)), 'everything to come to rest');

/* Presses a button and looks at something in every frame that follows. */
const watch = (page, press, look, ms = 500) => page.evaluate(async ([selector, code, time]) => {
  const see = new Function(`return (${code})()`);
  document.querySelector(selector).click();
  await null; // what is painted first, not what is there while the press is still being handled
  const seen = [see()];
  const start = performance.now();
  while (performance.now() - start < time) { await new Promise(requestAnimationFrame); seen.push(see()); }
  return seen;
}, [press, look.toString(), ms]);

test('the mark of a choice stays inside its group while the window grows', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await go(page, 'bills');
  await clickIn(page, '.bill-toggle-btn[data-id="x1"]');
  await atRest(page);
  const seen = await watch(page, '[data-pay="USD LBP"]', () => {
    const chosen = document.querySelector('#modal-pay-bill [data-pay="USD LBP"]');
    const box = chosen.getBoundingClientRect(), group = chosen.parentElement.getBoundingClientRect();
    const [x, y = 0] = getComputedStyle(chosen, '::before').translate.split(' ').map((n) => parseFloat(n) || 0);
    return { left: box.left + x - group.left, top: box.top + y - group.top, right: group.right - box.right - x, sheet: document.querySelector('#modal-pay-bill .modal-box').offsetHeight };
  });
  assert.ok(seen.every((s) => s.top > -1 && s.top < 12 && s.left > -1 && s.right > -1), JSON.stringify(seen));
  assert.ok(seen[0].left < 20, 'it starts at the old choice, before anything is painted');
  assert.ok(seen.at(-1).sheet > seen[0].sheet, 'the window grew');
  // Looked at with its clock stopped: a busy computer may paint nothing between the first moment and the last.
  await clickIn(page, '[data-pay="USD"]');
  await atRest(page);
  const [start, early, end] = await page.evaluate(async () => {
    const height = () => document.querySelector('#modal-pay-bill .modal-box').scrollHeight; // the window itself stops at the edge of the phone
    document.querySelector('[data-pay="USD LBP"]').click();
    await null;
    return [0, 60, 10000].map((time) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = time; } return height(); });
  });
  assert.ok(early > start && early < end, `it grows on the way: ${start}, ${early}, ${end}`);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a page never shows for a moment before it moves in, and is never blank', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await go(page, 'overview');
  await atRest(page);
  const seen = await watch(page, '.tab-btn[data-tab="budgets"]', () => Number(getComputedStyle(document.querySelector('#panel-budgets .card')).opacity));
  assert.ok(seen[0] < 0.5 && seen[0] > 0, 'faint at first: ' + seen[0]);
  assert.ok(seen.every((opacity, i) => i === 0 || opacity >= seen[i - 1]), 'and only ever clearer: ' + seen);
  // A slow machine can still be at 0.999 when the watching ends.
  await atRest(page);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#panel-budgets .card')).opacity), '1');
  await device.close();
});

test('filters open and close in place, and turn around when pressed again on the way', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await go(page, 'list');
  await atRest(page);
  const height = () => { const el = document.getElementById('list-filters-panel'); return el.checkVisibility() ? el.offsetHeight : 0; };
  const opening = await watch(page, '#list-filters-toggle', height);
  assert.ok(opening[0] < 20 && opening.at(-1) > 300, String(opening));
  const closing = await watch(page, '#list-filters-toggle', height, 80);
  assert.ok(closing.at(-1) > 0, 'still folding');
  const again = await watch(page, '#list-filters-toggle', height);
  assert.ok(Math.min(...again) > 0, 'it goes on from where it was: ' + again);
  assert.equal(again.at(-1), opening.at(-1));
  await clickIn(page, '#list-filters-toggle');
  await until(async () => !(await page.isVisible('#list-filters-panel')), 'the filters to be gone');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('months turned quickly are never blank and end at their own height', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await go(page, 'tracker');
  await atRest(page);
  for (let i = 0; i < 4; i++) {
    const seen = await watch(page, '#actcal-next', () => Number(getComputedStyle(document.getElementById('actcal-grid-wrap')).opacity), 60);
    assert.ok(Math.min(...seen) >= 0.3, String(seen));
  }
  assert.equal(await textOf(page, '#actcal-title'), 'April 2027');
  await atRest(page);
  assert.deepEqual(await page.evaluate(() => {
    const grid = document.getElementById('actcal-grid-wrap');
    return [grid.scrollHeight - grid.clientHeight, grid.style.translate, grid.style.clipPath];
  }), [0, '', '']);
  await device.close();
});

test('a dismissed reminder folds away, and the others stay', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await clickIn(page, '#btn-bell');
  const count = () => page.evaluate(() => document.querySelectorAll('#rem-popover-list .reminder-item').length);
  const before = await count();
  assert.ok(before > 1);
  await clickIn(page, '#rem-popover-list .reminder-dismiss');
  await until(async () => (await count()) === before - 1, 'the reminder to go');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('dark mode comes at once without movement, and with it when pressed twice', async () => {
  for (const motion of [false, true]) {
    const { device, page } = await openSample({ viewport: PHONE, motion });
    await go(page, 'settings');
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    await clickIn(page, '#setting-darkmode-toggle');
    if (!motion) assert.equal(await theme(), 'dark');
    await until(async () => (await theme()) === 'dark', 'the dark page');
    await clickIn(page, '#setting-lightmode-toggle');
    await clickIn(page, '#setting-darkmode-toggle');
    await until(async () => (await theme()) === 'dark', 'the last choice');
    await page.waitForTimeout(150);
    assert.equal(await theme(), 'dark');
    assert.equal(await page.isChecked('#setting-darkmode-toggle'), true);
    assert.deepEqual(page.problems, []);
    await device.close();
  }
});
