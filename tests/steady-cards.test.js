'use strict';
// Cards that get other content grow and shrink to it, instead of jumping (src/components/steady-cards.js).

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const go = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
const running = (a) => a.playState === 'running' && a.timeline === document.timeline && a.effect.getTiming().iterations !== Infinity;
const atRest = (page) => until(() => page.evaluate((code) => !document.getAnimations().some(new Function(`return ${code}`)()), running.toString()), 'everything to come to rest');

/* The height of a card before a press, in the first picture after it, and at rest. */
async function heights(page, press, card) {
  await page.locator(press).scrollIntoViewIfNeeded();
  await atRest(page);
  const first = await page.evaluate(async ([button, sel]) => {
    const el = document.querySelector(sel);
    const before = el.offsetHeight;
    document.querySelector(button).click();
    await new Promise(requestAnimationFrame);
    // Told after the site's own observer, right before the picture is painted. On a busy computer a message could come before it.
    await new Promise((done) => { const seen = new ResizeObserver(() => { seen.disconnect(); done(); }); seen.observe(el); });
    for (const a of document.getAnimations()) if (a.timeline === document.timeline && a.playState === 'running') { a.pause(); a.currentTime = 0; }
    const painted = el.offsetHeight;
    for (const a of document.getAnimations()) if (a.playState === 'paused') a.play();
    return { before, painted };
  }, [press, card]);
  await atRest(page);
  return { ...first, after: await page.evaluate((sel) => document.querySelector(sel).offsetHeight, card) };
}

test('a card starts from the height it had, whatever changed in it', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  for (const [tab, press, card] of [
    ['list', '#panel-list [data-period="month"]', '.list-tools'],
    ['stats', '[data-calscope="month"]', '#stats-part-calendar'],
    ['tracker', '[data-view="year"]', '#actcal-card'],
    ['bills', '#due-prev', '#due-calendar'],
    ['add', '#panel-add [data-type="transfer"]', '#panel-add .entry-details'],
  ]) {
    await go(page, tab);
    if (tab === 'list') await clickIn(page, '#list-filters-toggle');
    const { before, painted, after } = await heights(page, press, card);
    assert.ok(Math.abs(after - before) > 20, `${tab}: the content changed the card, ${before} to ${after}`);
    assert.ok(Math.abs(painted - before) <= 2, `${tab}: ${before}, painted ${painted}, ${after}`);
  }
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('what is in a card that shrinks keeps its place', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await go(page, 'accounts');
  await atRest(page);
  await page.click('#link-card .btn.primary');
  await atRest(page);
  await page.evaluate(() => document.querySelector('#link-card').scrollIntoView());
  const places = () => page.evaluate(() => {
    const top = document.querySelector('#link-card').getBoundingClientRect().top;
    return [...document.querySelectorAll('#link-card > *')].map((el) => Math.round(el.getBoundingClientRect().top - top));
  });
  await page.evaluate(async () => {
    document.querySelector('#confirm-ok').click();
    const card = document.querySelector('#link-card');
    for (let i = 0; i < 300 && !card.getAnimations().length; i++) await new Promise(requestAnimationFrame);
    for (const a of card.getAnimations()) { a.pause(); a.currentTime = 0; }
  });
  const early = await places();
  await page.evaluate(() => document.querySelector('#link-card').getAnimations().forEach((a) => a.play()));
  await atRest(page);
  assert.deepEqual(early, await places());
  await device.close();
});

test('pressed again and again, a card ends at the height of its content', async () => {
  const { device, page } = await openSample({ viewport: PHONE, motion: true });
  await go(page, 'add');
  await atRest(page);
  await page.evaluate(async () => {
    for (const type of ['transfer', 'salary', 'expense', 'transfer', 'income', 'salary', 'expense']) {
      document.querySelector(`#panel-add [data-type="${type}"]`).click();
      await new Promise((done) => { setTimeout(done, 60); });
    }
  });
  await atRest(page);
  const cut = await page.evaluate(() => [...document.querySelectorAll('#panel-add .card')].filter((el) => el.style.height || el.scrollHeight > el.offsetHeight + 1).length);
  assert.equal(cut, 0);
  assert.equal(await page.locator('#f-category-choices button').count() > 3, true, 'the categories are back');
  await device.close();
});

test('with less motion asked for, a card has its new height at once', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  await go(page, 'stats');
  const { painted, after } = await heights(page, '[data-calscope="month"]', '#stats-part-calendar');
  assert.equal(painted, after);
  await device.close();
});
