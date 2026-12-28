// Compares a backup file with what is in the account, and works out what a
// restore would add. Nothing is changed here.
import { myProfile, state } from '../state.js';
import { LBP_PER_USD } from '../utils/format.js';
import { isLanguage } from '../i18n/index.js';
import { fuelLookup, fuelPrices, isFuelSource } from '../pages/overview/fuel-prices.js';
import { fillBillDefaults, fixEntryType } from '../services/records.js';
import { isUnchangedType } from '../domain/activities.js';
import { isRealBirthday } from '../domain/birthdays.js';
import { isPlainObject, occurrence } from '../services/combine-changes.js';
import { replaceableStartingAccounts } from '../services/starting-accounts.js';
import { isRealDate } from '../domain/job-time.js';
import { FEE_CATEGORY, feeIdOf } from '../domain/transfer-fee.js';
import { holidaySource, isHolidaySource } from '../pages/calendar/holidays.js';

// A damaged or made-up file must never be saved: one name that is not text would
// keep every page, and so the whole account, from opening again.
const TEXT_FIELDS = new Set(['id', 'name', 'category', 'note', 'date', 'type', 'currency', 'toCurrency', 'accountId', 'toAccountId',
  'frequency', 'startDate', 'nextDate', 'endDate', 'createdAt', 'icon', 'color', 'who', 'title', 'jobStart',
  'recurringId', 'occurrenceDate', 'billId', 'billPeriod']);
const isText = (v) => v == null || typeof v === 'string';
const isSingle = (v) => v == null || typeof v !== 'object';
const holdsSingles = (v) => v == null || (isPlainObject(v) && Object.values(v).every(isSingle));
const isTextList = (v) => v == null || (Array.isArray(v) && v.every(x => typeof x === 'string'));
const NESTED_FIELDS = { receipt: holdsSingles, paidPeriods: holdsSingles, paidMonths: holdsSingles, activities: isTextList, holidays: isTextList };
const isSound = (record) => isPlainObject(record) && Object.entries(record).every(([field, v]) =>
  TEXT_FIELDS.has(field) ? isText(v) : (Object.hasOwn(NESTED_FIELDS, field) ? NESTED_FIELDS[field] : isSingle)(v));
const namesIn = (list) => (Array.isArray(list) ? list : []).filter(c => c && typeof c === 'string');

const isCurrency = (v) => ['USD', 'LBP'].includes(v);
const usableAccount = (a) => !!a.name && isCurrency(a.currency);
// A rule without a proper amount or type would go on adding broken entries.
const usableRule = (r) => isSound(r) && !!r.id && isRealDate(r.startDate) && isRealDate(r.nextDate)
  && Number.isFinite(r.amount) && r.amount > 0 && ['expense', 'income', 'salary'].includes(r.type) && isCurrency(r.currency);
const usableBill = (b) => !!b.name && Number.isFinite(b.amount) && isCurrency(b.currency) && (!b.createdAt || isRealDate(b.createdAt.slice(0, 10)));
const usableEntry = (e) => isSound(e) && !!e.id && isRealDate(e.date) && Number.isFinite(e.amount)
  && (e.toAmount == null || Number.isFinite(e.toAmount))
  && ['expense', 'income', 'salary', 'transfer'].includes(e.type) && isCurrency(e.currency);
// The money counts even when only its category is lost.
function fixEntry(e){
  fixEntryType(e);
  if(e.category == null) e.category = e.type === 'transfer' ? 'Transfer' : 'Other';
}
const fixRule = (r) => { if(r.category == null) r.category = 'Other'; };

// The list as the site keeps it: each record once. Items that aren't records stay,
// so they are counted as damaged.
function recordsIn(list, fix = () => {}){
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(x => {
    if(!isPlainObject(x)) return true;
    fix(x);
    if(!x.id) return true;
    if(seen.has(x.id)) return false;
    seen.add(x.id);
    return true;
  });
}

// A due date of a recurring rule, or a bill payment, that is already here under
// other ids: it was recorded again after an earlier restore, and must count once.
function recordedAgain(incoming){
  const ids = new Set(incoming.map(e => e && e.id));
  const fromFile = new Set(state.entries.filter(e => ids.has(e.id)).map(occurrence));
  const here = new Set(state.entries.map(occurrence).filter(o => o && !fromFile.has(o)));
  return (e) => here.has(occurrence(e));
}

// The fee of a transfer that is here, but has since been changed into something
// else: it was taken out with that change.
function isFeeOfNothing(e){
  const transfer = e.category === FEE_CATEGORY && state.entries.find(own => feeIdOf(own.id) === e.id);
  return !!transfer && transfer.type !== 'transfer';
}

export function planRestore(data){
  const incomingEntries = recordsIn(data.entries, fixEntry);
  // Lists whose records need no more than to be sound; the others are checked further below.
  let unsound = 0;
  const soundIn = (list, { fix, isUsable = () => true } = {}) => recordsIn(list, fix)
    .filter(x => (isSound(x) && !!x.id && isUsable(x)) || (unsound++, false));
  const incomingAccounts = soundIn(data.accounts, { isUsable: usableAccount });
  const incomingRecurring = recordsIn(data.recurring, fixRule);
  const incomingBills = soundIn(data.bills, { fix: fillBillDefaults, isUsable: usableBill });
  const incomingActivityTypes = soundIn(data.activityTypes);
  const incomingActivityRecords = (data.activityRecords && typeof data.activityRecords === 'object') ? data.activityRecords : {};
  const incomingExpenseCats = namesIn(data.categories?.expense);
  const incomingIncomeCats = namesIn(data.categories?.income);
  const incomingBudgetCats = soundIn(data.budgets?.categories);
  const incomingOverall = data.budgets ? { usd: Number(data.budgets.overallUSD) || 0, lbp: Number(data.budgets.overallLBP) || 0 } : null;
  const incomingProfile = data.profile || null;
  const incomingJobHistory = (incomingProfile && Array.isArray(incomingProfile.jobTitleHistory)) ? incomingProfile.jobTitleHistory.filter(h => isSound(h) && h.date && h.title) : [];
  const incomingSettings = data.settings || null;

  // Matching by id (every record here already carries one) is what makes
  // a repeat import a no-op instead of a pile of duplicates.
  const existingEntryIds = new Set(state.entries.map(e => e.id));
  const replacedAccounts = replaceableStartingAccounts(incomingAccounts);
  const existingAccountIds = new Set(state.accounts.filter(a => !replacedAccounts.includes(a)).map(a => a.id));
  const existingRecurringIds = new Set(state.recurring.map(r => r.id));
  const existingBillIds = new Set(state.bills.map(b => b.id));
  // A built-in type nobody changed here gives way to the user's own version of it.
  const replacedTypes = state.activityTypes.filter(t => isUnchangedType(t) && incomingActivityTypes.some(own => own && own.id === t.id && !isUnchangedType(own)));
  const existingActivityTypeIds = new Set(state.activityTypes.filter(t => !replacedTypes.includes(t)).map(t => t.id));
  const existingActivityDates = new Set(Object.keys(state.activityRecords));
  const existingBudgetCatIds = new Set(state.budgets.categories.map(b => b.id));
  // Budget categories were previously only deduped by id, which let a
  // re-imported (or independently-created) "Food" budget with a
  // different id show up twice. Names are deduped case-insensitively
  // too now, matching how expense/income categories already behave.
  const existingBudgetCatsLower = new Set(state.budgets.categories.map(b => String(b.category||'').toLowerCase()));
  const existingExpenseCatsLower = new Set(state.EXPENSE_CATS.map(c => c.toLowerCase()));
  const existingIncomeCatsLower = new Set(state.INCOME_CATS.map(c => c.toLowerCase()));
  const existingJobHistoryDates = new Set((myProfile.jobTitleHistory||[]).map(h => h.date));

  const isRecordedAgain = recordedAgain(incomingEntries);
  const alreadyHere = (e) => existingEntryIds.has(e.id) || isRecordedAgain(e) || isFeeOfNothing(e);
  const newEntries = incomingEntries.filter(e => usableEntry(e) && !alreadyHere(e));
  const newAccounts = incomingAccounts.filter(a => a && a.id && !existingAccountIds.has(a.id));
  const newRecurring = incomingRecurring.filter(r => usableRule(r) && !existingRecurringIds.has(r.id));
  const newBills = incomingBills.filter(b => b && b.id && !existingBillIds.has(b.id));
  const newActivityTypes = incomingActivityTypes.filter(t => t && t.id && !existingActivityTypeIds.has(t.id));
  const newActivityDates = Object.keys(incomingActivityRecords).filter(d => isRealDate(d) && !existingActivityDates.has(d) && incomingActivityRecords[d]?.activities && isSound(incomingActivityRecords[d]));
  const incomingDismissed = Array.isArray(data.dismissedReminders) ? data.dismissedReminders.filter(id => typeof id === 'string') : [];
  const newDismissed = incomingDismissed.filter(id => !state.dismissedReminders.includes(id));
  const incomingBirthdays = soundIn(data.birthdays, { isUsable: isRealBirthday });
  const newBirthdays = incomingBirthdays.filter(b => !state.birthdays.some(own => own.id === b.id));
  const seenBudgetCatNames = new Set();
  const newBudgetCats = incomingBudgetCats.filter(b => {
    if(!b || !b.id || existingBudgetCatIds.has(b.id)) return false;
    const nameLower = String(b.category||'').toLowerCase();
    if(existingBudgetCatsLower.has(nameLower) || seenBudgetCatNames.has(nameLower)) return false;
    seenBudgetCatNames.add(nameLower);
    return true;
  });
  const newExpenseCats = [...new Set(incomingExpenseCats)].filter(c => !existingExpenseCatsLower.has(c.toLowerCase()));
  const newIncomeCats = [...new Set(incomingIncomeCats)].filter(c => !existingIncomeCatsLower.has(c.toLowerCase()));
  // A title already in effect on that day here is not new: its job's start
  // date was probably corrected after the backup was made.
  const alreadyHeld = (h) => {
    const held = (myProfile.jobTitleHistory||[]).findLast(own => own.date <= h.date);
    return !!held && held.title === h.title && !held.endDate;
  };
  const newJobHistory = incomingJobHistory.filter(h => !existingJobHistoryDates.has(h.date) && !alreadyHeld(h));
  // The overall budget cap is a single value, not a list, so it can't be
  // "merged" — it's only ever filled in when nothing is set yet. An
  // existing cap, even 0 typed deliberately, is left exactly as it is.
  const willSetOverall = !!(incomingOverall && state.budgets.overallUSD === 0 && state.budgets.overallLBP === 0 && (incomingOverall.usd > 0 || incomingOverall.lbp > 0));

  // Profile fields and app settings are single values too, so each one
  // is only ever filled in from the backup when it's still at its
  // untouched default locally — never overwriting something already set.
  const profileFill = {};
  if(incomingProfile){
    const text = (field) => typeof incomingProfile[field] === 'string' && incomingProfile[field];
    if(!myProfile.username && text('username')) profileFill.username = incomingProfile.username;
    if(!myProfile.avatar && text('avatar')) profileFill.avatar = incomingProfile.avatar;
    if(!myProfile.jobTitle && text('jobTitle')) profileFill.jobTitle = incomingProfile.jobTitle;
    if(!myProfile.jobStartDate && isRealDate(incomingProfile.jobStartDate)) profileFill.jobStartDate = incomingProfile.jobStartDate;
  }
  const settingsFill = {};
  if(incomingSettings){
    if(state.currentExchangeRate === LBP_PER_USD && Number(incomingSettings.exchangeRate) > 0 && Number(incomingSettings.exchangeRate) !== LBP_PER_USD){
      settingsFill.exchangeRate = Number(incomingSettings.exchangeRate);
    }
    if(incomingSettings.fuelPrices){
      const fp = incomingSettings.fuelPrices;
      const fill = {};
      ['octane95','octane98','diesel','gas'].forEach(k=>{
        if(fuelPrices[k] == null && Number(fp[k]) > 0) fill[k] = Number(fp[k]);
      });
      if(Object.keys(fill).length){
        settingsFill.fuelPrices = fill;
        if(fp.asOf && isText(fp.asOf)) fill.asOf = fp.asOf;
        if(!fuelPrices.source && ['auto', 'manual'].includes(fp.source)) fill.source = fp.source;
      }
    }
    // Where prices and holidays are looked up: 'auto' until one is chosen.
    const chosen = (here, own, isKnown) => here === 'auto' && own !== 'auto' && isKnown(own) ? own : null;
    const lookup = incomingSettings.fuelLookup || {}, here = fuelLookup();
    const fuelSource = chosen(here.source, lookup.source, isFuelSource);
    const holidays = chosen(holidaySource(), incomingSettings.holidaySource, isHolidaySource);
    if(fuelSource) settingsFill.fuelSource = fuelSource;
    if(holidays) settingsFill.holidaySource = holidays;
    if(state.currentLang === 'en' && incomingSettings.language && incomingSettings.language !== 'en' && isLanguage(incomingSettings.language)){
      settingsFill.language = incomingSettings.language;
    }
    const remDefault = state.reminderPrefs.enabled === true && state.reminderPrefs.bills === true && state.reminderPrefs.budgets === true && state.reminderPrefs.birthdays === true;
    if(remDefault && incomingSettings.reminderPrefs){
      const prefs = Object.fromEntries(Object.keys(state.reminderPrefs).map(k => [k, incomingSettings.reminderPrefs[k] !== false]));
      if(Object.values(prefs).includes(false)) settingsFill.reminderPrefs = prefs;
    }
  }

  const plan = {
    newEntries, newAccounts, replacedAccounts, newRecurring, newBills, newActivityTypes, replacedTypes, newActivityDates,
    newBirthdays, newDismissed, incomingActivityRecords, newBudgetCats, newExpenseCats, newIncomeCats, newJobHistory,
    overall: willSetOverall ? incomingOverall : null,
    profileFill, settingsFill,
    counts: {
      dupEntries: incomingEntries.filter(e => usableEntry(e) && alreadyHere(e)).length,
      dupAccounts: incomingAccounts.length - newAccounts.length,
      dupRecurring: incomingRecurring.filter(r => r && existingRecurringIds.has(r.id)).length,
      dupBills: incomingBills.length - newBills.length,
      dupActivityTypes: incomingActivityTypes.length - newActivityTypes.length,
      dupActivityDates: Object.keys(incomingActivityRecords).filter(d => existingActivityDates.has(d)).length,
      dupBirthdays: incomingBirthdays.length - newBirthdays.length,
      dupDismissed: incomingDismissed.length - newDismissed.length,
      dupBudgetCats: incomingBudgetCats.length - newBudgetCats.length
    }
  };
  const { dupEntries, dupRecurring, dupActivityDates } = plan.counts;
  plan.damaged = unsound + incomingEntries.length - newEntries.length - dupEntries + incomingRecurring.length - newRecurring.length - dupRecurring
    + Object.keys(incomingActivityRecords).length - newActivityDates.length - dupActivityDates;
  return plan;
}
