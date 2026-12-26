# TDA Accounting

Daily spending and income in USD and LBP: entries, accounts, budgets, bills, recurring payments, a calendar, statistics and printable A4 reports. In English, Arabic and French, on phone, tablet and computer.

Live site: https://tda0.github.io/TDA-ACCOUNTING/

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

`npm run dev` talks to the live database unless you set your own project: copy `.env.example` to `.env.local`. Leave both values empty to work on your device only.

## Publishing

**A push to `main` publishes the live site.** GitHub Actions installs, lints, builds and uploads `dist/` (`.github/workflows/static.yml`). Work on a branch and open a pull request: `checks.yml` runs the tests on it.

## Where things are

```
index.html            page shell; pulls in the HTML files below
public/               web manifest and app icons (made by `npm run icons`)
src/
  main.js, app.js     start-up order, loading the account's data
  state.js            the data every page shares
  config.js           Supabase address, contact addresses
  pages/<page>/       one folder per page: its HTML and its code
  layout/             menu, header, footer, phone bar
  notifications/      reminders, notifications, updates
  components/         dialogs, confirmations, messages, charts
  domain/             balances, exchange rates, statistics (no page code)
  services/           storage and sync, sign-in checks, records
  backup/             CSV, Excel, full backup, restore
  i18n/               languages
  icons/, styles/     icons and logo; design tokens, components, page styles, report print styles
supabase/           server function and database changes
tests/                see tests/README.md
```

Three tags are expanded at build time: `<!-- include src/pages/bills/bills.html -->`, `<svg data-icon="bills"></svg>` and `<svg data-logo></svg>`.

The logo is drawn once, in `src/icons/logo.js`. After changing it, run `npm run icons` and commit the files it writes to `public/`.

## Rules to keep

- **Saved data on screen** goes through `escapeHtml` (text and attributes), `safeDataUrl` (photos, receipts) or `safeColor` (colours). Amounts go through `fmtUSD` and `fmtLBP`.
- **A new saved list** must be added to `syncedDocs`, so changes from another device are merged. When loading fails, call `markLoadFailed`; never reset the data. When saving fails, call `saveFailed`.
- **A form that adds a record** uses `addRecord` and `onPress` from `services/add-record.js`, so a retry or a double press never stores it twice.
- **Exchange rates** are stored on each entry. Changing today's rate never changes past entries.
- **Notifications** are read only through the `my_notifications()` database function.

## Languages

Pages are written in English. `src/i18n/ar.js` and `fr.js` map each English phrase to its translation, with `{}` for a changing part. When you change or add text, add it to both files; `tests/languages.test.js` lists anything left in English. Text the user typed is never translated: mark it `translate="no"`, or `data-saved` for names that may be one of the defaults, such as a category.

## Database

Accounts and sync use Supabase. The publishable key in `src/config.js` is public by design; row-level rules decide what each account can read. The `admin-actions` server function is in `supabase/functions/admin-actions`; publishing the site does not deploy it. Its permanent admins come from the `ADMIN_EMAILS` secret in Supabase. The original table setup lives only in the Supabase project.
