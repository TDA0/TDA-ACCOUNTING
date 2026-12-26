# Tests

`npm ci` once, then `npm test`. Needs Node 22 and Playwright's Chromium (`npx playwright install chromium`).

`data-safety.test.js` opens the real `index.html` in a browser and checks that saved records are never lost or mixed:
a failed load, a change of user in the same tab, and two devices changing the same data.

Every request is answered inside the test process. The database is `support/fake-supabase.js`, so the live one is never contacted.

To run the tests against another copy of the page: `INDEX_HTML=/path/to/index.html npm test`.
