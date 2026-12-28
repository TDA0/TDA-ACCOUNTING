'use strict';
// The report page: its settings, the PDF preview, printing, and transfer fees on the report.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn } = require('./support/app');
const { sampleStorage } = require('./support/sample-data');

after(shutdown);
const PHONE = { width: 390, height: 844 };
const report = async (page, period = 'this-month') => {
  await clickIn(page, '.tab-btn[data-tab="report"]');
  await clickIn(page, `[data-quick="${period}"]`);
  await clickIn(page, '#btn-generate');
};
const pdfReady = (page) => until(() => page.evaluate(() => /^blob:/.test(document.getElementById('btn-download-pdf').getAttribute('href') || '')), 'the PDF', 60000);
const preview = async (page) => { await clickIn(page, '#btn-pdf'); await pdfReady(page); };

test('a month is picked by a press on it, by its box and by the keyboard', async () => {
  const { device, page } = await openSample({ viewport: PHONE, touch: true });
  await clickIn(page, '.tab-btn[data-tab="report"]');
  await page.click('[data-repscope="multi"]');
  const picked = () => page.locator('.month-chip input:checked').count();
  const before = await picked();
  await page.locator('.month-chip').nth(0).click();
  assert.equal(await picked(), before + 1);
  await clickIn(page, '.month-chip:nth-child(2) input');
  assert.equal(await picked(), before + 2);
  await page.locator('.month-chip input').nth(2).focus();
  await page.keyboard.press('Space');
  assert.equal(await picked(), before + 3);
  await device.close();
});

test('changed settings say that the report below is an older one', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  await report(page);
  assert.equal(await page.isVisible('#rep-stale'), false);
  await clickIn(page, '[data-quick="last-month"]');
  assert.equal(await page.isVisible('#rep-stale'), true);
  await clickIn(page, '[data-quick="this-month"]');
  assert.equal(await page.isVisible('#rep-stale'), false);
  await clickIn(page, '[data-quick="last-month"]');
  await clickIn(page, '#btn-generate');
  assert.equal(await page.isVisible('#rep-stale'), false);
  await device.close();
});

test('the arrow keys turn pages the way the page reads, and the page stays where it is', async () => {
  for (const [lang, forward] of [['en', 'ArrowRight'], ['ar', 'ArrowLeft']]) {
    const { device, page } = await openSample({ lang, large: true, viewport: PHONE });
    await report(page);
    await preview(page);
    const top = await page.evaluate(() => scrollY);
    const current = () => page.evaluate(() => [...document.querySelectorAll('.pdf-thumb')].findIndex((t) => t.matches('.active, [aria-current="true"], [aria-current="page"]')));
    assert.equal(await current(), 0, lang);
    await page.keyboard.press(forward);
    assert.equal(await current(), 1, lang);
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - top) < 2, 'the page did not jump');
    await device.close();
  }
});

test('"Print this PDF" prints exactly the pages of the preview, on the same paper', async () => {
  for (const [lang, orientation] of [['en', 'portrait'], ['ar', 'landscape']]) {
    const { device, page } = await openSample({ lang, large: true });
    await page.evaluate(() => { window.print = () => { window.printed = true; }; });
    await clickIn(page, '.tab-btn[data-tab="report"]');
    await clickIn(page, `[data-paper="${orientation}"]`);
    await report(page);
    await preview(page);
    const pages = await page.locator('.pdf-thumb').count();
    await clickIn(page, '#btn-print-from-preview');
    await until(() => page.evaluate(() => window.printed), 'the print window');
    const paper = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
    assert.equal(paper.match(/\/Type\s*\/Page\b(?!s)/g).length, pages, lang);
    const [, w, h] = paper.match(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/);
    assert.equal(Number(w) > Number(h), orientation === 'landscape', `${w} x ${h}`);
    await device.close();
  }
});

test('a transfer fee stands under its transfer, and the transfers say what was paid in fees', async () => {
  const entries = [
    { id: 'pay', type: 'salary', date: '2026-12-01', accountId: 'a2', currency: 'USD', amount: 900, category: 'Salary', note: '', rate: 89500 },
    { id: 'move', type: 'transfer', date: '2026-12-05', accountId: 'a2', toAccountId: 'a1', currency: 'USD', amount: 100, toCurrency: 'USD', toAmount: 100, category: 'Transfer', note: '', rate: 89500 },
    { id: 'food', type: 'expense', date: '2026-12-05', accountId: 'a1', currency: 'USD', amount: 7, category: 'Food', note: '', rate: 89500 },
    { id: 'move-fee', type: 'expense', date: '2026-12-05', accountId: 'a2', currency: 'USD', amount: 2.5, category: 'Fees', note: '', rate: 89500 },
  ];
  const { device, page } = await openSample({ storage: { ...sampleStorage, 'accounting:entries': JSON.stringify(entries) } });
  await report(page);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#reportOutput tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  const fees = rows.find((r) => r.startsWith('Fees paid'));
  assert.match(fees, /2\.50/);
  const move = rows.findIndex((r) => /Dec 5 ?Transfer/.test(r));
  assert.match(rows[move + 1], /Fee/, rows.join('\n'));
  assert.match(rows[move + 1], /2\.50/);
  await device.close();
});

test('the closing line of the report is never alone on a page', async () => {
  const { device, page } = await openSample({ lang: 'ar', large: true });
  // The report is cut into pages inside a hidden frame. This notes what follows each page break.
  await page.evaluate(() => {
    window.afterBreaks = [];
    const note = (records) => {
      for (const { addedNodes, nextSibling } of records) {
        if ([...addedNodes].some((n) => n.className === 'pdf-pgbreak')) window.afterBreaks.push(nextSibling.className || nextSibling.tagName);
      }
    };
    new MutationObserver((records) => {
      for (const frame of records.flatMap((r) => [...r.addedNodes]).filter((n) => n.tagName === 'IFRAME')) {
        frame.addEventListener('load', () => new MutationObserver(note).observe(frame.contentDocument, { childList: true, subtree: true }));
      }
    }).observe(document.body, { childList: true });
  });
  await clickIn(page, '.tab-btn[data-tab="report"]');
  await clickIn(page, '[data-paper="landscape"]');
  await report(page);
  await preview(page);
  const breaks = await page.evaluate(() => window.afterBreaks);
  assert.ok(breaks.length > 2, 'page breaks were seen');
  assert.ok(!breaks.includes('report-footer'), breaks.join(', '));
  await device.close();
});

test('the green card names exactly the parts the report then has, for every type and period', async () => {
  const { device, page } = await openSample({ large: true });
  await clickIn(page, '.tab-btn[data-tab="report"]');
  for (const type of ['financial', 'activity', 'combined']) {
    for (const scope of ['month', 'multi', 'year', 'all']) {
      if (type !== 'financial' && ['multi', 'all'].includes(scope)) {
        assert.equal(await page.locator(`[data-repscope="${scope}"]`).isDisabled(), true, `${type}: ${scope}`);
        continue;
      }
      await clickIn(page, `[data-reptype="${type}"]`);
      await clickIn(page, `[data-repscope="${scope}"]`);
      if (scope === 'multi') await clickIn(page, '#btn-rep-months-all');
      await clickIn(page, '#btn-generate');
      const { promised, made } = await page.evaluate(() => {
        // "Monthly Calendar — December 2026" is promised as "Monthly calendar".
        const plain = (el) => el.textContent.split(/ — | \(/)[0].toLowerCase();
        return {
          promised: [...document.querySelectorAll('#rep-contents li')].map(plain),
          made: [...document.querySelectorAll('#reportOutput .report-section h3')].map(plain),
        };
      });
      const same = { 'combined summary': 'financial summary', 'year summary': 'financial summary', 'overall summary': 'financial summary' };
      assert.deepEqual(promised, made.map((title) => same[title] ?? title), `${type}, ${scope}`);
      if (type !== 'activity') {
        const count = await page.evaluate(() => document.querySelector('#reportOutput .report-doc').textContent.match(/Entries\s*([\d,]+)/)[1]);
        assert.equal((await page.locator('#rep-count').textContent()).split(' ')[0], count, `${type}, ${scope}`);
      }
    }
  }
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the arrows step through months and years, and the quick buttons show when they fit', async () => {
  const { device, page } = await openSample({ viewport: PHONE });
  await clickIn(page, '.tab-btn[data-tab="report"]');
  const pressed = () => page.evaluate(() => document.querySelector('#rep-quick [aria-pressed="true"]')?.dataset.quick ?? null);
  const step = (box, by) => clickIn(page, `#${box} [data-step="${by}"]`);
  assert.equal(await pressed(), 'this-month');
  await step('rep-month-wrap', -1);
  assert.equal(await page.inputValue('#rep-month'), '2026-11');
  assert.equal(await pressed(), 'last-month');
  assert.equal(await page.textContent('#rep-period'), 'November 2026');
  await step('rep-month-wrap', 1);
  await step('rep-month-wrap', 1);
  assert.equal(await page.inputValue('#rep-month'), '2027-01', 'into the next year');
  assert.equal(await pressed(), null);
  await page.fill('#rep-month', '');
  assert.equal(await page.isVisible('#rep-inside'), false, 'nothing is promised without a month');
  await clickIn(page, '[data-quick="this-year"]');
  assert.equal(await page.isVisible('#rep-year'), true);
  await step('rep-year-wrap', -1);
  assert.equal(await page.textContent('#rep-period'), 'Full year 2025');
  await clickIn(page, '[data-repscope="multi"]');
  await clickIn(page, '#btn-rep-months-all');
  assert.equal(await page.locator('.month-chip input:checked').count(), 12);
  assert.equal(await page.textContent('#btn-rep-months-all'), 'Select none');
  await device.close();
});

test('no width or language makes the report page wider than the screen', async () => {
  for (const [lang, width] of [['fr', 320], ['ar', 360], ['fr', 820], ['fr', 1000], ['ar', 1200]]) {
    const { device, page } = await openSample({ lang, viewport: { width, height: 900 } });
    await clickIn(page, '.tab-btn[data-tab="report"]');
    for (const press of ['[data-reptype="combined"]', '[data-paper="landscape"]', '[data-repscope="year"]', '#btn-generate']) {
      await clickIn(page, press);
      const cut = await page.evaluate(() => [
        document.documentElement.scrollWidth > innerWidth ? 'page' : '',
        ...[...document.querySelectorAll('.rep-top :is(button, h2, p, li, b, small)')]
          .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim()),
      ].filter(Boolean));
      assert.deepEqual(cut, [], `${lang} ${width}, after ${press}`);
    }
    await device.close();
  }
});
