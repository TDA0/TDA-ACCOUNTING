import { state } from '../state.js';
import { myProfile } from '../state.js';
import { fuelLookup, fuelPrices } from '../pages/overview/fuel-prices.js';
import { holidaySource } from '../pages/calendar/holidays.js';
import { displayChoices } from '../layout/display-settings.js';

// ---------- full JSON backup (export + restore) ----------
// This is the one export meant to be re-imported: it's a faithful,
// complete snapshot (including receipts) rather than a flattened,
// spreadsheet-friendly view like the CSV/Excel exports above. It covers
// every piece of data the app stores for you — not just the ledger —
// so a restore on a new device (or after clearing this one) can bring
// everything back: transactions, categories, accounts, budgets,
// recurring rules, bills, the calendar/activity tracker, your profile,
// and your app settings. The one thing left out is the Calendarific key: it is a
// secret, and anyone who gets the file could read it.
export const BACKUP_SCHEMA = 'tda-accounting-backup';
const BACKUP_VERSION = 2;
export function buildFullBackup(){
  return {
    schema: BACKUP_SCHEMA,
    version: BACKUP_VERSION,
    app: 'TDA Accounting',
    exportedAt: new Date().toISOString(),
    data: {
      entries: state.entries,
      categories: { expense: state.EXPENSE_CATS.slice(), income: state.INCOME_CATS.slice() },
      accounts: state.accounts,
      budgets: state.budgets,
      recurring: state.recurring,
      bills: state.bills,
      activityTypes: state.activityTypes,
      activityRecords: state.activityRecords,
      birthdays: state.birthdays,
      dismissedReminders: state.dismissedReminders,
      profile: {
        username: myProfile.username || '',
        avatar: myProfile.avatar || '',
        jobTitle: myProfile.jobTitle || '',
        jobTitleHistory: myProfile.jobTitleHistory || [],
        jobStartDate: myProfile.jobStartDate || ''
      },
      settings: {
        exchangeRate: state.currentExchangeRate,
        fuelPrices: fuelPrices,
        language: state.currentLang,
        reminderPrefs: state.reminderPrefs,
        fuelLookup: fuelLookup(),
        holidaySource: holidaySource(),
        display: displayChoices()
      }
    }
  };
}

export function downloadTextFile(filename, text, mime){
  // Excel only reads Arabic and accents in a CSV that starts with this mark.
  const blob = new Blob(mime ? [text] : ['\uFEFF', text], {type: mime || 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=> URL.revokeObjectURL(url), 1000);
}
