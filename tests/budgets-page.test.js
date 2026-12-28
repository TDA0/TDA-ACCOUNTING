'use strict';
// The Budgets page, and the forms that Budgets, Accounts, Bills and Recurring hide.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf, submitForm } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const go = (page, tab) => clickIn(page, `.tab-btn[data-tab="${tab}"]`);
const shown = (page, id) => page.locator('#' + id).isVisible();
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:budgets')));
const open = async (options = {}) => {
  const sample = await openSample({ viewport: PHONE, ...options });
  await go(sample.page, 'budgets');
  return sample;
};
const PARTS = [
  ['budgets', 'budget-add-toggle', 'budget-add-form', 'Add a category budget', 'Hide the form'],
  ['budgets', 'budget-overall-toggle', 'budget-overall-body', 'Show', 'Hide'],
  ['accounts', 'acct-add-toggle', 'acct-add-form', 'Show', 'Hide'],
  ['bills', 'bill-form-toggle', 'bill-form', 'Show', 'Hide'],
  ['recurring', 'rec-form-toggle', 'rec-form', 'Show', 'Hide'],
];

test('the forms and the whole month show and hide with their buttons, and start hidden on each visit', async () => {
  const { device, page } = await open();
  for (const [tab, button, part, closed, opened] of PARTS) {
    await go(page, tab);
    const looks = async (isOpen) => {
      assert.equal(await shown(page, part), isOpen, part);
      assert.equal((await textOf(page, '#' + button)).trim(), isOpen ? opened : closed);
      assert.equal(await page.getAttribute('#' + button, 'aria-expanded'), String(isOpen));
    };
    await looks(false);
    await page.click('#' + button);
    await looks(true);
    await page.click('#' + button);
    await looks(false);
    await page.click('#' + button);
    await go(page, 'overview');
    await go(page, tab);
    await looks(false);
  }
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('the parts unfold and fold in steps, and end in view above the phone bar', async () => {
  const { device, page } = await open({ motion: true });
  for (const [tab, button, part] of PARTS) {
    await go(page, tab);
    await until(() => page.evaluate(() => document.getAnimations().every((a) => a.playState !== 'running')), 'the page to come in');
    const heights = () => page.evaluate(async ([b, p]) => {
      const el = document.getElementById(p), seen = [];
      document.getElementById(b).click();
      const start = performance.now();
      while (performance.now() - start < 600) { await new Promise(requestAnimationFrame); seen.push(el.getClientRects().length ? el.offsetHeight : 0); }
      return seen;
    }, [button, part]);
    const opening = await heights();
    const full = opening.at(-1);
    assert.ok(full > 100 && opening.some((h) => h > 0 && h < full), 'opens in steps: ' + opening);
    await until(() => page.evaluate((p) => {
      const { top, bottom } = document.getElementById(p).getBoundingClientRect();
      const bar = document.querySelector('.bottom-bar').getBoundingClientRect().top;
      return bottom <= bar || (top < 150 && top >= 0); // a form taller than the screen shows its start
    }, part), part + ' in view');
    const closing = await heights();
    assert.ok(closing.at(-1) === 0 && closing.some((h) => h > 0 && h < full), 'closes in steps: ' + closing);
  }
  await device.close();
});

test('an expense from Quick Add moves the whole month at once, and what is being typed stays', async () => {
  const { device, page } = await open();
  await clickIn(page, '#budget-overall-toggle');
  await page.fill('#budget-overall-usd', '1300');
  await clickIn(page, '.budget-item[data-id="b2"] .budget-toggle');
  await clickIn(page, '.budget-item[data-id="b2"] .budget-edit');
  await page.fill('.budget-edit-usd', '777');
  await page.evaluate(() => { document.getElementById('budget-new-cat').value = 'Health'; });
  const before = await textOf(page, '#budget-overall-status');
  await clickIn(page, '#btn-fab-quickadd');
  await page.fill('#qa-amount', '10');
  await clickIn(page, '#qa-save');
  await until(async () => (await textOf(page, '#budget-overall-status')) !== before, 'the new figures');
  assert.equal(await page.inputValue('#budget-overall-usd'), '1,300');
  assert.equal(await page.inputValue('.budget-edit-usd'), '777');
  assert.equal(await page.inputValue('#budget-new-cat'), 'Health');
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('a budget is changed and the keyboard stays on it; its bar grows from its old length', async () => {
  const { device, page } = await open({ motion: true });
  const focused = () => page.evaluate(() => document.activeElement.className);
  await page.focus('.budget-item[data-id="b1"] .budget-toggle');
  await page.keyboard.press('Enter');
  assert.match(await focused(), /budget-edit/);
  await page.keyboard.press('Enter');
  assert.match(await focused(), /budget-edit-usd/);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('98');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await until(async () => /budget-toggle/.test(await focused()), 'the pen button');
  const moves = await page.evaluate(() => document.querySelector('[data-id="b1"] .budget-fill').getAnimations().map((a) => a.effect.getKeyframes()[0].width));
  assert.deepEqual(moves, ['100%']);
  assert.equal((await saved(page)).categories[0].usd, 98);
  assert.match(await textOf(page, '.budget-item[data-id="b1"]'), /50%/);
  await device.close();
});

test('the whole month limit can be taken away again, and an empty one is not saved', async () => {
  const { device, page } = await open();
  await clickIn(page, '#budget-overall-toggle');
  await submitForm(page, { 'budget-overall-usd': '', 'budget-overall-lbp': '' }, 'budget-overall-save');
  await until(async () => (await textOf(page, '#toast')).includes('Overall budget removed'), 'the message');
  assert.equal((await saved(page)).overallUSD, 0);
  assert.match(await textOf(page, '#budget-overall-status'), /No overall budget set yet/);
  await clickIn(page, '#budget-overall-save');
  await until(async () => (await textOf(page, '#toast')).includes('Enter a budget amount'), 'the refusal');
  await device.close();
});

test('a budget is gold from 80%, where its reminder starts', async () => {
  const { device, page } = await openSample({ large: true });
  await go(page, 'budgets');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#budget-cat-list .budget-line')]
    .find((line) => line.textContent.includes('82%')).querySelector('.budget-fill').matches('.warn')), true);
  await device.close();
});

test('Add account at the top of the Accounts page opens the form and goes to its first field', async () => {
  const { device, page } = await open();
  await go(page, 'accounts');
  await page.click('#panel-accounts [data-jump]');
  assert.equal(await shown(page, 'acct-add-form'), true);
  assert.equal(await page.getAttribute('#acct-add-toggle', 'aria-expanded'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'acct-new-name');
  await device.close();
});

test('editing a bill or a recurring payment opens its form, and closes it when it is done or cancelled', async () => {
  const { device, page } = await open();
  for (const [tab, start, form, done] of [
    ['bills', ['#bill-list .bill-edit-btn'], 'bill-form', ['#btn-bill-cancel-edit', '#btn-bill-add']],
    ['recurring', ['#rec-list .rec-open', '#rec-list .rec-edit'], 'rec-form', ['#btn-rec-cancel-edit', '#btn-rec-add']],
  ]) {
    await go(page, tab);
    for (const finish of done) {
      for (const button of start) await page.click(button);
      assert.equal(await shown(page, form), true, tab);
      await page.click(finish);
      await until(async () => !(await shown(page, form)), form + ' to close');
    }
  }
  assert.deepEqual(page.problems, []);
  await device.close();
});
