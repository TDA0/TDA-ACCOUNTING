'use strict';
// Prices on Overview recheck and save themselves, fuel from IPT first.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openSample, shutdown, until, clickIn, textOf } = require('./support/app');

after(shutdown);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const IPT = 'www.iptgroup.com.lb', TFP = 'www.thefuelprice.com';
// The test's today is 26 December 2026.
const ipt = (date, p95 = '2,124,000') => `<script>var x = "UNL 95 9,999,000";</script>
  <ul><li>IPT Diesel</li><li>IPT Diesel for Commercial Use</li><li>LPG Solutions</li></ul>
  <h3>Weekly Fuel Prices <span>${date}</span></h3>
  <div><b>UNL 95</b><i>(20L)</i><span>${p95} L.L.</span></div><div><b>UNL 98</b><span>2,142,000 L.L.</span></div>
  <div><b>Diesel</b><span>1,909,000 L.L.</span></div><div><b>Gas (LPG)</b><span>1,712,000 L.L.</span></div>`;
const row = (...cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
const tfp = (date) => `<p>Updated ${date}</p><table>${row('Gasoline 95', '2,134,000', 'Gallon')}</table>`;

// Opens Overview with these price pages; an absent page fails.
async function open(pages, saved) {
  const { device, page } = await openSample();
  const asked = [];
  // An address without the app, so that no check of the first visit is still under way.
  const site = page.url();
  await page.goto(new URL('no-such-page', site).href);
  // IPT answers the browser itself; the relay has the other pages.
  await page.route('https://www.iptgroup.com.lb/**', (route) => {
    asked.push(IPT);
    return pages[IPT] ? route.fulfill({ headers: CORS, body: pages[IPT] }) : route.fulfill({ status: 503, headers: CORS });
  });
  await page.route('https://r.jina.ai/**', (route) => {
    const host = new URL(route.request().url().replace('https://r.jina.ai/', '')).host;
    asked.push('relay ' + host);
    const body = pages['relay ' + host] || (host !== IPT && pages[host]);
    return body ? route.fulfill({ headers: CORS, body }) : route.fulfill({ status: 401, headers: CORS });
  });
  await page.evaluate((text) => {
    if (text) localStorage.setItem('accounting:fuelPricesSetting', text); else localStorage.removeItem('accounting:fuelPricesSetting');
  }, saved && JSON.stringify(saved));
  await page.goto(site);
  await page.evaluate(() => document.getElementById('auth-skip').click());
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  await until(() => asked.length, 'the first check');
  const now = () => page.evaluate(() => JSON.parse(localStorage.getItem('accounting:fuelPricesSetting')));
  const lookAgain = async (time) => {
    await page.clock.setFixedTime(new Date(time));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  };
  return { device, page, asked, now, lookAgain };
}
const typed = { octane95: 100000, octane98: 101000, diesel: 90000, gas: 1600000, asOf: '2026-12-24', source: 'manual' };

test('fuel prices come from IPT and are saved without pressing anything', async () => {
  const { device, page, asked, now } = await open({ [IPT]: ipt('25/12/2026'), [TFP]: tfp('Thursday, December 24, 2026') }, typed);
  await until(async () => (await now()).octane95 === 106200, 'the saved prices');
  assert.deepEqual(await now(), { octane95: 106200, octane98: 107100, diesel: 95450, gas: 1712000, asOf: '2026-12-25', source: 'auto' });
  assert.deepEqual(asked, [IPT]);
  assert.match(await textOf(page, '#ov-kpi-fuel95'), /106,200/);
  await device.close();
});

test('the relay fetches the IPT page when it does not answer the browser', async () => {
  const { device, asked, now } = await open({ ['relay ' + IPT]: ipt('25 / 12 / 2026') }, typed);
  await until(async () => (await now()).octane95 === 106200, 'the saved prices');
  assert.deepEqual(asked, [IPT, 'relay ' + IPT]);
  await device.close();
});

test('an older list never replaces newer prices, typed or not', async () => {
  for (const source of ['auto', 'manual']) {
    const saved = { ...typed, asOf: '2026-12-25', source };
    const { device, page, asked, now } = await open({ [TFP]: tfp('Thursday, December 24, 2026') }, saved);
    await until(() => asked.length === 4, 'every page to be asked');
    await page.waitForTimeout(300);
    assert.deepEqual(await now(), saved);
    if (source === 'auto') {
      await clickIn(page, '#fuel-live-fetch-btn');
      await until(async () => /already the latest/.test(await textOf(page, '#fuel-live-status')), 'the answer');
      assert.deepEqual(await now(), saved);
    }
    await device.close();
  }
});

test('typed prices stay until IPT publishes a newer list, also on a page left open', async () => {
  const pages = { [IPT]: ipt('24/12/2026') };
  const { device, page, asked, now, lookAgain } = await open(pages, typed);
  await page.waitForTimeout(300);
  assert.deepEqual(await now(), typed);
  assert.equal(asked.length, 1);

  pages[IPT] = ipt('29/12/2026', '2,000,000');
  await lookAgain('2026-12-29T10:00:00');
  await until(async () => (await now()).octane95 === 100000 && (await now()).asOf === '2026-12-29', 'the new list');
  assert.equal((await now()).source, 'auto');
  // Looked at again right after: nothing is asked twice.
  const before = asked.length;
  await lookAgain('2026-12-29T10:05:00');
  await page.waitForTimeout(300);
  assert.equal(asked.length, before);
  await device.close();
});

test('when IPT fails another page is used, and IPT is tried again soon', async () => {
  const pages = { [TFP]: tfp('Thursday, December 24, 2026') };
  const { device, page, now, lookAgain } = await open(pages);
  await until(async () => (await now())?.octane95 === 106700, 'the other page');
  await until(async () => /thefuelprice/.test(await textOf(page, '#fuel-live-status')), 'the end of the check');
  const opened = await page.evaluate(() => Date.now());
  pages[IPT] = ipt('25/12/2026');
  await lookAgain(opened + 2 * 60 * 1000);
  await until(async () => (await now()).octane95 === 106200, 'IPT');
  await device.close();
});

test('a page with an impossible price is not saved, the next one is used', async () => {
  for (const price of ['999,999,999,999,999', '9'.repeat(400)]) {
    const { device, now } = await open({ [IPT]: ipt('25/12/2026', price), [TFP]: tfp('Friday, December 25, 2026') });
    await until(async () => (await now())?.octane95, 'the prices of the next page');
    assert.equal((await now()).octane95, 106700);
    await device.close();
  }
});

test('a date in the future does not stop later lists', async () => {
  const pages = { [IPT]: ipt('25/12/2027') };
  const { device, now, lookAgain } = await open(pages, typed);
  await until(async () => (await now()).octane95 === 106200, 'the prices');
  assert.equal((await now()).asOf, '2026-12-26');
  pages[IPT] = ipt('29/12/2026', '2,000,000');
  await lookAgain('2026-12-29T10:00:00');
  await until(async () => (await now()).octane95 === 100000, 'the next list');
  await device.close();
});

test('the dollar rate, gold and coins recheck when the page is looked at again', async () => {
  const { device, page, lookAgain } = await open({ [IPT]: ipt('25/12/2026') });
  let step = 1;
  const json = (body) => (route) => route.fulfill({ headers: CORS, contentType: 'application/json', body: JSON.stringify(body()) });
  await page.route('https://open.er-api.com/**', json(() => ({ result: 'success', rates: { LBP: 89000 + step } })));
  await page.route('https://xaus.com/**', json(() => ({ spot_usd_oz: 4000 + step })));
  await page.route('https://api.coinbase.com/**', json(() => ({ data: { rates: { BTC: String(1 / (100000 + step)) } } })));
  for (const [time, n] of [['2026-12-27T10:00:00', 1], ['2026-12-27T10:11:00', 2]]) {
    step = n;
    await lookAgain(time);
    for (const [id, text] of [['#ov-kpi-liverate', `89,00${n}`], ['#ov-kpi-gold', `4,00${n}`], ['#ov-crypto-BTC', `100,00${n}`]]) {
      await until(async () => (await textOf(page, id)).includes(text), `${id} ${n}`);
    }
  }
  await device.close();
});

test('gold follows a new exchange rate at once, and says how old its price is when a check fails', async () => {
  const { device, page, lookAgain } = await open({ [IPT]: ipt('25/12/2026') });
  let works = true;
  for (const [url, body] of [['https://xaus.com/**', { spot_usd_oz: 4000 }], ['https://open.er-api.com/**', { result: 'success', rates: { LBP: 89000 } }]]) {
    await page.route(url, (route) => works ? route.fulfill({ headers: CORS, contentType: 'application/json', body: JSON.stringify(body) }) : route.abort());
  }
  await lookAgain('2026-12-27T10:00:00');
  await until(async () => /4,000/.test(await textOf(page, '#ov-kpi-gold')), 'the gold price');
  await page.evaluate(() => { document.getElementById('default-rate-input').value = '100000'; });
  await clickIn(page, '#default-rate-save');
  await until(async () => /updated/.test(await textOf(page, '#default-rate-status')), 'the new rate');
  await clickIn(page, '.tab-btn[data-tab="overview"]');
  assert.equal(await textOf(page, '#gold-oz-lbp'), '400,000,000 LBP');
  assert.match(await textOf(page, '#gold-card-status'), /^Updated 10:00 AM · rate 1\$ = 100,000 LBP$/);
  works = false;
  await lookAgain('2026-12-27T10:11:00');
  await until(async () => /last known/.test(await textOf(page, '#ov-kpi-gold-sub')), 'the failed check');
  assert.match(await textOf(page, '#gold-card-status'), /^Using last known price — 10:00 AM/);
  await until(async () => (await textOf(page, '#ov-kpi-liverate-sub')) === 'Using last known rate — 10:00 AM', 'the same for the dollar');
  await device.close();
});
