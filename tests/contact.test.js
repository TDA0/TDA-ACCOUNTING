'use strict';
// Contact support and Report a bug: what is written reaches the email app, WhatsApp
// or the clipboard whole, and never the next person on this device.

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./support/fake-supabase');
const { openDevice, openSample, login, shutdown, visible, clickIn, textOf, until, submitLogin, ready, ORIGIN } = require('./support/app');
const layoutProblems = require('./support/layout-check');

after(shutdown);

// Follows the two links up to the point where another app would open.
const watchLinks = (page) => page.evaluate(() => {
  window.handedOver = [];
  document.addEventListener('click', (ev) => {
    const link = ev.target.closest('#contact-send, #contact-whatsapp');
    if (link && !ev.defaultPrevented) { window.handedOver.push(link.href); ev.preventDefault(); }
  });
});
const handedOver = async (page) => {
  const [address] = await page.evaluate(() => window.handedOver.splice(0));
  return address && new URL(address);
};

test('a bug report says what happened, where, and on what device', async () => {
  const { device, page } = await openSample();
  await watchLinks(page);
  await clickIn(page, '.tab-btn[data-tab="budgets"]');
  await page.click('#btn-footer-bug');
  assert.equal(await page.inputValue('#contact-page'), 'Budgets');
  assert.equal(await visible(page, 'contact-answers'), false);
  const words = 'It said 50% & "late"\nثم توقف + 1';
  await page.fill('#contact-message', words);
  await page.fill('#contact-email', 'me@example.com');
  await page.click('#contact-send');
  const mail = await handedOver(page);
  assert.equal(mail.protocol + mail.pathname, 'mailto:tdaspprt@gmail.com');
  // Mail apps read + as itself, so spaces must not be written that way.
  assert.doesNotMatch(mail.search, /\+/);
  const body = mail.searchParams.get('body').replaceAll('\r\n', '\n');
  assert.ok(body.startsWith(words + '\n\nPage: Budgets\nName: Test user\n'), body);
  assert.match(body, /Reply to: me@example\.com/);
  assert.match(body, /Version: \d.* UTC\)\n/);
  assert.match(body, /No account, this device only/);
  await page.click('#contact-whatsapp');
  const chat = await handedOver(page);
  assert.equal(chat.origin + chat.pathname, 'https://wa.me/96181158126');
  assert.equal(chat.searchParams.get('text'), body);
  // Without the details only the page and the address stay.
  await page.click('#contact-details-on');
  await page.click('#contact-whatsapp');
  assert.equal((await handedOver(page)).searchParams.get('text'), words + '\n\nPage: Budgets\nName: Test user\nReply to: me@example.com');
  assert.deepEqual([...page.problems, ...page.consoleErrors], []);
  await device.close();
});

test('an empty message or a wrong address goes nowhere and says why at the field', async () => {
  const { device, page } = await openSample();
  await watchLinks(page);
  await page.click('#btn-footer-support');
  for (const button of ['#contact-send', '#contact-whatsapp', '#contact-copy']) {
    await page.click(button);
    assert.equal(await textOf(page, '#contact-message-error'), 'Write a message first');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'contact-message');
  }
  await page.fill('#contact-message', 'Hello');
  assert.equal(await textOf(page, '#contact-message-error'), '');
  await page.fill('#contact-email', 'not an address');
  await page.click('#contact-send');
  assert.equal(await textOf(page, '#contact-email-error'), 'Check this email address');
  assert.equal(await handedOver(page), undefined);
  await device.close();
});

test('the message can be copied, and closing the window keeps it', async () => {
  const { device, page } = await openSample();
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; } } }); });
  await page.click('#btn-footer-support');
  await page.fill('#contact-message', 'A question');
  await page.click('#contact-copy');
  await until(async () => (await textOf(page, '#toast')).includes('Message copied'), 'the message');
  assert.match(await page.evaluate(() => window.copied), /^A question\n\nName: Test user\nPage: New entry\n/);
  await page.keyboard.press('Escape');
  await page.click('#btn-footer-bug');
  assert.equal(await page.inputValue('#contact-message'), '');
  await page.keyboard.press('Escape');
  await page.click('#btn-footer-support');
  assert.equal(await page.inputValue('#contact-message'), 'A question');
  await device.close();
});

test('help is there before signing in', async () => {
  const device = await openDevice({ handle: async () => ({ status: 500, body: {} }) }, { motion: false });
  const page = await device.newTab();
  await page.click('#auth-help');
  assert.equal(await visible(page, 'contact-answers'), true);
  await page.locator('#contact-answers summary').first().click();
  await page.locator('#contact-answers .rule__text').first().waitFor({ state: 'visible' });
  assert.match(await textOf(page, '#contact-details-text'), /^Page: Sign-in page\n/);
  await page.keyboard.press('Escape');
  assert.equal(await visible(page, 'auth-screen'), true);
  await device.close();
});

test('the next person on this device finds nothing of the last one', async () => {
  const server = new FakeSupabase();
  server.addUser('one@example.com');
  server.addUser('two@example.com');
  const device = await openDevice(server, { motion: false });
  const page = await login(device, 'one@example.com');
  await clickIn(page, '#btn-footer-support');
  assert.equal(await page.inputValue('#contact-email'), 'one@example.com');
  await page.fill('#contact-message', 'My private question');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.sameTab = true; });
  await clickIn(page, '#btn-signout');
  await until(() => visible(page, 'auth-screen'), 'the sign-in page');
  await page.click('#auth-help');
  assert.deepEqual([await page.inputValue('#contact-message'), await page.inputValue('#contact-email')], ['', '']);
  await page.keyboard.press('Escape');
  await submitLogin(page, 'two@example.com');
  await ready(page);
  await clickIn(page, '#btn-footer-support');
  assert.deepEqual([await page.inputValue('#contact-message'), await page.inputValue('#contact-email')], ['', 'two@example.com']);
  await device.close();
});

test('Share the app copies the address where there is no share menu', async () => {
  const { device, page } = await openSample();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; } } });
  });
  await page.click('#btn-footer-about');
  await page.click('#about-share');
  await until(async () => (await textOf(page, '#toast')).includes('Link copied'), 'the message');
  assert.equal(await page.evaluate(() => window.copied), ORIGIN + '/');
  await device.close();
});

for (const lang of ['en', 'ar', 'fr']) {
  test(`both kinds fit every screen (${lang})`, async () => {
    const { device, page } = await openSample({ lang, viewport: { width: 320, height: 700 } });
    for (const width of [320, 390, 820, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const kind of ['support', 'bug']) {
        await clickIn(page, `#btn-footer-${kind}`);
        await clickIn(page, '#contact-send'); // with its message under the field
        await page.evaluate(() => document.querySelectorAll('#contact-answers .rule').forEach((answer) => { answer.open = true; }));
        assert.deepEqual(await page.evaluate(layoutProblems), [], `${kind} at ${width}px`);
        if (process.env.KEEP_FILES) {
          await page.evaluate(() => { document.querySelector('.modal-overlay.open .modal-box').style.maxHeight = 'none'; });
          await page.locator('#modal-contact .modal-box').screenshot({ path: `${process.env.KEEP_FILES}/${kind}-${lang}-${width}.png` });
          await page.evaluate(() => { document.querySelector('.modal-overlay.open .modal-box').style.maxHeight = ''; });
        }
        await clickIn(page, '#modal-contact-close');
      }
    }
    assert.deepEqual([...page.problems, ...page.consoleErrors], []);
    await device.close();
  });
}
