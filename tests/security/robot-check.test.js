'use strict';
// The robot check at sign-in: its answer goes along with every sign-in, sign-up and
// password reset, and a failed check never leaves the button stuck.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const SITE = fs.mkdtempSync(path.join(os.tmpdir(), 'robot-check-'));
process.env.SITE_DIR = SITE;
const { openDevice, submitLogin, ready, shutdown, textOf, until, clickIn } = require('../support/app');
const { FakeSupabase } = require('../support/fake-supabase');

before(() => execFileSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'check', '--outDir', SITE, '--emptyOutDir', '--logLevel', 'error'],
  { cwd: ROOT, env: { ...process.env, TEST_ROBOT_CHECK: 'site-key' } }));
after(async () => { await shutdown(); fs.rmSync(SITE, { recursive: true, force: true }); });

// Stands in for Cloudflare's script. Each answer is new, as theirs work only once.
const script = (answer) => `let n = 0; window.turnstile = { render(box, o) { window.asked = o.sitekey; setTimeout(() => ${answer}); return 'w'; }, remove() {} };`;

async function open(answer) {
  const server = new FakeSupabase();
  server.addUser('alice@example.test');
  const sent = [];
  const handle = server.handle.bind(server);
  server.handle = async (request) => {
    const { pathname } = new URL(request.url);
    if (request.method === 'POST' && pathname.startsWith('/auth/v1/')) sent.push([pathname.slice(9), JSON.parse(request.body || '{}').gotrue_meta_security?.captcha_token]);
    if (pathname === '/auth/v1/recover') return { status: 200, body: {} };
    return handle(request);
  };
  const device = await openDevice(server);
  await device.context.route('https://challenges.cloudflare.com/**', (route) => (answer
    ? route.fulfill({ contentType: 'text/javascript', body: script(answer) }) : route.abort()));
  return { device, page: await device.newTab(), sent };
}

test('sign-in and password reset each carry an answer of their own', async () => {
  const { device, page, sent } = await open("o.callback('answer ' + ++n)");
  await page.fill('#auth-email', 'alice@example.test');
  await page.click('#btn-forgot-password');
  await page.click('#forgot-send');
  await until(async () => /Check your email/.test(await textOf(page, '#forgot-sent')), 'the reset');
  await clickIn(page, '#forgot-cancel');
  await submitLogin(page, 'alice@example.test');
  await ready(page);
  assert.deepEqual(sent.slice(0, 2), [['recover', 'answer 1'], ['token', 'answer 2']]);
  assert.equal(await page.evaluate(() => window.asked), 'site-key');
  assert.deepEqual(page.consoleErrors, [], 'the page allows the check to run');
  await device.close();
});

test('a check that fails or never loads says so, sends nothing and can be tried again', async () => {
  for (const answer of ["o['error-callback']('300010')", null]) {
    const { device, page, sent } = await open(answer);
    await submitLogin(page, 'alice@example.test');
    await until(async () => /not a robot did not work/.test(await textOf(page, '#auth-error')), 'the message');
    assert.deepEqual(sent, []);
    assert.equal(await page.isEnabled('#auth-submit'), true);
    assert.equal(await textOf(page, '#auth-submit'), 'Log in');
    await device.close();
  }
});

test('without a site key the page neither loads nor allows the check', () => {
  const plain = fs.readFileSync(path.join(ROOT, 'dist-check', 'index.html'), 'utf8');
  assert.doesNotMatch(plain, /challenges\.cloudflare\.com/);
  assert.match(fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'), /script-src[^;]*https:\/\/challenges\.cloudflare\.com/);
});
