// Compares a backup file with what is in the account, and works out what a
// restore would add. Nothing is changed here.
import { myProfile, state } from '../state.js';
import { LBP_PER_USD } from '../utils/format.js';
import { isLanguage } from '../i18n/index.js';
import { fuelLookup, fuelPrices, isFuelProxy, isFuelSource } from '../pages/overview/fuel-prices.js';
import { fillBillDefaults, fixEntryType } from '../services/records.js';
import { isUnchangedType } from '../domain/activities.js';
import { isRealBirthday } from '../domain/birthdays.js';
import { isPlainObject, occurrence } from '../services/combine-changes.js';
import { replaceableStartingAccounts } from '../services/starting-accounts.js';
import { isRealDate } from '../domain/job-time.js';
import { holidaySource, isHolidaySource } from '../pages/calendar/holidays.js';

// A damaged file could hold entries that no page can show.
const usableEntry = (e) => !!e && !!e.id && isRealDate(e.date) && Number.isFinite(e.amount)
  && ['expense', 'income', 'salary', 'transfer'].includes(e.type) && ['USD', 'LBP'].includes(e.currency);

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

export function planRestore(data){
  const incomingEntries = recordsIn(data.entries, fixEntryType);
  const incomingAccounts = recordsIn(data.accounts);
  const incomingRecurring = recordsIn(data.recurring);
  const incomingBills = recordsIn(data.bills, fillBillDefaults);
  const incomingActivityTypes = recordsIn(data.activityTypes);
  const incomingActivityRecords = (data.activityRecords && typeof data.activityRecords === 'object') ? data.activityRecords : {};
  const incomingExpenseCats = (data.categories && Array.isArray(data.categories.expense)) ? data.categories.expense : [];
  const incomingIncomeCats = (data.categories && Array.isArray(data.categories.income)) ? data.categories.income : [];
  const incomingBudgetCats = (data.budgets && Array.isArray(data.budgets.categories)) ? data.budgets.categories : [];
  const incomingOverall = data.budgets ? { usd: Number(data.budgets.overallUSD) || 0, lbp: Number(data.budgets.overallLBP) || 0 } : null;
  const incomingProfile = data.profile || null;
  const incomingJobHistory = (incomingProfile && Array.isArray(incomingProfile.jobTitleHistory)) ? incomingProfile.jobTitleHistory.filter(h=>h && h.date && h.title) : [];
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
  const alreadyHere = (e) => existingEntryIds.has(e.id) || isRecordedAgain(e);
  const newEntries = incomingEntries.filter(e => usableEntry(e) && !alreadyHere(e));
  const newAccounts = incomingAccounts.filter(a => a && a.id && !existingAccountIds.has(a.id));
  const newRecurring = incomingRecurring.filter(r => r && r.id && isRealDate(r.startDate) && isRealDate(r.nextDate) && !existingRecurringIds.has(r.id));
  const newBills = incomingBills.filter(b => b && b.id && !existingBillIds.has(b.id));
  const newActivityTypes = incomingActivityTypes.filter(t => t && t.id && !existingActivityTypeIds.has(t.id));
  const newActivityDates = Object.keys(incomingActivityRecords).filter(d => isRealDate(d) && !existingActivityDates.has(d) && Array.isArray(incomingActivityRecords[d]?.activities));
  const incomingDismissed = Array.isArray(data.dismissedReminders) ? data.dismissedReminders.filter(id => typeof id === 'string') : [];
  const newDismissed = incomingDismissed.filter(id => !state.dismissedReminders.includes(id));
  const incomingBirthdays = recordsIn(data.birthdays).filter(b => b && b.id && isRealBirthday(b));
  const newBirthdays = incomingBirthdays.filter(b => !state.birthdays.some(own => own.id === b.id));
  const seenBudgetCatNames = new Set();
  const newBudgetCats = incomingBudgetCats.filter(b => {
    if(!b || !b.id || existingBudgetCatIds.has(b.id)) return false;
    const nameLower = String(b.category||'').toLowerCase();
    if(existingBudgetCatsLower.has(nameLower) || seenBudgetCatNames.has(nameLower)) return false;
    seenBudgetCatNames.add(nameLower);
    return true;
  });
  const newExpenseCats = [...new Set(incomingExpenseCats.filter(Boolean))].filter(c => !existingExpenseCatsLower.has(String(c).toLowerCase()));
  const newIncomeCats = [...new Set(incomingIncomeCats.filter(Boolean))].filter(c => !existingIncomeCatsLower.has(String(c).toLowerCase()));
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
    if(!myProfile.username && incomingProfile.username) profileFill.username = incomingProfile.username;
    if(!myProfile.avatar && incomingProfile.avatar) profileFill.avatar = incomingProfile.avatar;
    if(!myProfile.jobTitle && incomingProfile.jobTitle) profileFill.jobTitle = incomingProfile.jobTitle;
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
        if(fp.asOf) fill.asOf = fp.asOf;
        if(!fuelPrices.source && ['auto', 'manual'].includes(fp.source)) fill.source = fp.source;
      }
    }
    // Where prices and holidays are looked up: 'auto' until one is chosen.
    const chosen = (here, own, isKnown) => here === 'auto' && own !== 'auto' && isKnown(own) ? own : null;
    const lookup = incomingSettings.fuelLookup || {}, here = fuelLookup();
    const fuelSource = chosen(here.source, lookup.source, isFuelSource);
    const fuelProxy = chosen(here.proxy, lookup.proxy, isFuelProxy);
    const holidays = chosen(holidaySource(), incomingSettings.holidaySource, isHolidaySource);
    if(fuelSource) settingsFill.fuelSource = fuelSource;
    if(fuelProxy) settingsFill.fuelProxy = fuelProxy;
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
  plan.damaged = incomingEntries.length - newEntries.length - dupEntries + incomingRecurring.length - newRecurring.length - dupRecurring
    + Object.keys(incomingActivityRecords).length - newActivityDates.length - dupActivityDates;
  return plan;
}
