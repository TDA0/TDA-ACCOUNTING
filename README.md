![TDA Accounting: spending and income in US dollars and Lebanese pounds, on a computer and a phone](docs/images/cover.png)

[![Open the app](https://img.shields.io/badge/Open_the_app-f5b82e?style=for-the-badge)](https://tda0.github.io/TDA-ACCOUNTING/)
[![Publish site](https://github.com/TDA0/TDA-ACCOUNTING/actions/workflows/static.yml/badge.svg)](https://github.com/TDA0/TDA-ACCOUNTING/actions/workflows/static.yml)

TDA Accounting keeps your daily money in one place, for people who earn and spend in both USD and LBP. It runs in the browser on phone, tablet and computer. Use it on one device without an account, or sign in to sync your devices.

**New in December 2026:** every page has a new design, and statistics show dollars and pounds side by side.

## See it in action

[![A tour of the app: adding an expense, spending by month, budgets, three languages and reports](docs/video/preview.gif)](https://tda0.github.io/TDA-ACCOUNTING/video/TDA-Accounting-video.mp4)

| Watch or read | |
| --- | --- |
| **Video with sound** | [Watch it](https://tda0.github.io/TDA-ACCOUNTING/video/TDA-Accounting-video.mp4) (36 seconds) |
| **PDF** | [Read it here](docs/TDA-Accounting-presentation.pdf) (9 pages) |
| **PowerPoint** | [Download it](https://github.com/TDA0/TDA-ACCOUNTING/raw/main/docs/TDA-Accounting-presentation.pptx) (9 slides) |

## What you can do

**Your money**

- **Record it in seconds:** expenses, income, salary, transfers and exchanges with their fees, with a photo or PDF of the receipt
- **Keep each day's rate:** every entry stores its own exchange rate, so changing today's rate never changes the past
- **Follow every account:** cash and bank balances in USD and LBP, each with its trend for the last 30 days
- **Stay on budget:** monthly limits by category, with what is left per day and a reminder when one runs high
- **Never miss a bill:** due dates, recurring payments and reminders
- **See where it goes:** statistics by day, month, year or any range, in both currencies

**Your day**

- **Check today's prices:** the live dollar rate, gold and fuel, with a converter and a calculator
- **Plan on the calendar:** work, gym, days off, holidays and birthdays

**Your data**

- **Take it with you:** printable A4 reports, PDF, Excel, CSV and a full backup you can restore
- **Choose the look:** light, dark, the same as your device, or by the time of day

![Budgets with the amount left, statistics in both currencies, accounts with their trends, and the calendar](docs/images/features.png)

## In your language

The whole app works in English, Arabic and French, with a right-to-left layout for Arabic.

![The same Overview page in English, Arabic and French](docs/images/languages.png)

## Built with

JavaScript, Vite and Supabase, with automated browser tests in Playwright. Publishing runs on GitHub Actions.

## Run it yourself

Needs Node 22 or newer.

```
npm ci
npm run dev
```

A copy of this code has no database. It works right away on one device, without accounts. For accounts and sync between devices, [set up your own database](docs/OWN-DATABASE.md).

**Changing the code?** Read the [development guide](docs/DEVELOPMENT.md) first. It covers the commands, folders, rules to keep, translations, database and publishing.

---

Made by [TDA](https://github.com/TDA0) · [YouTube](https://www.youtube.com/@TDA0)

<sub>The pictures show sample data.</sub>
