'use strict';
// Settings: the exchange rate, the look, the language, the reminders, and what the backup holds.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf, submitForm } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const openSettings = async (options) => {
  const { device, page } = await openSample(options);
  await clickIn(page, '.tab-btn[data-tab="settings"]');
  return { device, page };
};
const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme);

test('the band shows the default rate and what it makes of common amounts', async () => {
  const { device, page } = await openSettings();
  const figures = () => Promise.all(['#default-rate-current', '#set-rate-10', '#set-rate-100', '#set-rate-million'].map((id) => textOf(page, id)));
  assert.deepEqual(await figures(), ['89,500 LBP', '895,000 LBP', '8,950,000 LBP', '$11.17']);
  await submitForm(page, { 'default-rate-input': '100000' }, 'default-rate-save');
  await until(async () => (await textOf(page, '#default-rate-current')) === '100,000 LBP', 'the new rate');
  assert.deepEqual(await figures(), ['100,000 LBP', '1,000,000 LBP', '10,000,000 LBP', '$10.00']);
  await submitForm(page, { 'default-rate-input': '0' }, 'default-rate-save');
  assert.equal(await textOf(page, '#default-rate-current'), '100,000 LBP');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('figures that count end at the exact rate', async () => {
  const { device, page } = await openSettings({ motion: true });
  await until(async () => (await textOf(page, '#default-rate-current')) === '89,500 LBP', 'the rate to be counted');
  await submitForm(page, { 'default-rate-input': '91250' }, 'default-rate-save');
  await until(async () => (await textOf(page, '#default-rate-current')) === '91,250 LBP', 'the new rate');
  await until(async () => (await textOf(page, '#set-rate-million')) === '$10.96', 'the example');
  await device.close();
});

test('the automatic look follows the device, now, later and after a reload', async () => {
  const { device, page } = await openSettings();
  await page.emulateMedia({ colorScheme: 'dark' });
  assert.equal(await theme(page), 'light', 'a device in dark mode changes nothing until it is asked for');
  await clickIn(page, '#setting-automode-toggle');
  assert.equal(await theme(page), 'dark');
  await page.reload();
  assert.equal(await theme(page), 'dark', 'before the app has started');
  await clickIn(page, '#auth-skip');
  await until(() => page.isChecked('#setting-automode-toggle'), 'the choice to be shown');
  await page.emulateMedia({ colorScheme: 'light' });
  await until(async () => (await theme(page)) === 'light', 'the light page');
  await clickIn(page, '#setting-darkmode-toggle');
  assert.equal(await theme(page), 'dark');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.emulateMedia({ colorScheme: 'light' });
  assert.equal(await theme(page), 'dark', 'a look that was chosen stays');
  await device.close();
});

test('the look by time is dark between the two chosen times, also past midnight', async () => {
  const { device, page } = await openSettings();
  const at = async (time, expected) => {
    await page.clock.setFixedTime(new Date(`2026-12-26T${time}:00`));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await theme(page), expected, time);
  };
  const setTime = async (id, value) => { await page.fill(id, value); await page.dispatchEvent(id, 'change'); };
  assert.equal(await page.isVisible('#dark-hours'), false);
  await at('23:00', 'light');
  await clickIn(page, '#setting-timemode-toggle');
  assert.equal(await theme(page), 'dark');
  assert.deepEqual([await page.inputValue('#dark-from'), await page.inputValue('#dark-to')], ['19:00', '07:00']);
  for (const [time, look] of [['06:59', 'dark'], ['07:00', 'light'], ['18:59', 'light'], ['19:00', 'dark'], ['00:00', 'dark']]) await at(time, look);

  // Changed by hand: the page follows, and still does after a reload.
  await at('20:00', 'dark');
  await setTime('#dark-from', '21:30');
  await until(async () => (await theme(page)) === 'light', 'the light page');
  await setTime('#dark-to', '21:30');
  assert.equal(await textOf(page, '#dark-hours-status'), 'Choose two different times.');
  await setTime('#dark-to', '');
  assert.equal(await textOf(page, '#dark-hours-status'), 'Choose both times.');
  await setTime('#dark-to', '05:15');
  assert.equal(await textOf(page, '#dark-hours-status'), '');
  await page.clock.setFixedTime(new Date('2026-12-27T05:14:00'));
  await page.reload();
  assert.equal(await theme(page), 'dark', 'before the app has started');
  await clickIn(page, '#auth-skip');
  await until(() => page.isChecked('#setting-timemode-toggle'), 'the choice to be shown');
  await at('05:15', 'light');
  assert.equal(await page.inputValue('#dark-from'), '21:30');

  // Hours within one day.
  await setTime('#dark-from', '01:00');
  for (const [time, look] of [['00:59', 'light'], ['01:00', 'dark'], ['05:15', 'light'], ['23:00', 'light']]) await at(time, look);
  await clickIn(page, '#setting-lightmode-toggle');
  await at('02:00', 'light');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the look by time changes while the page stays open', async () => {
  const { device, page } = await openSettings();
  await page.clock.setFixedTime(new Date('2026-12-26T18:59:00'));
  await clickIn(page, '#setting-timemode-toggle');
  assert.equal(await theme(page), 'light');
  await page.clock.setFixedTime(new Date('2026-12-26T19:00:00'));
  await until(async () => (await theme(page)) === 'dark', 'the evening', 25000);
  await device.close();
});

test('the look and the language are chosen from the keyboard', async () => {
  const { device, page } = await openSettings();
  await page.focus('#setting-lightmode-toggle');
  await page.keyboard.press('ArrowRight');
  assert.equal(await theme(page), 'dark');
  await page.focus('#setting-language [data-lang="fr"]');
  await page.keyboard.press('Enter');
  await until(() => page.evaluate(() => document.documentElement.lang === 'fr'), 'French');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#setting-language button')].map((b) => [b.className, b.getAttribute('aria-pressed')])),
    [['', 'false'], ['', 'false'], ['on', 'true']]);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the mark of the language stays inside its group while the page turns around', async () => {
  const { device, page } = await openSettings({ viewport: PHONE, motion: true });
  for (const lang of ['ar', 'en', 'ar', 'fr']) {
    const outside = await page.evaluate(async (l) => {
      const group = document.getElementById('setting-language');
      group.querySelector(`[data-lang="${l}"]`).click();
      const start = performance.now();
      let most = 0;
      while (performance.now() - start < 450) {
        const chosen = group.querySelector('.on'), [box, around] = [chosen, group].map((el) => el.getBoundingClientRect());
        const x = parseFloat(getComputedStyle(chosen, '::before').translate) || 0;
        most = Math.max(most, around.left - box.left - x, box.right + x - around.right);
        await new Promise(requestAnimationFrame);
      }
      return most;
    }, lang);
    assert.ok(outside < 1, `${lang}: ${outside}px outside`);
    await until(() => page.evaluate((l) => document.documentElement.lang === l, lang), lang);
  }
  await device.close();
});

test('reminders: the switch says what is on, and the three kinds wait while it is off', async () => {
  const { device, page } = await openSettings();
  assert.equal(await textOf(page, '#settings-reminders-sub'), await textOf(page, '#ov-reminders-sub'));
  await clickIn(page, '#rem-toggle-enabled');
  assert.equal(await textOf(page, '#settings-reminders-sub'), 'Reminders are turned off.');
  assert.equal(await page.locator('.set-kinds .switch:disabled').count(), 3);
  await clickIn(page, '#rem-toggle-enabled');
  assert.equal(await page.locator('.set-kinds .switch:disabled').count(), 0);
  for (const id of ['bills', 'budgets', 'birthdays']) await clickIn(page, '#rem-toggle-' + id);
  assert.equal(await textOf(page, '#settings-reminders-sub'), 'Nothing needs your attention right now.');
  await device.close();
});

test('the backup counts what it holds, and a dropped file is restored like a chosen one', async () => {
  const { device, page } = await openSettings();
  const [file] = await Promise.all([page.waitForEvent('download'), clickIn(page, '#btn-export-full-backup')]);
  const backup = JSON.parse(require('node:fs').readFileSync(await file.path(), 'utf8'));
  const count = async (name) => Number(await textOf(page, '#set-count-' + name));
  for (const name of ['entries', 'accounts', 'bills', 'recurring', 'birthdays']) assert.equal(await count(name), backup.data[name].length, name);

  backup.data.entries.push({ ...backup.data.entries[0], id: 'dropped-1' });
  const drop = (selector) => page.evaluate(([target, text]) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([text], 'backup.json', { type: 'application/json' }));
    const box = document.querySelector(target);
    const send = (type) => { const ev = new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }); box.dispatchEvent(ev); return ev.defaultPrevented; };
    send('dragover');
    const over = document.getElementById('restore-drop').classList.contains('is-over');
    return { over, kept: send('drop') };
  }, [selector, JSON.stringify(backup)]);

  assert.deepEqual(await drop('#settings-reminders'), { over: false, kept: true }, 'beside the box: the page stays and nothing is read');
  await page.waitForTimeout(150);
  assert.equal(await page.locator('#modal-import-preview.open').count(), 0);
  assert.deepEqual(await drop('#restore-drop h3'), { over: true, kept: true });
  await until(async () => (await page.locator('#modal-import-preview.open').count()) === 1, 'the preview');
  assert.equal(await textOf(page, '#import-preview-confirm'), 'Import 1 item');
  const before = await count('entries');
  await clickIn(page, '#import-preview-confirm');
  await until(async () => (await count('entries')) === before + 1, 'the new count');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('on a phone the bar jumps to each part and marks it', async () => {
  const { device, page } = await openSettings({ viewport: PHONE });
  for (const part of ['settings-reminders', 'set-part-data', 'set-part-display']) {
    await clickIn(page, `#set-jump [data-part="${part}"]`);
    await until(() => page.evaluate((id) => {
      const [bar, box] = [document.getElementById('set-jump').getBoundingClientRect(), document.getElementById(id).getBoundingClientRect()];
      return box.top >= bar.bottom && box.top < bar.bottom + 60;
    }, part), part + ' below the bar');
    assert.equal(await page.getAttribute('#set-jump .on', 'data-part'), part);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.equal(await page.isVisible('#set-jump'), false);
  await device.close();
});
