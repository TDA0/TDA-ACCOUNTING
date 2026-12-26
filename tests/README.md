# Tests

`npm ci` once, then `npm test`. Needs Node 22 and Playwright's Chromium (`npx playwright install chromium`).

`data-safety.test.js` opens the real `index.html` in a browser and checks that saved records are never lost or mixed:
a failed load, a change of user in the same tab, and two devices changing the same data.

`money-figures.test.js` checks balances, opening balances, exchange rates, bill payments and recurring rules, using data kept in the browser.
`money-saving.test.js` checks that the same records reach the database correctly, also with two devices or a failed save.

`security/` checks that saved text can never run as code and that emails are not shared between users.

Every request is answered inside the test process. The data-safety database is `support/fake-supabase.js` and the security tests have their own stand-in, so the live one is never contacted.

To run the tests against another copy of the page: `INDEX_HTML=/path/to/index.html npm test`.
