# Working on TDA Accounting

How to run, change and publish the app. Paths are from the top folder of the project.

## Run it

Needs Node 22 or newer.

```
npm ci
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the site locally and reloads on change |
| `npm run build` | Builds the site into `dist/` |
| `npm run preview` | Serves the built site |
| `npm run lint` | Checks the code |
| `npm test` | Builds, then runs every test in a browser (first time: `npx playwright install chromium`) |

The code holds no database address, so `npm run dev` works on your device only, without accounts. To use accounts, [set up your own database](OWN-DATABASE.md) and put its address in `.env.local`.

## Publishing

**A push to `main` publishes the live site.** GitHub Actions installs, lints, builds and uploads `dist/` (`.github/workflows/static.yml`). Work on a branch and open a pull request: `checks.yml` runs the tests on it.

The live site's database address and publishable key are the repository secrets `SUPABASE_URL` and `SUPABASE_KEY` (Settings > Secrets and variables > Actions > Secrets). Publishing stops if they are missing. Copies of the repository do not get them. The published site uses its database only on its own address.

## Where things are

```
index.html            page shell; pulls in the HTML files below
public/               web manifest and app icons (made by `npm run icons`)
src/
  main.js, app.js     start-up order, loading the account's data
  state.js            the data every page shares
  config.js           database connection, contact addresses
  pages/<page>/       one folder per page: its HTML and its code
  layout/             menu, header, footer and its windows, phone bar
  notifications/      reminders, notifications, updates
  components/         dialogs, confirmations, messages, charts, movement, password toggle
  domain/             the rules: balances, bill periods, budgets, exchange rates, statistics
  services/           storage and sync, sign-in checks, records, recurring payments
  backup/             CSV, Excel, full backup, restore
  i18n/               languages
  icons/              icons and logo
  utils/              formatting, safe output, amount fields
  styles/             tokens.css and base.css, then:
    components/       one file per element: buttons, cards, tables, dialogs
    layout/           page frame, menu, bottom bar, footer
    pages/            styles used by one page
    report/           the A4 report: on screen, on paper and in the PDF
supabase/           server function and database changes
tests/                see tests/README.md
```

`index.html` stays short: a page's HTML belongs in its folder under `src/pages/`. Inside a page folder, each file covers one part of the page. `bills.js` is the list and `bill-form.js` the form, for example. `npm run lint` fails when a code file grows past 350 lines, or when `domain/`, `utils/` or `components/` imports from a page.

Every bar chart in the app is drawn by `renderBarChart` in `src/components/bar-chart.js`, so they all have the same scale, labels and keyboard use. The report has its own chart, because it is made for paper.

Birthdays (`src/domain/birthdays.js`) are one record per person. The calendar works out the date for each year, so nothing is written to the days. The user's own birthday always has the id `me`.

On Categories, `src/domain/category-use.js` counts what each category holds, and the colours follow this month's totals, as on Overview. `category-view.js` draws the page and `category-icons.js` picks each picture from words in the category's name; a name it does not know shows its first letter.

A bill payment is one expense entry per currency it was paid in, all with the same `billId` and `billPeriod`. Marking the bill unpaid removes them all. A bill can be paid ahead, for a period still to come; the entry is then dated the day it was paid. The sums are in `src/domain/bill-payment.js`. A bill's `createdAt` is the date it starts on, chosen in the form; it can be in the future.

On Budgets, `budget-view.js` draws what is shown and `budgets.js` holds the forms and buttons. The figures of the top card and the amount left per day come from `src/domain/budget-status.js`. The tiles are sorted by how much of their limit is used; a tile whose place changes glides there.

Holidays (`src/domain/holidays.js`) are names in a day's own `holidays` list, separate from its note. Days saved before 2026-12-27 kept the names in the note, joined with " & "; always read a day through `holidayNames` and `dayNote`, and build it with `makeDay`, so both kinds work.

Movement lives in `src/components/motion.js` (pages, cards that are scrolled to, charts, deleted rows), beside it `counting.js` (figures that count to their amount), `new-rows.js` (a row just added glows), `glide.js` (a row that changes place glides), `steady-cards.js` (a card that gets other content grows or shrinks to its new height, on every page and in every window, so no page has to do it) and `swipe.js` (turning months), and in `src/styles/components/movement.css` (opening, closing, pressing). It must end where the page looks right without it, stay off when the device asks for less motion, and never touch the report, because the PDF is a picture of the page. `src/layout/page-history.js` keeps the open page in the address, for Back and refresh.

On Overview, a card that opens when pressed is a `details.ov-collapsible` with a Show / Hide button in its title row. The Reminders, Bills and Budgets cards share their title row (`.ov-head`) and what they show when empty (`src/pages/overview/card-empty.js`); their styles are in `src/styles/pages/overview-cards.css`.

Everything on Overview that comes from outside rechecks itself through `keepFresh` in `src/services/keep-fresh.js`: while the page is open, when it is looked at again, and sooner after a failure. Fuel prices (`fuel-sources.js` reads the pages, `fuel-prices.js` decides) come from IPT first, whose page the browser may read directly, and are saved by themselves. A price list only replaces what is saved when it is as new by its own date, and typed prices stay until a newer list is out.

The cryptocurrency prices (`crypto-prices.js`) come from Coinbase in one request, and are used by the boxes (`crypto-rates.js`) and the calculator (`crypto-calculator.js`). LBP always follows the user's own rate. A coin or currency for the calculator only goes in `MORE_COINS` or `MONEY`. To show another coin in a box, add it to `COINS`, with an icon in `src/icons/icons.js`; keep the number of coins a multiple of six so the rows stay even.

The line in the balance card (`balance-line.js`) goes back from today's balance through `src/domain/daily-balances.js`, so it always ends at the figure beside it. Below 1200px the page is one column, with a bar that jumps between its parts (`src/components/jump-bar.js`, also on Statistics and Admin). Lists that can grow long show their first rows through `showFirst` in `src/components/show-all.js`. The rows of a list marked `cascade` arrive one after the other.

On Statistics, `period.js` reads the period from the fields at the top and gives the one before it; the arrows, a swipe on the green card and the fields all go through it. `summary.js` draws the green card, `breakdown.js` the two rings with one list for both currencies, and `insights.js` the facts. USD and LBP always stand beside each other as entered and are never added together. Hidden cards of an empty period have the class `stats-filled`. The calendar of totals (`calendar-overview.js`) opens a day, month or year in place: `calendar-detail.js` draws the details, put right after the pressed cell, and the dense grid moves them below the whole row.

The look on Settings is `light`, `dark`, `auto` (follows the device) or `time` (dark between two times), kept per device under `tda_theme`, with the times under `tda_dark_hours` (`19:00-07:00` until they are changed). `index.html` reads it before the first paint and `src/layout/display-settings.js` afterwards, so change both together. A backup holds what was chosen, and a restore only fills it in on a device where nothing was chosen (`displayToRestore`). A backup file can be chosen or dropped on the Restore box; both go through the same reading and preview (`src/backup/restore.js`).

On Accounts, each account is a card (`account-tile.js`) that opens when pressed. The cards are kept and updated when the page is drawn again, so an open one, or a form being filled in, is left alone. Its line comes from `accountBalances` in `src/domain/daily-balances.js`, and the shares in the green card from `src/domain/account-activity.js`. USD and LBP are never added together there.

On Entries, `list-filters.js` reads what is chosen above the list, `find-entries.js` finds and sorts, `month-list.js` draws the months and days, and `entry-row.js` draws one entry and the details that open below it. `entries.js` puts them together. While the list changes, the rows that stay glide to their new place (`src/components/list-moves.js`). The words searched for are marked without touching the text (`found-words.js`), so translation keeps working. A key press in the search draws the whole list again, so keep that path light: no `toLocaleDateString` per row.

New entry and Quick Add share their green card, amount and account buttons (`src/styles/components/money-form.css`, `src/components/amount-box.js`, `choice-buttons.js`). The buttons stand in the place of a `<select>`, which is out of sight but still holds the value: change the select, then call `showEntry()` (`src/pages/entry/entry-summary.js`), which draws the buttons, the balance after the entry and the summary from the form. Only accounts in the chosen currency are shown.

On the Calendar page, `calendar.js` holds the month or year shown and draws the card; `day-marks.js` decides what a day shows, `year-view.js` the twelve small months, `legend.js` the activities that can be shown alone, `coming-up.js` the next 60 days and `activity-figures.js` the figures. After a change to the days, call `renderActivityCalendar` and `renderActivityStats`: days that changed are marked by themselves. Its styles are `calendar-month.css`, `calendar-year.css` and `calendar-cards.css`; the calendar of totals on Statistics has `statistics-calendar.css` and borrows the green band.

The Recurring page takes its dates from `src/domain/recurring-dates.js` and its sums from `recurring-plan.js`, which never convert one currency into the other. What is overdue but waits, for money or an account, counts as today. The list is drawn again after every change; rows that only change place glide there through `src/components/glide.js`.

The Bills page is drawn from one list, `billSchedule` in `src/domain/bill-schedule.js`: each bill with its status (overdue, soon, open, paid, waiting) and the days until it is due. The green card (`bills-summary.js`), the groups (`bills.js`, one row in `bill-row.js`) and the calendar beside them (`due-calendar.js`, with the year in `due-year.js`) all read this file. The calendar takes its days from `billsDueIn`: a period that ended without a payment is `missed`, shown as "Not marked paid", and never counted as left to pay. Daily bills are not in it. USD and LBP are added up apart. When a list is drawn again, `glide` in `src/components/glide.js` moves its rows (`data-glide`) from their old places to the new ones.

On the Admin page, a row of the list is drawn by `user-row.js`, its menu by `row-menu.js`, and the green card by `user-figures.js`. Profile photos come after the list, only for the accounts on the screen (`user-photos.js`, action `user_photos`); without one the circle shows a letter. When someone comes online only `admShowOnline` runs, so an open menu stays open. The window of one account has three parts (`data-part` in `admin-dialogs.html`); a new action is a row in one of them. Admin actions go through `adminCall`, which also writes them in the activity log.

The Profile page is one green card (user ID, photo, name, current job, balance), the jobs, and two cards side by side: what the account holds and what can be done with it. The photo itself is the button that changes it. The jobs are a line through time (`jobs.js`), each with a bar that compares how long it lasted with the longest one. Its styles are in `src/styles/pages/profile.css`.

Two-step sign-in has a window that sets it up in three parts (`src/pages/profile/second-step.js`) and a screen that asks for the code after the password (`src/pages/auth/code-screen.js`). Both use the six boxes of `src/components/code-boxes.js`: one real field lies over them, so pasting, a phone's own suggestion and screen readers work. The setup key is taken off the page as soon as it is not needed. The sixth digit goes on by itself, except when turning two-step sign-in off. Their styles are in `src/styles/pages/second-step.css`. When an admin's pause ends while the page is open, the regular check in `ban-watch.js` puts the same screen over the page and gives the page back as it was.

The PIN that opens the app is kept per account and per device in `localStorage` (`src/services/pin.js`), as a salted hash that never leaves the device, and is left out of backups. The username is kept beside it, because the lock screen shows it before the profile is loaded; the email is never shown there. The lock screen (`src/pages/auth/lock-screen.js`) comes before `enterApp`, so no data is loaded behind it, and `src/services/auto-lock.js` puts it over the open page after the chosen time; the page below stays as it was. A sign-in with the password does not ask for the PIN. Five wrong tries start a wait that grows and survives a reload. Forgetting it means signing out, which removes the PIN together with the session. It is a lock on the screen, not encryption: it does not protect against someone who can open the browser's own tools. It needs https or localhost.

On the report page, `report-controls.js` holds the settings and `report-summary.js` draws the green card that says what the report will have. When a part is added to or taken out of the report in `report.js`, change `partsOfReport` too; a test compares the two. "Print this PDF" prints the finished pages of the preview, and the plain Print button lets the browser lay out the report. The full-screen view (`page-viewer.js`, with its sums in `zoom.js`) shows the A4 sheet the PDF is drawn from, not its picture, so text stays sharp at any zoom. A transfer's fee is listed right under its transfer (`feesAfterTransfers`), and still counts as an expense.

Loading is always shown by the same gold coin (`src/components/loading.js`, `src/styles/components/loading.css`). A button that waits uses `waitOn(button, words)`, a line of text gets `data-tone="busy"`, and an empty part of the page gets `loadingHtml()`. While a signed-in account's data loads, the coin covers the whole screen; `index.html` opens it before the first paint and `finishOpening` always takes it away, also when loading fails. The build writes the styles of the coin into the page and puts the stylesheet's link after it (`coinFirst` in `vite.config.js`), so the coin is there before anything else has arrived; until then only the coin may show (`first-paint.css`). When the PIN or a code is asked, the question opens below the coin first and `fadeOpening` uncovers it; a screen that makes way for the coin goes through `leaveScreen`, so no empty page shows in between. A wait shorter than 120 ms shows nothing.

`src/styles/index.css` lists the style files in the order they apply.

Three tags are expanded at build time: `<!-- include src/pages/bills/bills.html -->`, `<svg data-icon="bills"></svg>` and `<svg data-logo></svg>`.

The logo is drawn once, in `src/icons/logo.js`. The faces of the loading coin come from there too. After changing it, run `npm run icons` and commit the files it writes to `public/` and `src/icons/`.

## Rules to keep

- **Saved data on screen** goes through `escapeHtml` (text and attributes), `safeDataUrl` (photos, receipts) or `safeColor` (colours). Amounts go through `fmtUSD` and `fmtLBP`.
- **A new saved list** must be added to `syncedDocs`, so changes from another device are merged. When loading fails, call `markLoadFailed`; never reset the data. When saving fails, call `saveFailed`.
- **What a form accepts** is decided in `utils/input-limits.js`: amounts of at most 13 whole digits and 2 decimals, rates from 1 to 100 million, years 1900 to 2100. Give every text field a `maxlength`.
- **An error shown to people** goes through `plainError` in `services/plain-error.js`, never `e.message`.
- **A form that adds a record** uses `addRecord` and `onPress` from `services/add-record.js`, so a retry or a double press never stores it twice.
- **Exchange rates** are stored on each entry. Changing today's rate never changes past entries.
- **A new outside service** must be added to `OUTSIDE_SERVICES` in `vite.config.js`; the browser blocks every other address.
- **Notifications** are read only through the `my_notifications()` database function.

## Languages

The fee of a transfer is an expense entry of its own, with the transfer's id and `-fee` at the end. Save and remove the two together, through `src/services/save-transfer.js` and `withoutEntry` in `src/domain/transfer-fee.js`. Category lists in forms go through `src/components/category-options.js`, so an item keeps a category that was deleted.

Pages are written in English. `src/i18n/ar.js` and `fr.js` map each English phrase to its translation, with `{}` for a changing part. When you change or add text, add it to both files; `tests/languages.test.js` lists anything left in English. Text the user typed is never translated: mark it `translate="no"`, or `data-saved` for names that may be one of the defaults, such as a category.

The Rules and terms (`src/layout/rules.html`) describe what the app really does with people's data. When that changes, such as a new outside service, change them too, with the date at the top. Their translations are in `about-ar.js` and `about-fr.js`.

Contact support and Report a bug are one window (`src/layout/contact-window.js`). It writes the message and opens the person's own email app or WhatsApp with it; nothing is sent by the site. The addresses, the number and the version shown to people are in `src/config.js`. The words of the message stay in English in every language, for whoever answers it.

## Database

Accounts and sync use Supabase. The live address and publishable key are filled in while publishing, never written in the code. Every visitor's browser still receives them, so they are not secrets: the row-level rules are what keeps each account's data private. The `admin-actions` server function is in `supabase/functions/admin-actions`; publishing the site does not deploy it. Its permanent admins come from the `ADMIN_EMAILS` secret in Supabase. `supabase/setup.sql` creates the tables and rules for a new project; the live project was set up before that file existed, so never run it there.
