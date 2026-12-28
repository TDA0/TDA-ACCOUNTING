'use strict';
// Overview: cards that stay closed until pressed, and the Reminders, Bills and Budgets cards.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const EMPTY = {
  'accounting:bills': '[]', 'accounting:recurring': '[]', 'accounting:birthdays': '[]',
  'accounting:budgets': JSON.stringify({ overallUSD: 0, overallLBP: 0, categories: [] }),
};
const words = (page, selector) => page.evaluate((s) => document.querySelector(s).innerText.replace(/\s+/g, ' ').trim(), selector);

test('the converter and the price cards are closed until pressed, and close again', async () => {
  for (const [lang, show, hide] of [['en', 'Show', 'Hide'], ['ar', 'عرض', 'إخفاء'], ['fr', 'Afficher', 'Masquer']]) {
    const { device, page } = await openSample({ lang, viewport: PHONE });
    await clickIn(page, '.tab-btn[data-tab="overview"]');
    for (const id of ['converter', 'goldfuel-calc', 'gold', 'fuel']) {
      const card = `#ov-${id}-card`, button = `${card} > summary .disclosure`;
      const open = () => page.evaluate((s) => document.querySelector(s).open, card);
      const fits = () => page.evaluate((s) => { const b = document.querySelector(s); return b.scrollWidth <= b.clientWidth; }, button);
      assert.equal(await open(), false, id);
      assert.equal(await words(page, button), show);
      assert.equal(await fits(), true, `${lang} ${id}`);
      await page.click(button);
      assert.equal(await open(), true, id);
      assert.equal(await words(page, button), hide);
      assert.equal(await fits(), true, `${lang} ${id}`);
      await page.click(button);
      assert.equal(await open(), false, id);
    }
    await device.close();
  }
});

test('the converter converts once it is open', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  await page.click('#ov-converter-card > summary');
  await page.fill('#conv-amount', '2');
  await until(async () => /179,000/.test(await words(page, '#ov-converter-card')), 'the converted amount');
  await device.close();
});

test('with nothing saved, the cards say so and lead to where things are added', async () => {
  const { device, page } = await openSample({ viewport: PHONE, storage: EMPTY });
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.match(await words(page, '#ov-reminders-card'), /All clear/);
  assert.match(await words(page, '#ov-bills-card'), /No bills yet/);
  await page.click('#ov-budgets-card .ov-empty .btn');
  await until(() => page.evaluate(() => location.hash === '#budgets'), 'the Budgets page');
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  await page.click('#ov-bills-card .ov-empty .btn');
  await until(() => page.evaluate(() => location.hash === '#bills'), 'the Bills page');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the bills card counts what is paid, and a reminder can be put away', async () => {
  const { device, page } = await openSample({ large: true, viewport: PHONE });
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.equal(await words(page, '#ov-bills-sub'), '0 of 3 paid');
  const count = () => page.locator('#ov-reminders-card .reminder-item').count();
  const before = await count();
  await page.locator('#ov-reminders-card .reminder-item button').first().click();
  await until(async () => await count() === before - 1, 'the reminder to leave');
  await device.close();
});

test('a budget ring is filled as far as the money is spent, and turns red when it is over', async () => {
  const { device, page } = await openSample({ large: true, viewport: PHONE });
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  const rings = await page.evaluate(() => [...document.querySelectorAll('#ov-budgets .ring')].map((r) => ({
    percent: r.innerText, filled: parseFloat(r.style.getPropertyValue('--to')), over: r.classList.contains('ring--over'),
  })));
  assert.ok(rings.length > 3);
  for (const r of rings) {
    const percent = parseFloat(r.percent.replace('>', ''));
    assert.ok(Math.abs(r.filled - Math.min(percent, 100) * 3.6) < 0.01, JSON.stringify(r));
    if (r.over) assert.equal(r.filled, 360);
  }
  assert.ok(rings.some((r) => r.over) && rings.some((r) => !r.over));
  await device.close();
});
