'use strict';
// Opens the built site in a browser with every network request answered
// locally: the site's files from disk, the database from FakeSupabase. Any other request is refused.

const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
// Built like the published site, but with a made-up database address. SITE_DIR points the tests at another build.
const SITE = process.env.SITE_DIR || path.join(ROOT, 'dist-check');
const { siteFile } = require('./site-files');
const ORIGIN = 'https://tda.test';
const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
  'access-control-allow-methods': '*', 'access-control-expose-headers': '*',
};

let browser;
const launch = async () => (browser ||= await chromium.launch({
  // Second line of defence: even an unhandled request has nowhere to go.
  args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'],
}));
const shutdown = async () => { if (browser) await browser.close(); browser = null; };

// One device: its own browser profile. Call newTab() again for a second tab.
async function openDevice(server, { localStorage = {}, viewport, motion = true, touch = false } = {}) {
  const context = await (await launch()).newContext({ ...(viewport && { viewport }), hasTouch: touch, reducedMotion: motion ? 'no-preference' : 'reduce' });
  context.setDefaultTimeout(10000);
  await context.addInitScript((items) => {
    if (sessionStorage.getItem('test-seeded')) return;
    sessionStorage.setItem('test-seeded', '1');
    for (const [k, v] of Object.entries(items)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
  }, localStorage);
  await context.routeWebSocket(/.*/, () => {});
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === ORIGIN) return route.fulfill(siteFile(SITE, url.pathname));
    if (url.hostname.endsWith('.supabase.co')) {
      const reply = await server.handle({
        method: request.method(), url: request.url(), headers: await request.allHeaders(), body: request.postData(),
      });
      if (reply === 'offline') return route.abort('internetdisconnected');
      return route.fulfill({
        status: reply.status, headers: CORS, contentType: 'application/json',
        body: reply.body === undefined ? '' : JSON.stringify(reply.body),
      }).catch(() => {}); // the page may have navigated away
    }
    return route.abort();
  });
  return {
    context,
    async newTab() {
      const page = await context.newPage();
      page.problems = [];
      page.consoleErrors = [];
      page.on('pageerror', (e) => page.problems.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|ERR_BLOCKED|Failed to load resource/.test(m.text())) page.consoleErrors.push(m.text()); });
      page.on('dialog', (d) => d.accept());
      await page.goto(ORIGIN + '/');
      return page;
    },
    close: () => context.close(),
  };
}

// Opens the site without an account, holding the sample ledger. Nothing moves unless a test asks for it.
async function openSample({ lang = 'en', viewport, large = false, storage = {}, motion = false, touch = false } = {}) {
  const { SAMPLE_DATE, sampleStorage, largeStorage } = require('./sample-data');
  const device = await openDevice({ handle: async () => ({ status: 500, body: {} }) }, {
    viewport, motion, touch,
    localStorage: { ...(large ? largeStorage : sampleStorage), 'accounting:appLanguage': JSON.stringify({ lang }), ...storage },
  });
  const page = await device.newTab();
  await page.clock.setFixedTime(new Date(SAMPLE_DATE));
  await page.reload();
  await clickIn(page, '#auth-skip');
  await until(() => page.evaluate((l) => document.documentElement.lang === l
    && document.getElementById('profile-info').textContent.trim() !== '', lang), 'the site in ' + lang);
  return { device, page };
}

const visible = (page, id) => page.locator('#' + id).isVisible();

async function submitLogin(page, email) {
  await page.fill('#auth-email', email);
  await page.fill('#auth-password', 'correct horse');
  await page.click('#auth-submit');
}

// The app has finished starting once the last startup step has run.
async function ready(page) {
  await page.waitForFunction(() => document.getElementById('main-app').style.display === 'block'
    && (document.documentElement.lang === 'en' ? document.getElementById('save-indicator').textContent === 'All changes saved'
      : !document.querySelector('html.is-loading, #save-dot.busy')) // the words are translated by then
    && document.getElementById('profile-info').textContent.trim() !== '');
}

async function login(device, email) {
  const page = await device.newTab();
  await submitLogin(page, email);
  await ready(page);
  return page;
}

// Drives a form through the DOM, whichever tab of the app it lives on.
async function submitForm(page, values, button) {
  await page.evaluate(([vals, btn]) => {
    for (const [id, value] of Object.entries(vals)) {
      const el = document.getElementById(id);
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.getElementById(btn).click();
  }, [values, button]);
}

const clickIn = (page, selector) => page.evaluate((s) => document.querySelector(s).click(), selector);
const textOf = (page, selector) => page.evaluate((s) => document.querySelector(s).textContent, selector);

async function until(check, what, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await check()) return;
    if (Date.now() > end) throw new Error('timed out waiting for ' + what);
    await new Promise((r) => setTimeout(r, 25));
  }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { openDevice, openSample, shutdown, visible, submitLogin, ready, login, submitForm, clickIn, textOf, until, pause, ORIGIN };
