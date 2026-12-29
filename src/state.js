import { icon } from './icons/icons.js';
/* Values that more than one part of the app reads and changes. */
export const state = {};

const DEFAULT_EXPENSE_CATS = ['Food','Transport','Rent','Utilities','Health','Shopping','Entertainment','Education','Other'];
const DEFAULT_INCOME_CATS = ['Freelance','Business','Gift','Investment','Other'];
export const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

state.entries = [];
state.EXPENSE_CATS = DEFAULT_EXPENSE_CATS.slice();
state.INCOME_CATS = DEFAULT_INCOME_CATS.slice();
state.accounts = [];
state.accountsLegacyMigrated = false;
state.startingCashAdded = false;
export const ACCOUNT_TYPES = [
  {value:'cash', label:'Cash'},
  {value:'bank', label:'Bank'},
  {value:'credit_card', label:'Credit card'},
  {value:'digital_wallet', label:'Digital wallet'},
  {value:'other', label:'Other'}
];
export const accountTypeLabel = (v) => (ACCOUNT_TYPES.find(t=>t.value===v) || ACCOUNT_TYPES[4]).label;
const ACCOUNT_ICONS = { cash:'cash', bank:'accounts', credit_card:'card', digital_wallet:'phone', other:'folder' };
export const accountTypeIcon = (v) => icon(ACCOUNT_ICONS[v] || ACCOUNT_ICONS.other);
// Budgets: one optional overall monthly cap (USD/LBP) plus any number of
// per-category monthly caps. Both are pure numbers per currency — actual
// spend against them is always computed fresh from real entries at
// render time (see domain/budget-status.js), never stored, so it can
// never drift out of sync with the ledger.
state.budgets = { overallUSD: 0, overallLBP: 0, categories: [] };
state.expandedBudgetId = null; // id of the budget row currently showing Edit/Delete/Close
state.currentType = 'expense';
state.editingId = null;
// Receipt attached to whichever entry is currently in the add/edit form.
// Shape: {name, type, size, dataUrl}. dataUrl is a base64 data: URL, so it
// rides along inside the entry object itself (same private-per-user
// key/value the rest of the ledger already uses) — no separate public
// file host is introduced. null means "no receipt for this entry".
state.currentReceipt = null;
export const MAX_RECEIPT_IMAGE_SOURCE_BYTES = 8 * 1024 * 1024; // 8MB — re-encoded/compressed before storing
export const MAX_RECEIPT_PDF_BYTES = 3 * 1024 * 1024; // 3MB — PDFs are stored as-is, can't be compressed client-side
export const RECEIPT_IMAGE_MAX_DIM = 1600; // longest edge, px, after downscaling
state.expandedEntryId = null; // id of the ledger row currently showing Edit/Delete/Close buttons
state.ovCurrency = 'USD';
export const ENTRIES_KEY = 'entries';
export const CATS_KEY = 'categories';
export const PROFILE_KEY = 'profile';
export const ACCOUNTS_KEY = 'accounts';
export const BUDGETS_KEY = 'budgets';
export const RECURRING_KEY = 'recurring';
export let myProfile = { username:'', avatar:'', notifyOptIn:false, jobTitle:'', jobTitleHistory:[] };
// Recurring transaction rules. Each rule looks like:
// { id, name, type:'expense'|'income', amount, currency, category,
//   accountId, frequency:'daily'|'weekly'|'monthly'|'yearly',
//   startDate, nextDate, endDate|null, active }
// Generating a due occurrence only ever appends a brand-new entry
// (stamped with recurringId + occurrenceDate) — it never edits or
// deletes any entry already in the ledger, generated or manual.
state.recurring = [];
state.currentRecType = 'expense';
state.editingRecurringId = null;
state.expandedRecurringId = null;
export const FREQ_LABEL = { daily:'Daily', weekly:'Weekly', monthly:'Monthly', yearly:'Yearly' };

// Bills: a lighter-weight cousin of recurring rules — just a name, amount,
// a frequency (daily/monthly/yearly), and an optional due day (+ due month
// for yearly bills) — tracked as paid/unpaid per period. Unlike recurring
// rules it never generates ledger entries on its own; it only ever asks
// "did I pay this yet, for its current period?". paidPeriods is keyed by
// a period string that depends on frequency — 'YYYY-MM-DD' for daily,
// 'YYYY-MM' for monthly, 'YYYY' for yearly — so a period simply has no key
// until it's marked paid: no reset logic is needed for a bill to show
// "unpaid" again once a new day/month/year starts. createdAt lets past
// reports show only the bills that actually existed at that point in
// time, instead of retroactively listing a bill added today as "unpaid"
// in last year's report. The user picks that day ("Starts on"), and it can
// be in the future: until then the bill only waits on the Bills page. Older bills predate frequency (they were all
// effectively monthly) and stored paid status in paidMonths — loadBills
// normalizes both on read so the rest of the app only deals with
// frequency + paidPeriods.
state.bills = [];
state.editingBillId = null;
export const BILLS_KEY = 'bills';
// Birthdays shown on the calendar every year, see domain/birthdays.js.
state.birthdays = [];
export const BIRTHDAYS_KEY = 'birthdays';
export const BILL_FREQ_LABEL = { daily:'Daily', monthly:'Monthly', yearly:'Yearly' };
export const BILL_FREQ_ORDER = { daily:0, monthly:1, yearly:2 };

// Reminders: computed fresh on every render from `recurring` + `budgets`
// (never stored themselves, so they can never drift out of sync). Two
// small pieces of state ARE persisted: reminderPrefs (which categories
// the user wants) and dismissedReminders (ids the user has cleared).
// A dismissed id is scoped to one specific occurrence/threshold — e.g.
// "rec:<ruleId>:2026-08-27" or "budget:category:Food:USD:2026-08:80" —
// so dismissing today's warning never silently hides next month's, and
// the same due bill or crossed threshold is never surfaced twice.
state.reminderPrefs = { enabled:true, bills:true, budgets:true, birthdays:true };
state.dismissedReminders = [];
export const REMINDER_PREFS_KEY = 'reminderPrefs';
export const REMINDERS_DISMISSED_KEY = 'remindersDismissed';
state.remindersToastedOnce = false;

// In-app admin notifications: a small shared inbox, separate from the
// reminders above (which are computed locally from your own ledger).
// Only admins can add to `inboxNotifications` — everyone else only
// reads it and keeps a private list of which ids they've already seen.
// Shape of each item: { id, subject, body, date (ISO), targets:
// ['all'] or a list of recipient emails }.
state.inboxNotifications = [];
state.readNotificationIds = [];
export const NOTIF_READ_KEY = 'notifReadIds';
state.notifToastedOnce = false;
state.notifPollTimer = null;

// ---------- admin ----------
// Admin status is decided ONLY by the server (the admin-actions Edge
// Function checks your account against its own admin list). Nothing
// client-side grants access — this file has no admin key in it, and
// never should. See ADMIN-SETUP.md.
state.isAdminUser = false;
state.adminOwesStep = false; // an admin without two-step sign-in: the Admin page stays shut
state.adminUsersCache = [];
state.adminTargetUser = null;   // {id, email} of the account currently open in the modal
state.adminTargetEntries = [];
state.adminEditingId = null;
