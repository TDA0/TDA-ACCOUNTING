import { waitOn } from '../components/loading.js';
import { ACCOUNTS_KEY, BILLS_KEY, BIRTHDAYS_KEY, BUDGETS_KEY, CATS_KEY, ENTRIES_KEY, PROFILE_KEY, RECURRING_KEY, REMINDER_PREFS_KEY, myProfile, state } from '../state.js';
import { revertToStored } from '../services/storage.js';
import { $, fmtLBP, fmtUSD } from '../utils/format.js';
import { saveExchangeRateSetting } from '../domain/exchange-rate.js';
import { applyTranslations, saveLanguageSetting, showLanguageChoice } from '../i18n/index.js';
import { restoreDisplay } from '../layout/display-settings.js';
import { scheduleSyncRender } from '../layout/refresh-pages.js';
import { renderFuelKpis, restoreFuelPrices, setFuelLookup } from '../pages/overview/fuel-prices.js';
import { formatAmountValue } from '../utils/amount-input.js';
import { BACKUP_SCHEMA } from './full-backup.js';
import { toast } from '../components/toast.js';
import { saveAccounts, saveBills, saveBudgets, saveCategories, saveDismissedReminders, saveEntries, saveRecurring, saveReminderPrefs } from '../services/records.js';
import { saveActivityRecords, saveActivityTypes } from '../domain/activities.js';
import { saveBirthdays } from '../domain/birthdays.js';
import { renderBudgets } from '../pages/budgets/budgets.js';
import { saveProfile, sortJobTitleHistory } from '../pages/profile/profile-data.js';
import { closeModal, openModal } from '../components/dialogs.js';
import { setHolidaySource } from '../pages/calendar/holidays.js';
import { renderConverter } from '../pages/overview/converter.js';
import { renderDefaultRateCard } from '../pages/overview/default-rate.js';
import { renderProfile } from '../pages/profile/profile.js';
import { addWaitingPayments } from '../pages/recurring/recurring-form.js';
import { planRestore } from './plan-restore.js';

// ---------- restore from JSON backup ----------
// Import is additive-only: nothing already in the account is ever edited
// or deleted, and anything matched by id is treated as already present
// and skipped, so re-importing the same backup (or an overlapping one)
// never creates duplicates. The user always sees a preview of exactly
// what will be added before anything is written.
let pendingImport = null;

function processBackupFile(parsed){
  if(!parsed || typeof parsed !== 'object' || !parsed.data || parsed.schema !== BACKUP_SCHEMA){
    toast("This doesn't look like a TDA Accounting backup file", true);
    return;
  }
  pendingImport = planRestore(parsed.data);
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
    ['Job title history', p.newJobHistory.length, 0],
    ['Dismissed reminders', p.newDismissed.length, p.counts.dupDismissed]
  ];
  const settingsCount = Object.keys(p.profileFill).length + Object.keys(p.settingsFill).length;
  const replaced = p.replacedAccounts.length + p.replacedTypes.length;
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
      ? `<p class="hint">${settingsCount} profile/setting field${settingsCount===1?'':'s'} (only the ones you haven't set yet — username, photo, job title, exchange rate, fuel prices, language, look, Add button, reminder preferences, or where prices and holidays come from) will be filled in too.</p>`
      : ''
    }
    ${p.damaged ? `<p class="hint">${p.damaged} damaged item${p.damaged===1?'':'s'} in this file can't be restored, because something in them is missing or wrong.</p>` : ''}
    <p class="hint">
      ${totalNew === 0 ? 'Nothing new to import — everything in this backup is already in your account.' : `${totalNew} item${totalNew===1?'':'s'} will be added. Nothing already in your account will be changed or removed.`}
    </p>
    ${replaced ? `<p class="hint">The only exception: ${replaced} item${replaced===1?'':'s'} the site starts with, never changed here, will be replaced by your own from this backup.</p>` : ''}
  `;
  $('import-preview-confirm').disabled = totalNew === 0;
  $('import-preview-confirm').textContent = totalNew === 0 ? 'Nothing to import' : `Import ${totalNew} item${totalNew===1?'':'s'}`;
  openModal('modal-import-preview');
}

function cancelImportPreview(){
  pendingImport = null;
  closeModal('modal-import-preview');
}

/* A file dropped on the Restore box is read like one that was chosen. Beside the
   box nothing happens: the browser would leave the site to show the file. */
function setupDrop(){
  const page = $('panel-settings'), box = $('restore-drop'), input = $('backup-import-input');
  const holdsFile = (ev)=> ev.dataTransfer?.types.includes('Files');
  page.addEventListener('dragover', (ev)=>{
    if(!holdsFile(ev)) return;
    ev.preventDefault();
    const over = box.contains(ev.target);
    ev.dataTransfer.dropEffect = over ? 'copy' : 'none';
    box.classList.toggle('is-over', over);
  });
  page.addEventListener('dragleave', (ev)=>{ if(!page.contains(ev.relatedTarget)) box.classList.remove('is-over'); });
  page.addEventListener('drop', (ev)=>{
    if(!holdsFile(ev)) return;
    ev.preventDefault();
    box.classList.remove('is-over');
    if(!box.contains(ev.target)) return;
    input.files = ev.dataTransfer.files;
    input.dispatchEvent(new Event('change'));
  });
}

export function setupRestore() {
  setupDrop();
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
    const done = waitOn($('import-preview-confirm'), 'Importing…');

    // Purely additive — every existing array/object is only ever appended
    // to, never filtered, edited in place, or replaced wholesale, so a
    // restore can never delete or overwrite anything already saved. The one
    // exception is what the site itself starts with (cash accounts, activity
    // types) when it was never changed here and the backup has its own.
    if(p.newEntries.length) state.entries = state.entries.concat(p.newEntries);
    if(p.newAccounts.length) state.accounts = state.accounts.filter(a => !p.replacedAccounts.includes(a)).concat(p.newAccounts);
    if(p.newRecurring.length) state.recurring = state.recurring.concat(p.newRecurring);
    if(p.newBills.length) state.bills = state.bills.concat(p.newBills);
    if(p.newActivityTypes.length) {
      const own = p.newActivityTypes, replacing = (t) => p.replacedTypes.includes(t) && own.find(x => x.id === t.id);
      state.activityTypes = state.activityTypes.map(t => replacing(t) || t);
      state.activityTypes = state.activityTypes.concat(own.filter(x => !state.activityTypes.includes(x)));
    }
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
    if(p.newDismissed.length) state.dismissedReminders = state.dismissedReminders.concat(p.newDismissed);
    if(p.settingsFill.reminderPrefs) state.reminderPrefs = p.settingsFill.reminderPrefs;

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
    if(p.newDismissed.length) await saveDismissedReminders();
    if(p.settingsFill.reminderPrefs) await saveOrRevert(REMINDER_PREFS_KEY, saveReminderPrefs());
    // These are only filled in while unset, so one that can't be saved has to be unset again.
    const { exchangeRate, language, fuelPrices: prices, fuelSource, look, darkHours, quickAdd } = p.settingsFill;
    if(exchangeRate){
      const before = state.currentExchangeRate;
      state.currentExchangeRate = exchangeRate;
      if(!(await saveExchangeRateSetting())){ state.currentExchangeRate = before; ok = false; }
    }
    if(prices && !(await restoreFuelPrices(prices))) ok = false;
    if(language){
      const before = state.currentLang;
      state.currentLang = language;
      if(!(await saveLanguageSetting())){ state.currentLang = before; ok = false; }
    }
    await setFuelLookup({ source: fuelSource });
    if(p.settingsFill.holidaySource) await setHolidaySource(p.settingsFill.holidaySource);

    const display = Object.fromEntries(Object.entries({ look, darkHours, quickAdd }).filter(([, chosen]) => chosen));
    if(Object.keys(display).length && !restoreDisplay(display)) ok = false;

    // The restored rules, and money for the ones already here, can make payments due.
    if(ok) await addWaitingPayments();

    done();
    closeModal('modal-import-preview');
    pendingImport = null;

    scheduleSyncRender(); // every page and every list to choose from
    renderBudgets();
    renderProfile();
    renderFuelKpis();
    renderDefaultRateCard();
    renderConverter();
    if(p.settingsFill.exchangeRate) $('f-rate').value = formatAmountValue(String(state.currentExchangeRate));
    if(p.settingsFill.language){ applyTranslations(); showLanguageChoice(); }
    toast(ok ? 'Backup imported' : 'Some parts of the import may not have saved — check your connection and try again', !ok);
  });
}
