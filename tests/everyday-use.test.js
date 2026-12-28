'use strict';
// Things that go wrong over days of use: recurring rules that were paused or
// moved, a page left open overnight, damaged files, and counts of bills.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, submitForm, clickIn, textOf, until } = require('./support/app');
const layoutProblems = require('./support/layout-check');
const { sampleStorage } = require('./support/sample-data');

after(shutdown);
const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('accounting:' + k)), key);
const seeded = JSON.parse(sampleStorage['accounting:accounts']);
const funded = JSON.stringify({ ...seeded, list: seeded.list.map((a) => ({ ...a, startingBalance: 5000 })) });
const rule = (over) => ({ 'accounting:accounts': funded, 'accounting:recurring': JSON.stringify([{ ...JSON.parse(sampleStorage['accounting:recurring'])[0], ...over }]) });
const inRule = (page, button) => page.evaluate((b) => {
  document.querySelector('.rec-item .rec-open')?.click();
  document.querySelector('.rec-item ' + b).click();
}, button);
const fromRule = (list) => list.filter((e) => e.category === 'Rent' && e.amount === 500);

test('resuming a paused rule goes on from today and adds nothing for the pause', async () => {
  const { device, page } = await openSample({ storage: rule({ active: false, startDate: '2026-08-10', nextDate: '2026-09-10' }) });
  await inRule(page, '.rec-toggle-active');
  await until(async () => (await stored(page, 'recurring'))[0].active, 'the rule to resume');
  assert.equal((await stored(page, 'recurring'))[0].nextDate, '2027-01-10');
  assert.equal(fromRule(await stored(page, 'entries')).length, 0);
  await device.close();
});

test('a new start date moves the next occurrence, and what is due is added at once', async () => {
  const { device, page } = await openSample({ storage: rule({}) });
  await inRule(page, '.rec-edit');
  await submitForm(page, { 'rec-start': '2026-12-15' }, 'btn-rec-add');
  await until(async () => (await stored(page, 'recurring'))[0].startDate === '2026-12-15', 'the rule');
  assert.equal((await stored(page, 'recurring'))[0].nextDate, '2027-01-15');
  await inRule(page, '.rec-edit');
  await submitForm(page, { 'rec-frequency': 'daily' }, 'btn-rec-add');
  await until(async () => fromRule(await stored(page, 'entries')).length === 1, "today's entry");
  assert.equal(fromRule(await stored(page, 'entries'))[0].date, '2026-12-26');
  assert.equal((await stored(page, 'recurring'))[0].nextDate, '2026-12-27');
  await device.close();
});

test('a page left open overnight moves to the new day', async () => {
  const { device, page } = await openSample({ storage: rule({ nextDate: '2026-12-27', startDate: '2026-11-27' }) });
  assert.equal(await page.inputValue('#f-date'), '2026-12-26');
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00Z'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await until(async () => fromRule(await stored(page, 'entries')).length === 1, 'the entry due that day');
  assert.equal(await page.inputValue('#f-date'), '2026-12-27');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a damaged backup restores what is whole and says what is not', async () => {
  const { device, page } = await openSample();
  const good = { id: 'n1', date: '2026-05-01', type: 'expense', amount: 3, currency: 'USD', category: 'Food', note: '', accountId: null, rate: 89500 };
  const backup = await page.evaluate(async () => {
    const create = URL.createObjectURL;
    let made;
    URL.createObjectURL = (blob) => { made = blob; return create(blob); };
    document.getElementById('btn-export-full-backup').click();
    URL.createObjectURL = create;
    return JSON.parse(await made.text());
  });
  backup.data.entries.push(good, { ...good, id: 'n2', date: null }, { ...good, id: 'n3', amount: 'x' }, null);
  await page.setInputFiles('#backup-import-input', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.waitForSelector('#modal-import-preview', { state: 'visible' });
  assert.match(await textOf(page, '#import-preview-body'), /3 damaged items in this file can't be restored/);
  await clickIn(page, '#import-preview-confirm');
  await until(async () => (await stored(page, 'entries')).some((e) => e.id === 'n1'), 'the restored entry');
  assert.equal((await stored(page, 'entries')).filter((e) => !e || /^n[23]$/.test(e.id)).length, 0);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a PDF receipt opens as a PDF, whatever the saved file calls itself', async () => {
  const entries = JSON.parse(sampleStorage['accounting:entries']);
  entries[0].receipt = { type: 'application/pdf', name: 'r.pdf', dataUrl: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%%EOF').toString('base64') };
  const { device, page } = await openSample({ storage: { 'accounting:entries': JSON.stringify(entries) } });
  await clickIn(page, '.view-receipt-btn[data-id="e0"]');
  const frame = await page.evaluate(async () => {
    const f = document.querySelector('iframe[title="Receipt PDF"]');
    const blob = await (await fetch(f.src)).blob();
    return { type: blob.type, sandbox: f.hasAttribute('sandbox'), start: (await blob.text()).slice(0, 5) };
  });
  assert.deepEqual(frame, { type: 'application/pdf', sandbox: false, start: '%PDF-' });
  await device.close();
});

test('on a small phone a failed save fits the header, and chosen days stay readable', async () => {
  const { device, page } = await openSample({ lang: 'fr', viewport: { width: 320, height: 700 } });
  await page.evaluate(() => {
    document.getElementById('save-dot').className = 'dot failed';
    document.getElementById('save-indicator').textContent = 'Save failed — check connection';
  });
  await until(async () => /Échec|échou/i.test(await textOf(page, '#save-indicator')), 'the French words');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 320));
  assert.deepEqual(await page.evaluate(layoutProblems), []);
  await device.close();
});

test('fuel prices are read from each of the three price pages', async () => {
  const { device, page } = await openSample();
  const row = (...cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  const pages = {
    'www.thefuelprice.com': `<p>Updated Thursday, December 24, 2026</p><table>${row('Gasoline 95', '2,134,000', 'Gallon')}${row('Diesel', '1,956,000', 'Gallon')}${row('L.P.G (10 kg)', '1,664,000', 'Cylinder')}</table>`,
    'www.iptgroup.com.lb': '<p>Weekly Fuel Prices 24 / 12 / 2026</p><p>UNL 95 2,134,000 L.L.</p><p>Diesel 1,956,000 L.L.</p>',
    'www.globalpetrolprices.com': `<table>${row('Gasoline prices', '21.12.2026', '106450', '1.081')}${row('Diesel prices', '21.12.2026', '99250', '1.008')}</table>`,
  };
  await page.route('https://r.jina.ai/**', (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    body: pages[new URL(route.request().url().replace('https://r.jina.ai/', '')).host],
  }));
  for (const [source, octane95, asOf] of [['tfp', 106700, '2026-12-24'], ['ipt', 106700, '2026-12-24'], ['gpp', 106450, '2026-12-21']]) {
    await page.evaluate((s) => { const el = document.getElementById('fuel-source-pref'); el.value = s; el.dispatchEvent(new Event('change')); }, source);
    await until(async () => { const saved = await stored(page, 'fuelPricesSetting'); return saved?.octane95 === octane95 && saved.asOf === asOf; }, source);
  }
  await device.close();
});
