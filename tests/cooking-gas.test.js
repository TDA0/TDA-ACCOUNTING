'use strict';
// Cooking gas: the price per 10 kg bottle, and per kg for bottles of another size.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, submitForm } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const prices = (more) => ({ 'accounting:fuelPricesSetting': JSON.stringify({
  octane95: 106700, octane98: 110000, diesel: 97800, gas: 1664000, asOf: '2026-12-24', source: 'manual', lastAutoFetchAttempt: '2099-01-01', ...more,
}) });
const words = (page, selector) => page.evaluate((s) => document.querySelector(s).innerText.replace(/[\u2066\u2069]/g, '').replace(/\s+/g, ' ').trim(), selector);
const savedPrices = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:fuelPricesSetting')));
const openOverview = async (options) => {
  const opened = await openSample({ viewport: PHONE, ...options });
  await clickIn(opened.page, '.tab-btn[data-tab="overview"]');
  return opened;
};

test('Overview shows the price per bottle and per kg, in every language', async () => {
  for (const [lang, perBottle, perKg] of [
    ['en', '1,664,000 LBP/bottle', /^166,400 LBP\/kg · \$\d\.\d\d\/kg$/],
    ['ar', '1,664,000 LBP/قارورة', /^166,400 LBP\/كلغ · \$\d\.\d\d\/كلغ$/],
    ['fr', '1,664,000 LBP/bouteille', /^166,400 LBP\/kg · \$\d\.\d\d\/kg$/],
  ]) {
    const { device, page } = await openOverview({ lang, storage: prices() });
    await until(async () => perKg.test(await words(page, '#ov-kpi-gas-kg')), `${lang}: the price per kg`);
    assert.equal(await words(page, '#ov-kpi-gas'), perBottle);
    assert.ok(await page.evaluate(() => { const el = document.getElementById('ov-kpi-gas-box'); return el.scrollWidth <= el.clientWidth; }), lang);
    assert.deepEqual(page.problems, []);
    await device.close();
  }
});

test('without a gas price there is no line per kg', async () => {
  const { device, page } = await openOverview({ storage: prices({ gas: null }) });
  assert.equal(await words(page, '#ov-kpi-gas'), '—');
  assert.equal(await page.isVisible('#ov-kpi-gas-kg'), false);
  await device.close();
});

test('the price can be typed per kg or per bottle, and is saved per bottle', async () => {
  const { device, page } = await openOverview({ storage: prices() });
  await page.click('#ov-fuel-card > summary');
  assert.equal(await page.inputValue('#fuel-gas-kg-lbp'), '166,400');
  await page.fill('#fuel-gas-kg-lbp', '170000.5');
  assert.equal(await page.inputValue('#fuel-gas-lbp'), '1,700,005');
  await page.fill('#fuel-gas-lbp', '');
  assert.equal(await page.inputValue('#fuel-gas-kg-lbp'), '');
  await page.fill('#fuel-gas-lbp', '1800000');
  assert.equal(await page.inputValue('#fuel-gas-kg-lbp'), '180,000');
  await submitForm(page, { 'fuel-gas-kg-lbp': '175,000' }, 'fuel-save-btn');
  await until(async () => (await savedPrices(page)).gas === 1750000, 'the saved price');
  assert.match(await words(page, '#ov-kpi-gas-kg'), /^175,000 LBP\/kg/);
  await device.close();
});

test('the calculator prices a 12 kg bottle, and still counts 10 kg bottles', async () => {
  const { device, page } = await openOverview({ storage: prices() });
  await page.click('#ov-goldfuel-calc-card > summary');
  await page.click('#calc-type-toggle [data-type="fuel"]');
  await page.selectOption('#calc-fuel-type', 'gasKg');
  assert.equal(await words(page, 'label[for="calc-fuel-qty"]'), 'Kilograms');
  assert.equal(await words(page, '#calc-status'), 'Enter a weight in kilograms');
  await page.fill('#calc-fuel-qty', '12');
  assert.match(await words(page, '#calc-result'), /1,996,800 LBP$/);
  assert.equal(await words(page, '#calc-status'), '12 kg at 166,400 LBP/kg');
  await page.selectOption('#calc-fuel-type', 'gas');
  assert.equal(await words(page, 'label[for="calc-fuel-qty"]'), 'Bottles (10kg)');
  await page.fill('#calc-fuel-qty', '2');
  assert.match(await words(page, '#calc-result'), /3,328,000 LBP$/);
  await device.close();
});

test('what the calculator says about a price is translated for every fuel', async () => {
  const { device, page } = await openOverview({ lang: 'ar', storage: prices({ diesel: null }) });
  await page.click('#ov-goldfuel-calc-card > summary');
  await page.click('#calc-type-toggle [data-type="fuel"]');
  await page.fill('#calc-fuel-qty', '12');
  for (const [type, said] of [
    ['octane95', '12 لتر بسعر 106,700 LBP/لتر'], ['gas', '12 قارورة بسعر 1,664,000 LBP/قارورة'],
    ['gasKg', '12 كلغ بسعر 166,400 LBP/كلغ'], ['diesel', 'حدّد هذا السعر في البطاقة أعلاه'],
  ]) {
    await page.selectOption('#calc-fuel-type', type);
    await until(async () => await words(page, '#calc-status') === said, said);
  }
  await device.close();
});
