'use strict';
// The files a person takes away: PDF report, Excel, CSV and the full backup.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { openSample, shutdown, until, clickIn } = require('./support/app');
const { sampleStorage } = require('./support/sample-data');

after(shutdown);
const entries = JSON.parse(sampleStorage['accounting:entries']);

async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), clickIn(page, selector)]);
  if (process.env.KEEP_FILES) await file.saveAs(`${process.env.KEEP_FILES}/${file.suggestedFilename()}`);
  return { name: file.suggestedFilename(), data: fs.readFileSync(await file.path()) };
}

for (const lang of ['en', 'ar']) {
  test(`the year report downloads as a PDF with every page (${lang})`, async () => {
    const { device, page } = await openSample({ lang });
    await clickIn(page, '.tab-btn[data-tab="report"]');
    await clickIn(page, '[data-quick="this-year"]');
    await clickIn(page, '#btn-generate');
    await clickIn(page, '#btn-pdf');
    await until(() => page.evaluate(() => /^blob:/.test(document.getElementById('btn-download-pdf').getAttribute('href') || '')), 'the PDF', 60000);
    const pages = await page.locator('#pdf-thumbs .pdf-thumb').count();
    const { name, data } = await download(page, '#btn-download-pdf');
    assert.match(name, /2026.*\.pdf$/);
    assert.equal(data.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pages > 1);
    assert.equal(data.toString('latin1').match(/\/Type \/Page\b(?!s)/g).length, pages);
    assert.deepEqual(page.problems, []);
    await device.close();
  });
}

test('Excel, CSV and full backup hold every entry', async () => {
  const { device, page } = await openSample();
  const excel = await download(page, '#btn-export-excel');
  assert.match(excel.name, /\.xlsx$/);
  assert.equal(excel.data.subarray(0, 2).toString(), 'PK');
  const csv = await download(page, '#btn-export-my-csv');
  assert.equal(csv.data.toString().trim().split('\n').length, entries.length + 1);
  const backup = JSON.parse((await download(page, '#btn-export-full-backup')).data.toString());
  assert.deepEqual(backup.data.entries, entries);
  assert.deepEqual(page.problems, []);
  await device.close();
});
