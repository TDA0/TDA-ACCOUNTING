'use strict';
// A copy of the code, or of the published site, must never reach someone else's database.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { siteFile } = require('./support/site-files');

const ROOT = path.join(__dirname, '..');
const plainBuild = fs.mkdtempSync(path.join(os.tmpdir(), 'tda-copy-'));
after(() => fs.rmSync(plainBuild, { recursive: true, force: true }));

// Opens a build on a given address and reports what it tried to reach.
async function open(dir, origin) {
  const browser = await chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  try {
    const page = await browser.newPage();
    const database = [];
    await page.routeWebSocket(/.*/, (ws) => { database.push(ws.url()); });
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.fulfill(siteFile(dir, url.pathname));
      if (url.hostname.includes('supabase')) database.push(url.href);
      return route.abort();
    });
    await page.goto(origin + '/');
    const note = page.locator('#auth-config-note');
    await page.fill('#auth-email', 'someone@example.test');
    await page.fill('#auth-password', 'correct horse');
    await page.click('#auth-submit');
    await page.waitForFunction(() => document.getElementById('auth-submit').textContent === 'Log in');
    const result = { noteShown: await note.isVisible(), database };
    if (result.noteShown) {
      await page.click('#auth-skip');
      await page.waitForFunction(() => document.getElementById('footer-sync-label').textContent === 'This device only');
    }
    return result;
  } finally { await browser.close(); }
}

test('no file in the repository names a Supabase project or key', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
  const found = files.filter((file) => {
    if (!fs.existsSync(path.join(ROOT, file))) return false;
    const text = fs.readFileSync(path.join(ROOT, file), 'latin1');
    return /https:\/\/[a-z0-9]{20}\.supabase\.co|sb_(publishable|secret)_[A-Za-z0-9_-]{20}|eyJ[\w-]{20,}\.eyJ/.test(text);
  });
  assert.deepEqual(found, []);
});

test('a fresh copy of the code has no database and works on this device', async () => {
  const env = { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_KEY: '', VITE_SITE_HOST: '' };
  execFileSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', plainBuild, '--emptyOutDir', '--logLevel', 'error'], { cwd: ROOT, env });
  assert.deepEqual(await open(plainBuild, 'http://copy.test'), { noteShown: true, database: [] });
});

test('the published site uses its database on its own address only', async () => {
  const site = path.join(ROOT, 'dist-check');
  const own = await open(site, 'https://tda.test');
  assert.equal(own.noteShown, false);
  assert.ok(own.database.some((url) => url.startsWith('https://tests.supabase.co/auth/')), 'sign-in reaches the database');
  assert.deepEqual(await open(site, 'http://saved-copy.test'), { noteShown: true, database: [] });
  assert.deepEqual(await open(site, 'http://localhost:4173'), { noteShown: true, database: [] });
});

test('the published page only runs its own code and only contacts known services', () => {
  const html = fs.readFileSync(path.join(ROOT, 'dist-check', 'index.html'), 'utf8');
  const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] || '';
  const rule = (name) => policy.split('; ').find((r) => r.startsWith(name + ' ')) || '';
  assert.match(rule('script-src'), /^script-src 'self' 'sha256-/);
  assert.doesNotMatch(rule('script-src'), /unsafe|https:|\*/);
  assert.match(rule('connect-src'), /https:\/\/tests\.supabase\.co wss:\/\/tests\.supabase\.co/);

  // Every service named in the code is allowed. These are only read through a relay.
  const relayed = ['www.thefuelprice.com', 'www.globalpetrolprices.com'];
  // Opened as a link by the person, never asked by the page.
  const links = ['wa.me'];
  // Off unless a site key is set: tests/security/robot-check.test.js checks both.
  const optional = ['challenges.cloudflare.com'];
  const missing = new Set();
  for (const file of fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).filter((f) => f.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(ROOT, 'src', file), 'utf8');
    for (const [, host] of code.matchAll(/https:\/\/([a-z0-9.-]+)/g)) {
      if (![...relayed, ...links, ...optional].includes(host) && !rule('connect-src').includes('https://' + host)) missing.add(host);
    }
  }
  assert.deepEqual([...missing], []);
});

test('only the exact fuel price pages can be asked, directly or through the relay', async () => {
  const browser = await chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  try {
    const page = await browser.newPage();
    const asked = [];
    const answers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.host === 'tda.test') return route.fulfill(siteFile(path.join(ROOT, 'dist-check'), url.pathname));
      if (!['r.jina.ai', 'www.iptgroup.com.lb'].includes(url.host)) return route.abort();
      asked.push(url.href);
      return route.fulfill({ headers: answers, body: '<p>page</p>' });
    });
    await page.goto('https://tda.test/');
    const get = (url) => page.evaluate((u) => fetch(u, { headers: { 'X-Return-Format': 'html' } }).then((r) => r.ok, () => false), url);
    const reach = (url) => get('https://r.jina.ai/' + url);
    assert.equal(await get('https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices'), true);
    for (const url of ['https://www.thefuelprice.com/Flb/en', 'https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices', 'https://www.globalpetrolprices.com/Lebanon/']) {
      assert.equal(await reach(url), true, url);
    }
    asked.length = 0;
    assert.equal(await get('https://www.iptgroup.com.lb/?data=secret'), false);
    for (const url of ['https://thief.example/?data=secret', 'https://www.thefuelprice.com.thief.example/', 'https://www.thefuelprice.com/Flb/en/../../thief', '']) {
      assert.equal(await reach(url), false, url);
    }
    assert.deepEqual(asked, []);
  } finally { await browser.close(); }
});

test('another site cannot show this one inside itself, and smuggled-in code is blocked', async () => {
  const browser = await chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  try {
    const page = await browser.newPage();
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.host === 'tda.test') return route.fulfill(siteFile(path.join(ROOT, 'dist-check'), url.pathname));
      if (url.host === 'other.test') return route.fulfill({ contentType: 'text/html', body: '<iframe src="https://tda.test/"></iframe>' });
      return route.abort();
    });
    await page.goto('http://other.test/');
    const frame = page.frames().find((f) => f.url().startsWith('https://tda.test/'));
    await frame.waitForLoadState();
    assert.equal(await frame.evaluate(() => getComputedStyle(document.documentElement).display), 'none');

    await page.goto('https://tda.test/');
    await page.evaluate(() => { const el = document.createElement('div'); el.innerHTML = '<img src="x" onerror="window.ran = true">'; document.body.append(el); });
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.ran), undefined);
  } finally { await browser.close(); }
});
