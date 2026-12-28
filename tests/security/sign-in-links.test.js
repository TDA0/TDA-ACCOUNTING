// A link can sign someone in. It must never do so to another account without asking.
const { test, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDevice, login, ready, shutdown, submitLogin, textOf, until, visible, clickIn, ORIGIN } = require('../support/app');
const { FakeSupabase } = require('../support/fake-supabase');

let server, device, me, stranger;
beforeEach(async () => {
  server = new FakeSupabase();
  [me, stranger] = ['me@example.test', 'stranger@example.test'].map((email) => {
    const user = server.addUser(email);
    server.seed(user.id, { profile: { username: email } });
    return user;
  });
  device = await openDevice(server);
});
afterEach(() => device.close());
after(shutdown);

const linkFor = (user, type = 'magiclink') => {
  const s = server.session(user);
  return `${ORIGIN}/#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=3600&refresh_token=${s.refresh_token}&token_type=bearer&type=${type}`;
};
async function follow(page, url){ await page.goto('about:blank'); await page.goto(url); }
const account = (page) => textOf(page, '#profile-info');
const asked = (page) => until(() => visible(page, 'modal-confirm'), 'the question');

test("a stranger's link asks first, and refusing keeps the own account", async () => {
  const page = await login(device, me.email);
  await follow(page, linkFor(stranger));
  await asked(page);
  assert.match(await textOf(page, '#confirm-msg'), /opens the account stranger@example\.test, not yours/);
  assert.doesNotMatch(page.url(), /token/, 'the session has left the address');
  await clickIn(page, '#confirm-cancel');
  await ready(page);
  assert.match(await account(page), /me@example\.test/);
});

test('signed out, a link also says whose account it opens', async () => {
  const page = await device.newTab();
  await follow(page, linkFor(stranger, 'signup'));
  await asked(page);
  await clickIn(page, '#confirm-cancel');
  await until(() => visible(page, 'auth-screen'), 'the sign-in page');
  await follow(page, linkFor(me, 'signup'));
  await asked(page);
  await clickIn(page, '#confirm-ok');
  await ready(page);
  assert.match(await account(page), /me@example\.test/);
});

test('a reset link opens the window for a new password, without asking for the old one', async () => {
  const page = await login(device, me.email);
  await follow(page, linkFor(me, 'recovery'));
  await until(() => visible(page, 'modal-change-password'), 'the password window');
  assert.equal(await visible(page, 'modal-confirm'), false, 'the own account needs no question');
  assert.equal(await visible(page, 'change-password-current-field'), false);
});

test('a link that is forged or no longer valid changes nothing', async () => {
  const page = await login(device, me.email);
  await follow(page, `${ORIGIN}/#access_token=a.b.c&refresh_token=x&expires_in=3600&token_type=bearer&type=recovery`);
  await ready(page);
  assert.match(await account(page), /me@example\.test/);
  assert.equal(await visible(page, 'modal-change-password'), false);
});

test('an email link that was used already, or is too old, says so', async () => {
  const page = await device.newTab();
  await follow(page, `${ORIGIN}/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`);
  await until(async () => /This link no longer works/.test(await textOf(page, '#toast')), 'the message');
  assert.equal(await visible(page, 'auth-screen'), true);
  assert.doesNotMatch(page.url(), /error/);
});

const viewAs = (page) => {
  const s = server.session(me);
  return page.evaluate((flag) => sessionStorage.setItem('tda_impersonation', JSON.stringify(flag)),
    { access_token: s.access_token, refresh_token: s.refresh_token, targetId: stranger.id, targetEmail: stranger.email });
};
test('"Log in as user" goes through without a question, and signing out there forgets the admin', async () => {
  const page = await login(device, me.email);
  await viewAs(page);
  await follow(page, linkFor(stranger));
  await ready(page);
  assert.match(await account(page), /stranger@example\.test/);
  assert.equal(await visible(page, 'imp-banner'), true);
  const signOut = page.waitForRequest((r) => r.url().includes('/auth/v1/logout'));
  const reloaded = page.waitForEvent('load'); // signing out opens a fresh page
  await clickIn(page, '#btn-signout');
  assert.match((await signOut).url(), /scope=local/, 'the user stays signed in on their own devices');
  await reloaded;
  await until(() => visible(page, 'auth-screen'), 'the sign-in page');
  await until(() => page.evaluate(() => sessionStorage.getItem('tda_impersonation') === null), 'the admin session to be gone');
  await submitLogin(page, stranger.email);
  await ready(page);
  assert.equal(await visible(page, 'imp-banner'), false);
});
