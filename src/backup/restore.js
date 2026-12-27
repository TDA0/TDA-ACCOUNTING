import { ACCOUNTS_KEY, BILLS_KEY, BIRTHDAYS_KEY, BUDGETS_KEY, CATS_KEY, ENTRIES_KEY, PROFILE_KEY, RECURRING_KEY, myProfile, state } from '../state.js';
import { revertToStored } from '../services/storage.js';
import { $, LBP_PER_USD, fmtLBP, fmtUSD } from '../utils/format.js';
import { saveExchangeRateSetting } from '../domain/exchange-rate.js';
import { applyTranslations, isLanguage, saveLanguageSetting } from '../i18n/index.js';
import { fuelPrices, renderFuelKpis, saveFuelPricesSetting } from '../pages/overview/fuel-prices.js';
import { formatAmountValue } from '../utils/amount-input.js';
import { BACKUP_SCHEMA } from './full-backup.js';
import { toast } from '../components/toast.js';
import { saveAccounts, saveBills, saveBudgets, saveCategories, saveEntries, saveRecurring, saveReminderPrefs } from '../services/records.js';
import { saveActivityRecords, saveActivityTypes } from '../domain/activities.js';
import { isRealBirthday, saveBirthdays } from '../domain/birthdays.js';
import { replaceableStartingAccounts } from '../services/starting-accounts.js';
import { isRealDate } from '../domain/job-time.js';
import { renderBills } from '../pages/bills/bills.js';
import { renderBudgets } from '../pages/budgets/budgets.js';
import { saveProfile, sortJobTitleHistory } from '../pages/profile/profile-data.js';
import { closeModal, openModal } from '../components/dialogs.js';
import { populateAccountsSelect, populateCategories } from '../pages/entry/entry-form.js';
import { renderList } from '../pages/entries/entries.js';
import { renderRecurringList } from '../pages/recurring/recurring.js';
import { renderCalendar } from '../pages/stats/calendar-overview.js';
import { renderOverview } from '../pages/overview/overview.js';
import { renderProfile } from '../pages/profile/profile.js';
import { renderTracker } from '../pages/calendar/tracker.js';
import { populateRecAccountSelect } from '../pages/recurring/recurring-form.js';

// ---------- restore from JSON backup ----------
// Import is additive-only: nothing already in the account is ever edited
// or deleted, and anything matched by id is treated as already present
// and skipped, so re-importing the same backup (or an overlapping one)
// never creates duplicates. The user always sees a preview of exactly
// what will be added before anything is written.
let pendingImport = null;

// A damaged file could hold entries that no page can show.
const usableEntry = (e) => !!e && !!e.id && isRealDate(e.date) && Number.isFinite(e.amount)
  && ['expense', 'income', 'salary', 'transfer'].includes(e.type) && ['USD', 'LBP'].includes(e.currency);

function processBackupFile(parsed){
  if(!parsed || typeof parsed !== 'object' || !parsed.data || parsed.schema !== BACKUP_SCHEMA){
    toast("This doesn't look like a TDA Accounting backup file", true);
    return;
  }
  const data = parsed.data || {};
  const incomingEntries = Array.isArray(data.entries) ? data.entries : [];
  const incomingAccounts = Array.isArray(data.accounts) ? data.accounts : [];
  const incomingRecurring = Array.isArray(data.recurring) ? data.recurring : [];
  const incomingBills = Array.isArray(data.bills) ? data.bills : [];
  const incomingActivityTypes = Array.isArray(data.activityTypes) ? data.activityTypes : [];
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
  const existingActivityTypeIds = new Set(state.activityTypes.map(t => t.id));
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

  const newEntries = incomingEntries.filter(e => usableEntry(e) && !existingEntryIds.has(e.id));
  const newAccounts = incomingAccounts.filter(a => a && a.id && !existingAccountIds.has(a.id));
  const newRecurring = incomingRecurring.filter(r => r && r.id && isRealDate(r.startDate) && isRealDate(r.nextDate) && !existingRecurringIds.has(r.id));
  const newBills = incomingBills.filter(b => b && b.id && !existingBillIds.has(b.id));
  const newActivityTypes = incomingActivityTypes.filter(t => t && t.id && !existingActivityTypeIds.has(t.id));
  const newActivityDates = Object.keys(incomingActivityRecords).filter(d => isRealDate(d) && !existingActivityDates.has(d) && Array.isArray(incomingActivityRecords[d]?.activities));
  const incomingBirthdays = Array.isArray(data.birthdays) ? data.birthdays.filter(b => b && b.id && isRealBirthday(b)) : [];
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
    if(state.currentExchangeRate === LBP_PER_USD && Number(incomingSettings.exchangeRate) > 0){
      settingsFill.exchangeRate = Number(incomingSettings.exchangeRate);
    }
    if(incomingSettings.fuelPrices){
      const fp = incomingSettings.fuelPrices;
      const fill = {};
      ['octane95','octane98','diesel','gas'].forEach(k=>{
        if(fuelPrices[k] == null && Number(fp[k]) > 0) fill[k] = Number(fp[k]);
      });
      if(Object.keys(fill).length){ settingsFill.fuelPrices = fill; if(fp.asOf) settingsFill.fuelPricesAsOf = fp.asOf; }
    }
    if(state.currentLang === 'en' && incomingSettings.language && incomingSettings.language !== 'en' && isLanguage(incomingSettings.language)){
      settingsFill.language = incomingSettings.language;
    }
    const remDefault = state.reminderPrefs.enabled === true && state.reminderPrefs.bills === true && state.reminderPrefs.budgets === true && state.reminderPrefs.birthdays === true;
    if(remDefault && incomingSettings.reminderPrefs){
      settingsFill.reminderPrefs = {
        enabled: incomingSettings.reminderPrefs.enabled !== false,
        bills: incomingSettings.reminderPrefs.bills !== false,
        budgets: incomingSettings.reminderPrefs.budgets !== false,
        birthdays: incomingSettings.reminderPrefs.birthdays !== false
      };
    }
  }

  pendingImport = {
    newEntries, newAccounts, replacedAccounts, newRecurring, newBills, newActivityTypes, newActivityDates,
    newBirthdays, incomingActivityRecords, newBudgetCats, newExpenseCats, newIncomeCats, newJobHistory,
    overall: willSetOverall ? incomingOverall : null,
    profileFill, settingsFill,
    counts: {
      dupEntries: incomingEntries.filter(e => e && existingEntryIds.has(e.id)).length,
      dupAccounts: incomingAccounts.length - newAccounts.length,
      dupRecurring: incomingRecurring.filter(r => r && existingRecurringIds.has(r.id)).length,
      dupBills: incomingBills.length - newBills.length,
      dupActivityTypes: incomingActivityTypes.length - newActivityTypes.length,
      dupActivityDates: Object.keys(incomingActivityRecords).filter(d => existingActivityDates.has(d)).length,
      dupBirthdays: incomingBirthdays.length - newBirthdays.length,
      dupBudgetCats: incomingBudgetCats.length - newBudgetCats.length
    }
  };
  const { dupEntries, dupRecurring, dupActivityDates } = pendingImport.counts;
  pendingImport.damaged = incomingEntries.length - newEntries.length - dupEntries + incomingRecurring.length - newRecurring.length - dupRecurring
    + Object.keys(incomingActivityRecords).length - newActivityDates.length - dupActivityDates;
  renderImportPreview(parsed);
}

function renderImportPreview(parsed){
  const p = pendingImport;
  $('import-preview-sub').textContent = parsed.exportedAt
    ? `Backup exported ${new Date(parsed.exportedAt).toLocaleString('en-US', {dateStyle:'medium', timeStyle:'short'})}`
    : 'Backup file';
  const rows = [
    ['Transactions &amp; transfers', p.newEntries.length, p.counts.dupEntries],
    ['Accounts', p.newAccounts.length, p.counts.dupAccounts],
    ['Recurring rules', p.newRecurring.length, p.counts.dupRecurring],
    ['Bills', p.newBills.length, p.counts.dupBills],
    ['Activity types', p.newActivityTypes.length, p.counts.dupActivityTypes],
    ['Calendar tracker days', p.newActivityDates.length, p.counts.dupActivityDates],
    ['Birthdays', p.newBirthdays.length, p.counts.dupBirthdays],
    ['Budget categories', p.newBudgetCats.length, p.counts.dupBudgetCats],
    ['Expense categories', p.newExpenseCats.length, 0],
    ['Income categories', p.newIncomeCats.length, 0],
    ['Job title history', p.newJobHistory.length, 0]
  ];
  const settingsCount = Object.keys(p.profileFill).length + Object.keys(p.settingsFill).length;
  const totalNew = rows.reduce((s,r)=> s + r[1], 0) + (p.overall ? 1 : 0) + settingsCount;
  $('import-preview-body').innerHTML = `
    <table class="table">
      <thead><tr>
        <th>Item</th><th>Will import</th><th>Already have</th>
      </tr></thead>
      <tbody>
        ${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}
      </tbody>
    </table>
    ${p.overall
      ? `<p class="hint">Your overall budget cap isn't set yet, so it will be filled in from this backup (${fmtUSD(p.overall.usd)} / ${fmtLBP(p.overall.lbp)}).</p>`
      : `<p class="hint">Your overall budget cap won't be touched.</p>`
    }
    ${settingsCount > 0
      ? `<p class="hint">${settingsCount} profile/setting field${settingsCount===1?'':'s'} (only the ones you haven't set yet — username, photo, job title, exchange rate, fuel prices, language, or reminder preferences) will be filled in too.</p>`
      : ''
    }
    ${p.damaged ? `<p class="hint">${p.damaged} damaged item${p.damaged===1?'':'s'} in this file can't be restored, because the date or amount is missing.</p>` : ''}
    <p class="hint">
      ${totalNew === 0 ? 'Nothing new to import — everything in this backup is already in your account.' : `${totalNew} item${totalNew===1?'':'s'} will be added. Nothing already in your account will be changed or removed.`}
    </p>
  `;
  $('import-preview-confirm').disabled = totalNew === 0;
  $('import-preview-confirm').textContent = totalNew === 0 ? 'Nothing to import' : `Import ${totalNew} item${totalNew===1?'':'s'}`;
  openModal('modal-import-preview');
}

function cancelImportPreview(){
  pendingImport = null;
  closeModal('modal-import-preview');
}

export function setupRestore() {
  if($('backup-import-input')){
    $('backup-import-input').addEventListener('change', (ev)=>{
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if(!file) return;
      const looksJson = file.type === 'application/json' || /\.json$/i.test(file.name || '');
      if(!looksJson){ toast('Choose a .json backup file', true); return; }
      const reader = new FileReader();
      reader.onload = (e)=>{
        let parsed;
        try{ parsed = JSON.parse(e.target.result); }
        catch(err){ toast('That file is not valid JSON', true); return; }
        processBackupFile(parsed);
      };
      reader.onerror = ()=> toast('Could not read that file', true);
      reader.readAsText(file);
    });
  }
  if($('modal-import-preview-close')) $('modal-import-preview-close').addEventListener('click', cancelImportPreview);
  if($('import-preview-cancel')) $('import-preview-cancel').addEventListener('click', cancelImportPreview);

  if($('import-preview-confirm')) $('import-preview-confirm').addEventListener('click', async ()=>{
    if(!pendingImport) return;
    const p = pendingImport;
    const btn = $('import-preview-confirm');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Importing…';

    // Purely additive — every existing array/object is only ever appended
    // to, never filtered, edited in place, or replaced wholesale, so a
    // restore can never delete or overwrite anything already saved. The one
    // exception is an unused starting cash account the backup has its own for.
    if(p.newEntries.length) state.entries = state.entries.concat(p.newEntries);
    if(p.newAccounts.length) state.accounts = state.accounts.filter(a => !p.replacedAccounts.includes(a)).concat(p.newAccounts);
    if(p.newRecurring.length) state.recurring = state.recurring.concat(p.newRecurring);
    if(p.newBills.length) state.bills = state.bills.concat(p.newBills);
    if(p.newActivityTypes.length) state.activityTypes = state.activityTypes.concat(p.newActivityTypes);
    if(p.newActivityDates.length) p.newActivityDates.forEach(d => { state.activityRecords[d] = p.incomingActivityRecords[d]; });
    if(p.newBirthdays.length) state.birthdays = state.birthdays.concat(p.newBirthdays);
    if(p.newExpenseCats.length) state.EXPENSE_CATS = state.EXPENSE_CATS.concat(p.newExpenseCats);
    if(p.newIncomeCats.length) state.INCOME_CATS = state.INCOME_CATS.concat(p.newIncomeCats);
    if(p.newBudgetCats.length) state.budgets.categories = state.budgets.categories.concat(p.newBudgetCats);
    if(p.overall){ state.budgets.overallUSD = p.overall.usd; state.budgets.overallLBP = p.overall.lbp; }
    if(p.newJobHistory.length){ myProfile.jobTitleHistory = myProfile.jobTitleHistory.concat(p.newJobHistory); sortJobTitleHistory(); }
    let profileChanged = p.newJobHistory.length > 0;
    if(p.profileFill.username){ myProfile.username = p.profileFill.username; profileChanged = true; }
    if(p.profileFill.avatar){ myProfile.avatar = p.profileFill.avatar; profileChanged = true; }
    if(p.profileFill.jobTitle && !myProfile.jobTitle){ myProfile.jobTitle = p.profileFill.jobTitle; profileChanged = true; }
    if(p.profileFill.jobStartDate){ myProfile.jobStartDate = p.profileFill.jobStartDate; profileChanged = true; }
    if(p.settingsFill.exchangeRate){ state.currentExchangeRate = p.settingsFill.exchangeRate; }
    if(p.settingsFill.fuelPrices){
      Object.assign(fuelPrices, p.settingsFill.fuelPrices);
      if(p.settingsFill.fuelPricesAsOf) fuelPrices.asOf = p.settingsFill.fuelPricesAsOf;
    }
    if(p.settingsFill.language){ state.currentLang = p.settingsFill.language; }
    if(p.settingsFill.reminderPrefs){ state.reminderPrefs = p.settingsFill.reminderPrefs; }

    let ok = true;
    // A part that can't be saved is taken off the page again. Otherwise the
    // next try would count it as already there and leave it out.
    const saveOrRevert = async (key, saving) => {
      if(await saving) return;
      ok = false;
      revertToStored(key);
    };
    if(p.newEntries.length) await saveOrRevert(ENTRIES_KEY, saveEntries('Transactions restored'));
    if(p.newAccounts.length) await saveOrRevert(ACCOUNTS_KEY, saveAccounts('Accounts restored'));
    if(p.newRecurring.length) await saveOrRevert(RECURRING_KEY, saveRecurring('Recurring rules restored'));
    if(p.newBills.length) await saveOrRevert(BILLS_KEY, saveBills('Bills restored'));
    if(p.newActivityTypes.length) await saveOrRevert('activityTypes', saveActivityTypes('Activity types restored'));
    if(p.newActivityDates.length) await saveOrRevert('activityRecords', saveActivityRecords('Calendar tracker restored'));
    if(p.newBirthdays.length) await saveOrRevert(BIRTHDAYS_KEY, saveBirthdays('Birthdays restored'));
    if(p.newExpenseCats.length || p.newIncomeCats.length) await saveOrRevert(CATS_KEY, saveCategories('Categories restored'));
    if(p.newBudgetCats.length || p.overall) await saveOrRevert(BUDGETS_KEY, saveBudgets('Budgets restored'));
    if(profileChanged) await saveOrRevert(PROFILE_KEY, saveProfile('Profile restored'));
    if(p.settingsFill.exchangeRate){ await saveExchangeRateSetting(); }
    if(p.settingsFill.fuelPrices){ await saveFuelPricesSetting(); }
    if(p.settingsFill.language){ await saveLanguageSetting(); }
    if(p.settingsFill.reminderPrefs){ await saveReminderPrefs(); }

    btn.disabled = false;
    btn.textContent = original;
    closeModal('modal-import-preview');
    pendingImport = null;

    renderList();
    renderOverview();
    renderBudgets();
    renderRecurringList();
    populateCategories();
    populateAccountsSelect();
    if($('rec-account')) populateRecAccountSelect();
    renderCalendar();
    renderTracker();
    renderBills();
    renderProfile();
    renderFuelKpis();
    if(p.settingsFill.exchangeRate) $('f-rate').value = formatAmountValue(String(state.currentExchangeRate));
    if(p.settingsFill.language){ applyTranslations(); if($('setting-language')) $('setting-language').value = state.currentLang; }
    toast(ok ? 'Backup imported' : 'Some parts of the import may not have saved — check your connection and try again', !ok);
  });
}
