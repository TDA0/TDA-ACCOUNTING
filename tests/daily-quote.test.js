'use strict';
// The quote of the day on Overview: one for each date, in every language.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');

let QUOTES, quoteOn, wording;
before(async () => {
  ({ QUOTES } = await import('../src/pages/overview/quotes.js'));
  ({ quoteOn } = await import('../src/pages/overview/daily-quote.js'));
  wording = { ar: (await import('../src/i18n/ar.js')).phrases, fr: (await import('../src/i18n/fr.js')).phrases };
});
after(shutdown);

const shown = (page) => page.evaluate(() => ['ov-quote', 'ov-quote-source'].map((id) => document.getElementById(id).textContent));

test('every date has a quote, and none comes back until all have been shown', () => {
  const days = Array.from({ length: QUOTES.length }, (_, i) => new Date(2026, 11, 27 + i, 9));
  assert.equal(new Set(days.map((d) => quoteOn(d)[0])).size, QUOTES.length);
  assert.equal(quoteOn(new Date(2026, 11, 27, 0, 0)), quoteOn(new Date(2026, 11, 27, 23, 59)));
});

test('every quote and its source has Arabic and French wording', () => {
  for (const [lang, phrases] of Object.entries(wording)) {
    assert.deepEqual(QUOTES.flat().filter((text) => !phrases[text]), [], lang);
  }
});

test('Overview shows the quote of the day, and a new one after midnight', async () => {
  const { device, page } = await openSample();
  const now = await page.evaluate(() => Date.now());
  const today = await shown(page);
  assert.deepEqual(today, quoteOn(new Date(now)));
  await clickIn(page, '.tab-btn[data-tab="list"]');
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.deepEqual(await shown(page), today, 'the same all day');
  const tomorrow = new Date(now + 86400000);
  await page.clock.setFixedTime(tomorrow);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await until(async () => (await shown(page))[0] === quoteOn(tomorrow)[0], 'the next quote');
  assert.deepEqual(page.problems, []);
  await device.close();
});

for (const lang of ['ar', 'fr']) {
  test(`the quote follows the language: ${lang}`, async () => {
    const { device, page } = await openSample({ lang });
    const expected = quoteOn(new Date(await page.evaluate(() => Date.now()))).map((text) => wording[lang][text]);
    assert.deepEqual(await shown(page), expected);
    await clickIn(page, '#ov-curr-toggle [data-c="LBP"]');
    assert.deepEqual(await shown(page), expected, 'after Overview is drawn again');
    await device.close();
  });
}
