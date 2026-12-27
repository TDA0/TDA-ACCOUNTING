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
    await page.waitForFunction(() => document.getElementById('auth-submit').textContent === 'Log In');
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
  const own = await open(site, 'http://tda.test');
  assert.equal(own.noteShown, false);
  assert.ok(own.database.some((url) => url.startsWith('https://tests.supabase.co/auth/')), 'sign-in reaches the database');
  assert.deepEqual(await open(site, 'http://saved-copy.test'), { noteShown: true, database: [] });
  assert.deepEqual(await open(site, 'http://localhost:4173'), { noteShown: true, database: [] });
});
