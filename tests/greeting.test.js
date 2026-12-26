'use strict';
// The greeting on Overview: it suits the time, in every language, and treats
// the username as plain text.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');

let greetingsAt, ar, fr;
before(async () => {
  ({ greetingsAt } = await import('../src/layout/greeting-messages.js'));
  ar = await import('../src/i18n/ar.js');
  fr = await import('../src/i18n/fr.js');
});
after(shutdown);

const at = (hour, day = 22) => greetingsAt(new Date(2026, 11, day, hour)); // 22 December 2026 is a Tuesday
const profile = (username) => ({ 'accounting:profile': JSON.stringify({ username, avatar: '', jobTitle: '', jobTitleHistory: [] }) });
const shown = (page) => page.evaluate(() => ({
  greeting: document.getElementById('ov-greeting').textContent,
  message: document.getElementById('ov-greeting-message').textContent,
}));

test('greetings suit the hour', () => {
  const says = (hour, text) => at(hour).greetings.includes(text);
  for (let hour = 0; hour < 24; hour++) {
    assert.equal(says(hour, 'Good morning'), hour >= 5 && hour < 12, `morning at ${hour}`);
    assert.equal(says(hour, 'Good afternoon'), hour >= 12 && hour < 17, `afternoon at ${hour}`);
    assert.equal(says(hour, 'Good evening'), hour >= 17, `evening at ${hour}`);
    assert.equal(says(hour, 'Wishing you a calm night'), hour >= 22 || hour < 5, `night at ${hour}`);
    assert.ok(at(hour).greetings.length >= 3 && at(hour).messages.length >= 7, `enough to choose from at ${hour}`);
  }
});

test('some messages belong to one day only', () => {
  assert.ok(at(10, 25).greetings.includes('Happy Friday'));
  assert.ok(!at(10).greetings.includes('Happy Friday'));
  assert.ok(at(10, 31).messages.some((m) => m.startsWith('Last day of the month')));
  assert.ok(!at(10, 30).messages.some((m) => m.startsWith('Last day of the month')));
  assert.ok(greetingsAt(new Date(2027, 0, 1, 10)).greetings.includes('Happy New Year'));
});

test('every greeting and message has Arabic and French wording', () => {
  const all = new Set();
  // Two weeks around New Year reach every group.
  for (let h = 0; h < 14 * 24; h++) {
    const { greetings, messages } = greetingsAt(new Date(2026, 11, 22, h));
    for (const text of [...greetings, ...messages]) all.add(text);
  }
  assert.ok(all.size >= 55, `${all.size} texts`);
  assert.deepEqual([...all].filter((t) => !Object.hasOwn(ar.phrases, t) || !Object.hasOwn(fr.phrases, t)), []);
});

test('Overview greets by name, changes on the next visit and follows the clock', async () => {
  const { device, page } = await openSample();
  const now = await page.evaluate(() => new Date().getTime());
  const pool = greetingsAt(new Date(now));
  const first = await shown(page);
  assert.ok(pool.greetings.some((g) => first.greeting === `${g}, Test user!`), first.greeting);
  assert.ok(pool.messages.includes(first.message), first.message);
  await clickIn(page, '#ov-curr-toggle [data-c="LBP"]');
  assert.deepEqual(await shown(page), first, 'stays while using the page');
  await clickIn(page, '.tab-btn[data-tab="list"]');
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  const second = await shown(page);
  assert.notEqual(second.greeting, first.greeting);
  assert.notEqual(second.message, first.message);
  const night = new Date(now);
  night.setHours(23, 0, 0, 0);
  await page.clock.setFixedTime(night);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.ok(greetingsAt(night).messages.includes((await shown(page)).message));
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a phone shows the greeting on the page the site opens on', async () => {
  const { device, page } = await openSample({ viewport: { width: 360, height: 740 } });
  assert.equal(await page.locator('#panel-add [data-greeting]').isVisible(), true);
  assert.match(await page.locator('#panel-add [data-greeting]').textContent(), /, Test user!$/);
  await device.close();
});

test('without a username the greeting stands on its own', async () => {
  const { device, page } = await openSample({ storage: profile('') });
  assert.match((await shown(page)).greeting, /^[A-Z][A-Za-z ]+!$/);
  await device.close();
});

test('the username is shown as typed, never run or translated', async () => {
  const name = '<img src=x onerror="window.ran=1">Food';
  const { device, page } = await openSample({ lang: 'ar', storage: profile(name) });
  await until(async () => (await shown(page)).greeting.includes(name), 'the name');
  assert.match((await shown(page)).greeting, /^[^A-Za-z]+، </);
  assert.equal(await page.evaluate(() => window.ran || document.querySelectorAll('[data-greeting] img').length), 0);
  await device.close();
});
