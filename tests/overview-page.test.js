'use strict';
// Overview: the line of the last 30 days, the jump bar, the long lists and the categories.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf } = require('./support/app');

after(shutdown);
const PHONE = { width: 360, height: 740 };
const openOverview = async (options) => {
  const { device, page } = await openSample(options);
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  return { device, page };
};
const pick = (page, day) => page.evaluate((d) => {
  const slider = document.getElementById('ov-line-slider');
  slider.value = d;
  slider.dispatchEvent(new Event('input', { bubbles: true }));
}, day);
const entry = (id, date, amount, more) => ({ id, date, amount, type: 'expense', currency: 'USD', category: 'Food', note: '', accountId: 'a1', rate: 89500, ...more });

test('the line ends at the balance and shows what it was on each day before', async () => {
  const { device, page } = await openOverview({ storage: {
    'accounting:entries': JSON.stringify([
      entry('1', '2026-12-26', 10), entry('2', '2026-12-24', 50, { type: 'income' }), entry('3', '2026-10-01', 5),
      entry('4', '2026-12-25', 7, { accountId: null }), // counts in no balance
      entry('5', '2026-12-28', 3), // dated later: the balance has it already
      entry('6', '2026-12-25', 20, { type: 'transfer', category: 'Transfer', toAccountId: 'a3', toCurrency: 'LBP', toAmount: 1790000 }),
    ]),
    'accounting:accounts': JSON.stringify({ legacyMigrated: true, list: [
      { id: 'a1', name: 'Cash', type: 'cash', currency: 'USD', startingBalance: 200 },
      { id: 'a3', name: 'Cash LBP', type: 'cash', currency: 'LBP', startingBalance: 0 },
    ] }),
  } });
  const value = () => textOf(page, '#ov-line-value');
  assert.equal(await textOf(page, '#ov-kpi-balance-usd'), '$212.00');
  assert.equal(await value(), '$212.00');
  assert.equal(await textOf(page, '#ov-line-change'), '+$17.00 in 30 days');
  for (const [day, name, amount] of [[28, 'Fri, Dec 25', '$225.00'], [27, 'Thu, Dec 24', '$245.00'], [26, 'Wed, Dec 23', '$195.00'], [0, 'Fri, Nov 27', '$195.00'], [29, 'Now', '$212.00']]) {
    await pick(page, day);
    assert.equal(await textOf(page, '#ov-line-day'), name);
    assert.equal(await value(), amount, name);
  }
  await page.click('#ov-line-toggle [data-c="LBP"]');
  assert.equal(await value(), '1,790,000.00 LBP');
  await pick(page, 27);
  assert.equal(await value(), '0.00 LBP');
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('the arrow keys move along the line, and it is as wide as its card in Arabic too', async () => {
  for (const lang of ['en', 'ar']) {
    const { device, page } = await openOverview({ lang, viewport: PHONE });
    await page.focus('#ov-line-slider');
    const last = await textOf(page, '#ov-line-day');
    await page.keyboard.press(lang === 'ar' ? 'ArrowRight' : 'ArrowLeft');
    assert.notEqual(await textOf(page, '#ov-line-day'), last);
    // The mark stands on the side the days before are on.
    const [mark, line] = await page.evaluate(() => ['.balance-line__dot', '.balance-line'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return b.left + b.width / 2; }));
    assert.equal(mark > line, lang === 'en');
    await device.close();
  }
});

test('the jump bar goes to a part of the page and follows the reading', async () => {
  const { device, page } = await openOverview({ viewport: PHONE });
  const marked = () => textOf(page, '#ov-jump .on');
  assert.equal(await marked(), 'Coming up');
  for (const [part, name] of [['month', 'This month'], ['flow', 'Money flow'], ['rates', 'Prices'], ['next', 'Coming up']]) {
    await page.click(`#ov-jump [data-part="ov-part-${part}"]`);
    assert.equal(await marked(), name);
    await until(() => page.evaluate((id) => {
      const top = document.getElementById(id).getBoundingClientRect().top, bar = document.getElementById('ov-jump').getBoundingClientRect().bottom;
      return top >= bar && top < bar + 60;
    }, `ov-part-${part}`), name);
  }
  await page.waitForTimeout(1300); // a press decides for a moment
  await page.evaluate(() => window.scrollBy(0, document.getElementById('ov-part-month').getBoundingClientRect().top - 100));
  await until(async () => (await marked()) === 'This month', 'the bar to follow');
  await page.setViewportSize({ width: 1400, height: 900 });
  assert.equal(await page.isVisible('#ov-jump'), false);
  await device.close();
});

test('long lists show their first rows, and all of them when asked', async () => {
  const { device, page } = await openOverview({ large: true, viewport: PHONE });
  const seen = () => page.locator('#ov-reminders-list .reminder-item:visible').count();
  assert.equal(await seen(), 4);
  const button = page.locator('#ov-reminders-list .show-all');
  assert.equal(await button.textContent(), 'Show all (8)');
  await button.click();
  assert.equal(await seen(), 8);
  assert.equal(await button.textContent(), 'Show fewer');
  // Putting a reminder away keeps the list open; a new visit starts short.
  await page.locator('#ov-reminders-list .reminder-dismiss').last().click();
  await until(async () => (await seen()) === 7, 'the reminder to leave');
  await clickIn(page, '.tab-btn[data-tab="budgets"]');
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.equal(await seen(), 4);
  // What is over budget comes first.
  assert.deepEqual((await page.locator('#ov-budgets strong').allTextContents()).slice(0, 2), ['Whole month', 'Food']);
  await device.close();
});

test('pressing a category picks out its share, pressing it again shows the whole', async () => {
  const { device, page } = await openOverview({ viewport: PHONE });
  const middle = () => page.evaluate(() => document.querySelector('#ov-donut .donut-hole').innerText.replace(/\s+/g, ' ').trim());
  assert.equal(await middle(), '≈ $306.75 spent');
  const row = page.locator('#ov-donut .donut-legend-row', { hasText: 'Transport' });
  assert.match((await row.innerText()).replace(/\s+/g, ' '), /Transport \$60\.00 20%/);
  await row.click();
  assert.equal(await middle(), '20% Transport');
  assert.equal(await page.locator('#ov-donut .slice:not(.is-faint)').count(), 1);
  assert.equal(await row.getAttribute('aria-pressed'), 'true');
  await row.click();
  assert.equal(await middle(), '≈ $306.75 spent');
  assert.equal(await page.locator('#ov-donut .slice.is-faint').count(), 0);
  await device.close();
});

test('recent entries say their day, and the direction of the money', async () => {
  const { device, page } = await openOverview({ large: true, viewport: PHONE });
  const rows = (await page.locator('#ov-recent .ov-entry').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  assert.equal(rows.length, 6);
  assert.match(rows[0], /-\$24\.50 expense · Today/i);
  assert.ok(rows.some((r) => /Salary \+57,600,000\.00 LBP salary · Yesterday/i.test(r)), rows.join('\n'));
  assert.ok(rows.some((r) => /Transfer \$30\.00 transfer · Yesterday/i.test(r)), rows.join('\n'));
  await device.close();
});

const coinbase = (rates) => ({ headers: { 'access-control-allow-origin': '*' }, json: { data: { currency: 'USD', rates } } });

test('crypto prices come in dollars and in LBP at the saved rate, and stay when a refresh fails', async () => {
  const { device, page } = await openOverview();
  const status = () => textOf(page, '#ov-crypto-status');
  const refresh = () => clickIn(page, '#ov-crypto-refresh');
  await until(async () => (await status()).startsWith("Couldn't fetch"), 'the refused request');
  assert.equal(await textOf(page, '#ov-crypto-BTC'), '—');

  // One dollar buys this much of each coin. BNB is missing from the list.
  await page.route('https://api.coinbase.com/**', (route) => route.fulfill(coinbase({ BTC: '0.00001', ETH: '0.00025', USDT: '1.0005', SOL: '0.005', XRP: '0.4' })));
  await refresh();
  await until(async () => (await status()).startsWith('Updated'), 'the prices');
  for (const [code, usd, lbp] of [['BTC', '$100,000.00', '≈ 8,950,000,000 LBP'], ['ETH', '$4,000.00', '≈ 358,000,000 LBP'], ['USDT', '$0.9995', '≈ 89,455 LBP'], ['XRP', '$2.5000', '≈ 223,750 LBP'], ['BNB', '—', 'Price unavailable']]) {
    assert.equal(await textOf(page, `#ov-crypto-${code}`), usd);
    assert.equal(await textOf(page, `#ov-crypto-${code}-lbp`), lbp);
  }

  await page.route('https://api.coinbase.com/**', (route) => route.fulfill(coinbase({})));
  await refresh();
  await until(async () => (await status()).startsWith("Couldn't refresh. Prices from"), 'the failed refresh');
  assert.equal(await textOf(page, '#ov-crypto-BTC'), '$100,000.00');
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('crypto prices fit a phone in every language', async () => {
  for (const lang of ['en', 'ar', 'fr']) {
    const { device, page } = await openOverview({ lang, viewport: PHONE });
    await page.route('https://api.coinbase.com/**', (route) => route.fulfill(coinbase({ BTC: '0.000008', ETH: '0.00025', USDT: '1.0005', BNB: '0.001', SOL: '0.005', XRP: '0.4' })));
    await until(() => page.locator('#ov-crypto-refresh').isEnabled(), 'the refused request');
    await clickIn(page, '#ov-crypto-refresh');
    await until(async () => (await textOf(page, '#ov-crypto-BTC')).includes('$125,000.00'), 'the prices');
    const cut = await page.evaluate(() => [...document.querySelectorAll('#ov-crypto-grid :is(.val, .sub, .live-name)')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
    assert.deepEqual(cut, [], lang);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, lang);
    if (lang === 'ar') assert.equal(await textOf(page, '#ov-crypto-grid .live-name span'), 'بيتكوين');
    await device.close();
  }
});

test('the crypto calculator goes from coins to money, back, and from coin to coin', async () => {
  const { device, page } = await openOverview({ viewport: PHONE });
  const result = () => textOf(page, '#crypto-calc-result');
  await page.click('#ov-crypto-calc-card > summary');
  await until(() => page.locator('#ov-crypto-refresh').isEnabled(), 'the refused request');
  assert.equal(await result(), '≈ —');
  assert.equal(await textOf(page, '#crypto-calc-status'), 'Price unavailable');

  await page.route('https://api.coinbase.com/**', (route) => route.fulfill(coinbase({ BTC: '0.00002', ETH: '0.0005', EUR: '0.8', LBP: '1' })));
  await clickIn(page, '#ov-crypto-refresh');
  await until(async () => (await result()) === '≈ 50,000.00 USD', 'the price of one bitcoin');
  const convert = async (amount, from, to) => {
    await page.selectOption('#crypto-calc-from', from);
    await page.selectOption('#crypto-calc-to', to);
    await page.fill('#crypto-calc-amount', amount);
    return result();
  };
  assert.equal(await convert('0.5', 'BTC', 'EUR'), '≈ 20,000.00 EUR');
  assert.equal(await convert('2', 'BTC', 'LBP'), '≈ 8,950,000,000.00 LBP'); // the saved rate, not Coinbase's
  assert.equal(await convert('100', 'USD', 'BTC'), '≈ 0.002 BTC');
  assert.equal(await convert('1', 'BTC', 'ETH'), '≈ 25 ETH');
  assert.equal(await textOf(page, '#crypto-calc-rate'), '1 BTC = 25 ETH');
  assert.equal(await convert('1', 'LBP', 'BTC'), '≈ 0.0000000002235 BTC', 'a tiny amount is not zero');
  assert.equal(await convert('', 'USD', 'EUR'), '≈ —');

  // The same on both sides swaps them, and so does the button.
  await convert('1', 'BTC', 'USD');
  await page.selectOption('#crypto-calc-from', 'USD');
  assert.equal(await page.inputValue('#crypto-calc-to'), 'BTC');
  await page.click('#crypto-calc-swap');
  assert.equal(await result(), '≈ 50,000.00 USD');
  assert.equal(await convert('1', 'SOL', 'USD'), '≈ —', 'a coin that is not in the list');
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});
