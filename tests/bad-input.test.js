'use strict';
// What no form may save: amounts nobody can count, dates from a mistyped year, half-typed dates.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, submitForm, clickIn, textOf, until, visible } = require('./support/app');

after(shutdown);
const saved = (page, key) => page.evaluate((k) => localStorage.getItem('accounting:' + k), key);
const HUGE = '9'.repeat(400);

// Presses a button with these values and expects the same words, and nothing saved.
async function refused(page, key, values, button, words) {
  const before = await saved(page, key);
  await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
  await submitForm(page, values, button);
  await until(async () => words.test(await textOf(page, '#toast')), `${button} to refuse ${JSON.stringify(values).slice(0, 80)}`);
  assert.equal(await saved(page, key), before, button);
}

test('an amount too large to count is refused in every form', async () => {
  const { device, page } = await openSample();
  const asks = /too large|greater than 0|Enter a budget amount|valid rate|at least one price/;
  await refused(page, 'entries', { 'f-amount': HUGE }, 'btn-add', asks);
  await refused(page, 'entries', { 'f-amount': '9'.repeat(22) }, 'btn-add', asks);
  await refused(page, 'bills', { 'bill-name': 'Rent', 'bill-amount': HUGE }, 'btn-bill-add', asks);
  await refused(page, 'recurring', { 'rec-name': 'Rent', 'rec-amount': HUGE }, 'btn-rec-add', asks);
  await refused(page, 'budgets', { 'budget-new-usd': HUGE }, 'budget-cat-add', asks);
  await refused(page, 'exchangeRate', { 'default-rate-input': HUGE }, 'default-rate-save', asks);
  await refused(page, 'fuelPrices', { 'fuel-95-lbp': '9'.repeat(12) }, 'fuel-save-btn', asks);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('typing past the limit, or a third decimal, leaves the amount as it was', async () => {
  const { device, page } = await openSample();
  await clickIn(page, '.tab-btn[data-tab="add"]');
  const typed = async (text) => { await page.fill('#f-amount', ''); await page.locator('#f-amount').pressSequentially(text); return page.inputValue('#f-amount'); };
  assert.equal(await typed('12345678901234567'), '1,234,567,890,123');
  assert.match(await textOf(page, '#toast'), /too large/);
  assert.equal(await typed('0.0012'), '0.00');
  assert.equal(await typed('12.50'), '12.50');
  // A rate may be finer than money.
  await page.fill('#f-rate', '');
  await page.locator('#f-rate').pressSequentially('1507.525');
  assert.equal(await page.inputValue('#f-rate'), '1,507.525');
  await device.close();
});

test('a mistyped year, a half-typed date and a senseless rate are refused', async () => {
  const { device, page } = await openSample();
  const year = /Enter a year from 1900 to 2100/;
  await refused(page, 'entries', { 'f-amount': '5', 'f-date': '0026-12-01' }, 'btn-add', year);
  await refused(page, 'entries', { 'f-date': '2026-12-01', 'f-amount': '5', 'f-rate': '0.0001' }, 'btn-add', /valid rate/);
  await refused(page, 'bills', { 'bill-name': 'Rent', 'bill-amount': '5', 'bill-start': '0026-01-01' }, 'btn-bill-add', year);
  await refused(page, 'recurring', { 'rec-name': 'Rent', 'rec-amount': '5', 'rec-start': '0026-01-01' }, 'btn-rec-add', year);

  await clickIn(page, '.tab-btn[data-tab="add"]');
  await page.fill('#f-rate', '89500');
  await page.fill('#f-date', '');
  await page.locator('#f-date').pressSequentially('12'); // only the month
  await refused(page, 'entries', { 'f-amount': '5' }, 'btn-add', /Enter a full date/);
  await device.close();
});

test('a recurring transaction that starts long ago asks before it fills the ledger', async () => {
  const { device, page } = await openSample();
  const count = async () => JSON.parse(await saved(page, 'entries')).length;
  const before = await count(), rules = await saved(page, 'recurring');
  await clickIn(page, '#rec-type-toggle [data-rtype="income"]');
  const values = { 'rec-name': 'Tips', 'rec-amount': '5', 'rec-frequency': 'daily', 'rec-start': '2026-01-01' };
  await submitForm(page, values, 'btn-rec-add');
  await until(() => visible(page, 'modal-confirm'), 'the question');
  assert.match(await textOf(page, '#modal-confirm'), /Add up to 360 past entries\?/);
  await clickIn(page, '#confirm-cancel');
  await until(async () => !(await visible(page, 'modal-confirm')), 'the question to close');
  assert.equal(await count(), before);
  assert.equal(await saved(page, 'recurring'), rules);
  await device.close();
});

test('names and notes have a length limit', async () => {
  const { device, page } = await openSample();
  const free = await page.evaluate(() => ['f-note', 'qa-note', 'rec-name', 'bill-name', 'acct-new-name', 'cat-new-expense', 'cat-new-income', 'acttype-name', 'day-note', 'bulk-note', 'admin-e-category', 'admin-e-note', 'job-title', 'profile-username']
    .filter((id) => !(document.getElementById(id).maxLength > 0)));
  assert.deepEqual(free, []);
  await device.close();
});
