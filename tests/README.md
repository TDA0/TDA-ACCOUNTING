# Tests

`npm ci` once, then `npm test`. Needs Node 22 and Playwright's Chromium (`npx playwright install chromium`).
`npm test` builds the site first. To run one file again without building: `node --test tests/pages.test.js`.

| File | What it checks |
| --- | --- |
| `pages.test.js` | Every page on phone, tablet and computer in three languages: opens, fits, labels, clean console |
| `contact.test.js` | Contact support and Report a bug: the email, WhatsApp and copied message, device details, help before signing in, nothing left for the next person |
| `languages.test.js` | Nothing stays in English in Arabic, and languages never change saved data |
| `greeting.test.js` | The Overview greeting suits the time and language, and shows the username as plain text |
| `categories-page.test.js` | The Categories page: the month's shares, details, renaming while other data arrives, adding a deleted name back, its entries, movement |
| `fresh-prices.test.js` | Prices on Overview recheck by themselves: fuel from IPT, saved unasked, older lists, typed prices, a page left open, failures |
| `daily-quote.test.js` | One quote a day on Overview, the same all day, changing overnight, in three languages |
| `charts.test.js` | Bar charts: a name under every group, bars to scale, no bar without money, even period buttons |
| `statistics-currencies.test.js` | Statistics in USD and LBP together: every figure as entered, nothing converted, one currency empty |
| `files.test.js` | PDF report, Excel, CSV and full backup downloads |
| `report-page.test.js` | The report page: periods, the parts it promises, widths, old settings, turning pages, printing what the preview shows, transfer fees |
| `settings-page.test.js` | The Settings page: the rate and its examples, the look, language, reminders, backup counts, dropping a file |
| `page-viewer.test.js` | A page of the PDF on the whole screen: pinching, dragging, double tap, buttons, turning pages, sharpness, Back |
| `overview-page.test.js` | Overview: the line of 30 days, the jump bar, long lists, categories, crypto prices, the crypto calculator |
| `overview-cards.test.js` | Overview cards that open when pressed, and the Reminders, Bills and Budgets cards, empty and filled |
| `backup.test.js` | Full backup and restore: everything comes back, older files, nothing counted twice, failed settings, all Excel sheets |
| `data-safety.test.js` | Saved records are never lost or mixed: failed load, change of user, two devices |
| `adding-records.test.js` | Every Add form stores a record exactly once: failed save and retry, lost reply, double press |
| `money-figures.test.js` | Balances, each account on reports as it was then, opening balances, exchange rates, bill payments, recurring rules |
| `account-linking.test.js` | Linking entries to accounts: preview, undo, failed save, two devices, and the account a new entry gets |
| `starting-accounts.test.js` | Everyone has a USD and an LBP cash account, once, every new money form starts with them, and none records money without an account |
| `enough-money.test.js` | An account never pays more than it holds: every form, bills, recurring payments that wait, correcting old entries, credit cards |
| `quick-add.test.js` | Quick add: salary, transfers and exchanges are saved like in the full form, and every type fits a phone |
| `entries-page.test.js` | Entries: types, periods, chips, search in any language, months and days, opening an entry, rows that glide |
| `entry-page.test.js` | New entry: buttons for account, currency and category, the live summary, swapping a transfer, receipts, what stays filled in, large amounts |
| `search-totals.test.js` | Totals of a search on Entries: by month, by year and overall, both currencies, transfers apart, every match counted |
| `calendar-totals.test.js` | Calendar totals on Statistics: income and expenses apart by day, month and year, small amounts, transfers, fit on a phone |
| `bills.test.js` | Paying a bill in USD, LBP or both, paying ahead, undoing it, a failed save, and bills that start on a chosen date |
| `recurring-page.test.js` | Recurring page: the next 30 days, parts of the list, rows that open, average month, dates under the form, empty page |
| `admin-page.test.js` | Admin page: figures, list, who is online, menus, chosen accounts, the window of one account and its actions, layout in all languages |
| `holidays.test.js` | Holidays by name on top of a day, days saved the old way, several on one day, adding, editing, clearing, print |
| `birthdays.test.js` | Birthdays: on the calendar every year, turned off, deleted, the user's own day, reminders, two devices, backup, the count on reports |
| `job-time.test.js` | Jobs on Profile: time in each job, title changes, data saved before, two devices, backup, the time in the job on reports |
| `failed-changes.test.js` | A change that could not be saved is taken back on the page, and the form keeps what was typed |
| `everyday-use.test.js` | Recurring rules, a page left open overnight, damaged backups, receipts, bill counts |
| `typing-and-dates.test.js` | Amounts typed on any keypad, recurring dates that move, midnight while editing, pictures with see-through parts, more failed saves |
| `same-figures.test.js` | The same figure and words on every page that shows them, one name for entries in each language, and an account that loads in one round |
| `movement.test.js` | Back, refresh and the address, long lists, pulling a dialog closed, and movement that ends where it should or stays off |
| `effects.test.js` | Figures that count to the exact amount, the saved check mark, the glow of a new row, swiping months, and save buttons that stay in reach |
| `money-saving.test.js` | The same records reach the database correctly, also with a failed save |
| `own-database.test.js` | A copy of the code or of the published site has no database, and still works on one device |
| `bad-input.test.js` | What no form may save: huge amounts, mistyped years, half-typed dates, senseless rates, thousands of past entries |
| `security/` | Saved text never runs as code, and emails are not shared between users |

Every request is answered inside the test process, so the live database is never contacted. `support/fake-supabase.js` is the
database for most tests; the security tests have their own stand-in and use a second build in `dist-test/`. Both test builds have a made-up database address.
`support/sample-data.js` is a made-up ledger.

To test another build: `SITE_DIR=/path/to/dist node --test tests/pages.test.js`.
