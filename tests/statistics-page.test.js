'use strict';
// Statistics: moving between periods, the breakdowns, the facts, an empty period and small screens.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const openStats = async (options) => {
  const { device, page } = await openSample(options);
  await clickIn(page, '.tab-btn[data-tab="stats"]');
  return { device, page };
};
const label = (page) => textOf(page, '#stats-label');

test('it opens on this month, and the arrows move by the length of the period', async () => {
  const { device, page } = await openStats();
  assert.equal(await label(page), 'December 2026');
  assert.equal(await textOf(page, '#stats-before'), 'Compared with November 2026');
  assert.equal(await page.isVisible('#stats-now'), false);
  for (const [scope, before, compared] of [
    ['month', 'November 2026', 'October 2026'],
    ['day', 'Friday, December 25, 2026', 'Thursday, December 24, 2026'],
    ['year', 'Year 2025', 'Year 2024'],
    ['range', 'Dec 13, 2026 – Dec 19, 2026', 'Dec 6, 2026 – Dec 12, 2026'],
  ]) {
    await page.click(`#stats-scope-toggle [data-scope="${scope}"]`);
    const now = await label(page);
    await page.click('#stats-prev');
    assert.equal(await label(page), before);
    assert.equal(await textOf(page, '#stats-before'), 'Compared with ' + compared);
    await page.click('#stats-next');
    assert.equal(await label(page), now);
    await page.click('#stats-prev');
    await page.click('#stats-now');
    assert.equal(await label(page), now);
    assert.equal(await page.isVisible('#stats-now'), false);
  }
  // Over the end of a year, and from a long month to a short one.
  await page.click('#stats-scope-toggle [data-scope="month"]');
  await page.fill('#stats-month', '2027-01');
  await page.click('#stats-prev');
  assert.equal(await label(page), 'December 2026');
  await page.fill('#stats-month', '2028-03');
  await page.click('#stats-prev');
  assert.equal(await label(page), 'February 2028');
  await page.click('#stats-scope-toggle [data-scope="range"]');
  await page.fill('#stats-range-start', '2026-12-10'); // the wrong way round
  await page.fill('#stats-range-end', '2026-12-01');
  assert.equal(await label(page), 'Dec 1, 2026 – Dec 10, 2026');
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('an unfinished year is shown without broken figures', async () => {
  const { device, page } = await openStats();
  await page.click('#stats-scope-toggle [data-scope="year"]');
  for (const typed of ['202', '0', '-5', '99999', '']) {
    await page.fill('#stats-year', typed);
    await page.press('#stats-year', 'Tab');
    assert.doesNotMatch(await page.locator('#panel-stats').innerText(), /NaN|Invalid|undefined|Infinity/, typed);
  }
  assert.equal(await label(page), 'Year 2026');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a swipe on the green card turns the period, the other way in Arabic', async () => {
  for (const [lang, month] of [['en', '2026-11'], ['ar', '2027-01']]) {
    const { device, page } = await openStats({ lang, viewport: PHONE, touch: true });
    await page.evaluate(() => {
      const card = document.getElementById('stats-sum');
      const at = (x) => [new Touch({ identifier: 1, target: card, clientX: x, clientY: 400 })];
      const send = (type, x) => card.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : at(x), changedTouches: at(x), bubbles: true }));
      send('touchstart', 100); send('touchmove', 160); send('touchmove', 220); send('touchend', 220);
    });
    assert.equal(await page.inputValue('#stats-month'), month, lang);
    await device.close();
  }
});

test('pressing a category picks out its share in both rings, and it stays chosen in the next period', async () => {
  const { device, page } = await openStats({ large: true, viewport: PHONE });
  const holes = () => page.locator('#stats-expenses .donut-hole').allInnerTexts().then((t) => t.map((x) => x.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(await holes(), ['USD', 'LBP']);
  const row = page.locator('#stats-expenses .bd-row', { hasText: 'Food' });
  await row.click();
  assert.equal(await row.getAttribute('aria-pressed'), 'true');
  assert.equal((await holes())[0], 'USD <1%');
  assert.equal(await page.locator('#stats-expenses .slice:not(.is-faint)').count(), 1);
  assert.equal(await page.locator('#stats-accounts .is-faint').count(), 0);
  await page.click('#stats-prev');
  assert.equal(await row.getAttribute('aria-pressed'), 'true');
  await row.click();
  assert.deepEqual(await holes(), ['USD', 'LBP']);
  assert.equal(await page.locator('#stats-expenses .is-faint').count(), 0);
  await device.close();
});

test('a period without entries says so and hides the empty cards', async () => {
  const { device, page } = await openStats({ viewport: PHONE });
  await page.fill('#stats-month', '2020-05');
  assert.equal(await page.isVisible('#stats-empty'), true);
  for (const id of ['stats-jump', 'stats-part-flow', 'stats-part-categories', 'stats-habits']) assert.equal(await page.isVisible('#' + id), false, id);
  assert.equal(await page.isVisible('#stats-mom-card'), true);
  assert.equal(await page.isVisible('#stats-part-calendar'), true);
  await page.click('#stats-now');
  assert.equal(await page.isVisible('#stats-empty'), false);
  assert.equal(await page.isVisible('#stats-jump'), true);
  await device.close();
});

test('the jump bar goes to a part of the page, and the bars suit the period', async () => {
  const { device, page } = await openStats({ viewport: PHONE });
  for (const [part, name] of [['details', 'Details'], ['categories', 'Categories'], ['flow', 'Money flow']]) {
    await page.click(`#stats-jump [data-part="stats-part-${part}"]`);
    assert.equal(await textOf(page, '#stats-jump .on'), name);
    await until(() => page.evaluate((id) => {
      const top = document.getElementById(id).getBoundingClientRect().top, bar = document.getElementById('stats-jump').getBoundingClientRect().bottom;
      return top >= bar && top < bar + 60;
    }, `stats-part-${part}`), name);
  }
  const step = () => textOf(page, '#stats-trend-toggle .on');
  assert.equal(await step(), 'Daily');
  await page.click('#stats-scope-toggle [data-scope="year"]');
  assert.equal(await step(), 'Monthly');
  await page.click('#stats-trend-toggle [data-gran="weekly"]');
  await page.click('#stats-prev');
  await page.click('#stats-next');
  assert.equal(await step(), 'Weekly'); // chosen by the person
  await device.close();
});

test('on a phone the table keeps its month names whole and in view while it moves sideways', async () => {
  for (const lang of ['en', 'ar', 'fr']) {
    const { device, page } = await openStats({ lang, viewport: PHONE });
    await page.click('#stats-scope-toggle [data-scope="year"]');
    const cells = await page.evaluate(() => {
      const scroll = document.querySelector('#panel-stats .table-scroll');
      scroll.scrollLeft = document.dir === 'rtl' ? -9999 : 9999;
      const frame = scroll.getBoundingClientRect();
      return [...scroll.querySelectorAll('tr > :first-child')].map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const box = cell.getBoundingClientRect();
        return { lines: range.getClientRects().length, moved: scroll.scrollLeft !== 0, inView: box.left >= frame.left - 1 && box.right <= frame.right + 1 };
      });
    });
    assert.equal(cells.length, 13);
    for (const cell of cells) assert.deepEqual(cell, { lines: 1, moved: true, inView: true }, lang);
    await device.close();
  }
});

test('every scope fits, with large amounts, on every size of screen', async () => {
  for (const [lang, sizes] of [['en', [320, 360, 768, 1000, 1200, 1920]], ['ar', [320, 393, 700, 1100]], ['fr', [320, 360, 820, 1280]]]) {
    const { device, page } = await openStats({ lang, large: true });
    await page.evaluate(() => { document.querySelectorAll('#toast, .toast').forEach((el) => { el.style.display = 'none'; }); });
    for (const width of sizes) {
      await page.setViewportSize({ width, height: 900 });
      for (const scope of ['day', 'month', 'year', 'range']) {
        await clickIn(page, `#stats-scope-toggle [data-scope="${scope}"]`);
        await page.evaluate(() => document.querySelectorAll('#panel-stats .show-all[aria-expanded="false"]').forEach((b) => b.click()));
        assert.deepEqual(await page.evaluate(layoutProblems), [], `${lang}, ${width}px, ${scope}`);
      }
    }
    assert.deepEqual([...page.problems, ...page.consoleErrors], []);
    await device.close();
  }
});
