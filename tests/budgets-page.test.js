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
      // Until it rests: a busy machine may hold a movement back before it starts.
      const start = performance.now();
      const moving = () => el.getAnimations().length > 0 && performance.now() - start < 5000;
      do { await new Promise(requestAnimationFrame); seen.push(el.getClientRects().length ? el.offsetHeight : 0); } while (moving() || seen.length < 3);
      return seen;
    }, [button, part]);
    const opening = await heights();
    const full = opening.at(-1);
    assert.ok(full > 100 && opening.some((h) => h > 0 && h < full), `${part} opens in steps: ${opening}`);
    await until(() => page.evaluate((p) => {
      const { top, bottom } = document.getElementById(p).getBoundingClientRect();
      const bar = document.querySelector('.bottom-bar').getBoundingClientRect().top;
      return bottom <= bar || (top < 150 && top >= 0); // a form taller than the screen shows its start
    }, part), part + ' in view');
    const closing = await heights();
    assert.ok(closing.at(-1) === 0 && closing.some((h) => h > 0 && h < full), `${part} closes in steps: ${closing}`);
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

const paid = (id, amount, currency, rate, more = {}) => ({ id, date: '2026-12-10', type: 'expense', amount, currency, category: 'Utilities', note: '', accountId: null, rate, ...more });
const withPayments = (budget, entries, options) => open({ ...options, storage: {
  'accounting:entries': JSON.stringify(entries),
  'accounting:budgets': JSON.stringify({ overallUSD: 0, overallLBP: 0, categories: [], ...budget }),
} });
const lines = (page, where) => page.evaluate((s) => [...document.querySelectorAll(s + ' .budget-line')].map((l) => l.innerText.replace(/\s+/g, ' ').trim()), where);
const wifi = (usd, lbp) => ({ categories: [{ id: 'w', category: 'Utilities', usd, lbp }] });
const PAYMENTS = [paid('p1', 10, 'USD', 89500), paid('p2', 895000, 'LBP', 89500), paid('p3', 450000, 'LBP', 90000),
  paid('old', 895000, 'LBP', 89500, { date: '2026-11-30' }), paid('in', 895000, 'LBP', 89500, { type: 'income' }), paid('food', 5, 'USD', 89500, { category: 'Food' })];

test('one limit counts payments in both currencies, each at its own rate', async () => {
  for (const [budget, expected] of [
    [wifi(50, 0), ['Remaining $25.00 50% $25.00 of $50.00 $4.16 a day for 6 days Includes 1,345,000.00 LBP, counted as $15.00']],
    [wifi(0, 4480000), ['Remaining 2,240,000.00 LBP 50% 2,240,000.00 LBP of 4,480,000.00 LBP 373,333.33 LBP a day for 6 days Includes $10.00, counted as 895,000.00 LBP']],
    [wifi(50, 4480000), ['Remaining $40.00 20% $10.00 of $50.00 $6.66 a day for 6 days', 'Remaining 3,135,000.00 LBP 30% 1,345,000.00 LBP of 4,480,000.00 LBP 522,500.00 LBP a day for 6 days']],
  ]) {
    const { device, page } = await withPayments(budget, PAYMENTS);
    assert.deepEqual(await lines(page, '#budget-cat-list'), expected);
    assert.deepEqual(page.problems, []);
    await device.close();
  }
  const { device, page } = await withPayments({ overallUSD: 60 }, PAYMENTS);
  await clickIn(page, '#budget-overall-toggle');
  assert.deepEqual(await lines(page, '#budget-overall-status'), ['Remaining $30.00 50% $30.00 of $60.00 $5.00 a day for 6 days Includes 1,345,000.00 LBP, counted as $15.00']);
  await device.close();
});

test('a budget paid in the other currency is shown and reminded of on Overview too', async () => {
  const { device, page } = await withPayments(wifi(20, 0), [paid('p1', 1880000, 'LBP', 89500)]);
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.match(await textOf(page, '#ov-budgets'), /105%[\s\S]*Over by: \$1\.01[\s\S]*\$21\.01 of \$20\.00/);
  assert.match(await textOf(page, '#ov-reminders-list'), /gone over your Utilities budget \(USD\) by \$1\.01/);
  await device.close();
});

test('a limit that is used up exactly is not over, whatever the rate', async () => {
  for (const rate of [89500, 89700, 90123, 91337]) {
    const { device, page } = await withPayments(wifi(0.3, 0), [0.1, 0.2].map((usd, i) => paid('p' + i, usd * rate, 'LBP', rate)));
    assert.match((await lines(page, '#budget-cat-list'))[0], /^Remaining \$0\.00 100% \$0\.30 of \$0\.30 Includes/);
    await device.close();
  }
});

const monthCard = (page) => page.evaluate(() => ({
  left: ['budget-left', 'budget-left-second'].map((id) => document.getElementById(id)).filter((el) => el.checkVisibility()).map((el) => el.textContent),
  day: document.getElementById('budget-month-day').textContent,
  bars: ['past', 'today'].map((name) => document.querySelectorAll('#budget-month-days .' + name).length),
  counts: ['within', 'close', 'over'].map((level) => Number(document.getElementById('budget-count-' + level).textContent)),
}));

test('the top of the page adds up what is left, and an overspent budget takes nothing from the others', async () => {
  const budgets = { categories: [
    { id: 'u', category: 'Utilities', usd: 50, lbp: 0 }, // $25 spent
    { id: 'f', category: 'Food', usd: 4, lbp: 0 }, // $5 spent: over
    { id: 'r', category: 'Rent', usd: 100, lbp: 900000 }, // 80% of the LBP limit: close
  ] };
  const { device, page } = await withPayments(budgets, [...PAYMENTS, paid('rent', 720000, 'LBP', 89500, { category: 'Rent' })]);
  assert.deepEqual(await monthCard(page), { left: ['$125.00', '180,000.00 LBP'], day: 'Day 26 of 31', bars: [25, 1], counts: [1, 1, 1] });
  // The fullest first, each with its state in words.
  assert.deepEqual(await page.locator('.budget-item-title').allInnerTexts(), ['Food\nOver budget', 'Rent\nClose to the limit', 'Utilities\nWithin budget']);
  assert.deepEqual(page.problems, []);
  await device.close();
});

test('without category budgets the page says how to start, and shows no month card', async () => {
  const { device, page } = await withPayments({ overallUSD: 60 }, PAYMENTS);
  assert.equal(await shown(page, 'budget-month'), false);
  assert.match(await textOf(page, '#budget-cat-list'), /No budgets yet/);
  await device.close();
});

test('on the last day of the month nothing is spread over days to come', async () => {
  const { device, page } = await withPayments(wifi(50, 0), PAYMENTS);
  await page.clock.setFixedTime(new Date('2026-12-31T10:00:00Z'));
  await go(page, 'overview');
  await go(page, 'budgets');
  assert.equal((await monthCard(page)).day, 'Day 31 of 31');
  assert.match((await lines(page, '#budget-cat-list'))[0], /^Remaining \$25\.00 50% \$25\.00 of \$50\.00 Includes/);
  await device.close();
});

test('a budget whose place changes glides there from its old place', async () => {
  const { device, page } = await open({ motion: true });
  const order = () => page.locator('#budget-cat-list .budget-item').evaluateAll((all) => all.map((el) => el.dataset.id));
  assert.deepEqual(await order(), ['b1', 'b2']);
  await clickIn(page, '[data-id="b2"] .budget-toggle');
  await clickIn(page, '[data-id="b2"] .budget-edit');
  await page.fill('.budget-edit-usd', '5');
  await clickIn(page, '.budget-save');
  await until(async () => (await order())[0] === 'b2', 'the new order');
  const from = await page.evaluate(() => document.querySelector('[data-id="b2"]').getAnimations().map((a) => a.effect.getKeyframes()[0].translate).find((t) => t && t !== 'none'));
  assert.ok(parseFloat(from.split(' ')[1]) > 100, 'from below: ' + from);
  await until(() => page.evaluate(() => !document.querySelector('[data-id="b2"]').getAnimations().length), 'rest');
  await until(() => page.evaluate(() => {
    const { top, bottom } = document.querySelector('[data-id="b2"]').getBoundingClientRect();
    return top >= document.querySelector('.topbar').getBoundingClientRect().bottom && bottom <= document.querySelector('.bottom-bar').getBoundingClientRect().top;
  }), 'the page to follow it');
  assert.deepEqual(page.problems, []);
  await device.close();
});
