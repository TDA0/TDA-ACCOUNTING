import { state } from '../state.js';
import { ACCOUNTS_KEY, BILLS_KEY, BUDGETS_KEY, CATS_KEY, ENTRIES_KEY, NOTIF_READ_KEY, PROFILE_KEY, RECURRING_KEY, REMINDERS_DISMISSED_KEY, REMINDER_PREFS_KEY, myProfile } from '../state.js';
import { markLoadFailed, saveFailed, store } from './storage.js';
import { isPlainObject } from './combine-changes.js';
import { sharedStore } from './shared-feed.js';
import { $ } from '../utils/format.js';
import { busySaving, toast } from '../components/toast.js';
import { populateBillAccountSelect, renderBills } from '../pages/bills/bills.js';
import { renderBudgetCatList, renderDashboardBudgets } from '../pages/budgets/budgets.js';
import { renderReminders } from '../pages/overview/reminders.js';
import { renderJobs } from '../pages/profile/jobs.js';
import { applyProfile } from '../pages/profile/profile-data.js';
import { renderNotifications } from '../notifications/inbox.js';
import { populateAccountsSelect, populateCategories } from '../pages/entry/entry-form.js';
import { renderList } from '../pages/entries/entries.js';
import { renderCategoryLists } from '../pages/categories/categories.js';
import { renderAccountList } from '../pages/accounts/accounts.js';
import { populateRecAccountSelect, populateRecCategorySelect, renderRecurringList } from '../pages/recurring/recurring.js';
import { renderCalendar } from '../pages/stats/calendar-overview.js';
import { renderOverview } from '../pages/overview/overview.js';
import { renderFooterStats } from '../layout/footer.js';
import { renderActivityTypeManager } from '../pages/calendar/calendar.js';
import { renderTracker } from '../pages/calendar/day-dialogs.js';

// ---------- storage: what each saved key holds ----------
// read() is exactly what gets saved for a key, apply() puts a saved value
// into the page. The load functions below and the combining of changes
// from another device both go through apply(). A load that fails leaves
// the data alone and calls markLoadFailed, which blocks saving that key.
const wrongShape = () => { throw new Error('Saved data has an unexpected format'); };
function applyEntries(v){ state.entries = Array.isArray(v) ? v : wrongShape(); }
function applyRecurring(v){ state.recurring = Array.isArray(v) ? v : wrongShape(); }
export function applyActivityRecords(v){ state.activityRecords = isPlainObject(v) ? v : wrongShape(); }
export function applyActivityTypes(v){ if(Array.isArray(v) && v.length) state.activityTypes = v; }
function applyCategories(v){
  if(Array.isArray(v.expense) && v.expense.length) state.EXPENSE_CATS = v.expense;
  if(Array.isArray(v.income) && v.income.length) state.INCOME_CATS = v.income;
}
function applyAccounts(v){
  state.accounts = Array.isArray(v.list) ? v.list : [];
  state.accountsLegacyMigrated = !!v.legacyMigrated;
}
function applyBudgets(v){
  state.budgets = {
    overallUSD: Number(v.overallUSD) || 0,
    overallLBP: Number(v.overallLBP) || 0,
    categories: Array.isArray(v.categories) ? v.categories : []
  };
}
function applyReminderPrefs(v){
  state.reminderPrefs = {
    enabled: v.enabled !== false,
    bills: v.bills !== false,
    budgets: v.budgets !== false
  };
}
export function applyBills(v){
  state.bills = Array.isArray(v) ? v : (Array.isArray(v.list) ? v.list : []);
  // Back-compat: bills created before frequency existed were all
  // effectively monthly, and stored paid status in paidMonths.
  state.bills.forEach(b=>{
    if(!b.frequency) b.frequency = 'monthly';
    if(!b.paidPeriods) b.paidPeriods = b.paidMonths || {};
  });
}
// `label` completes "Some changes to your … were not saved".
export const syncedDocs = {
  [ENTRIES_KEY]: { label: 'entries', read: () => state.entries, apply: applyEntries },
  [CATS_KEY]: { label: 'categories', read: () => ({expense:state.EXPENSE_CATS, income:state.INCOME_CATS}), apply: applyCategories },
  [PROFILE_KEY]: { label: 'profile', read: () => myProfile, apply: (v) => applyProfile(v) },
  [ACCOUNTS_KEY]: { label: 'accounts', read: () => ({list:state.accounts, legacyMigrated:state.accountsLegacyMigrated}), apply: applyAccounts },
  [BUDGETS_KEY]: { label: 'budgets', read: () => state.budgets, apply: applyBudgets },
  [RECURRING_KEY]: { label: 'recurring transactions', read: () => state.recurring, apply: applyRecurring },
  [BILLS_KEY]: { label: 'bills', read: () => state.bills, apply: applyBills },
  [REMINDER_PREFS_KEY]: { label: 'reminder settings', read: () => state.reminderPrefs, apply: applyReminderPrefs },
  [REMINDERS_DISMISSED_KEY]: { label: 'dismissed reminders', read: () => state.dismissedReminders, apply: (v) => { state.dismissedReminders = v; } },
  [NOTIF_READ_KEY]: { label: 'read notifications', read: () => state.readNotificationIds, apply: (v) => { state.readNotificationIds = v; } },
  activityTypes: { label: 'activity types', read: () => state.activityTypes, apply: applyActivityTypes },
  activityRecords: { label: 'calendar', read: () => state.activityRecords, apply: applyActivityRecords }
};

// Shows data that just arrived from another device, without disturbing a
// form that is being filled in.
let syncRenderTimer = null;
export function scheduleSyncRender(){
  clearTimeout(syncRenderTimer);
  syncRenderTimer = setTimeout(()=>{
    // An item open for editing may have been deleted on the other device.
    // Its form then turns into a new item, so saving it again keeps it.
    if(state.editingId && !state.entries.some(e => e.id === state.editingId)){
      state.editingId = null;
      $('add-form-title').textContent = 'New Entry';
      $('btn-add').textContent = 'Add Entry';
    }
    if(state.editingBillId && !state.bills.some(b => b.id === state.editingBillId)){
      state.editingBillId = null;
      $('bill-form-title').textContent = 'New bill';
      $('btn-bill-add').textContent = 'Add bill';
    }
    if(state.editingRecurringId && !state.recurring.some(r => r.id === state.editingRecurringId)){
      state.editingRecurringId = null;
      $('rec-form-title').textContent = 'New recurring transaction';
      $('btn-rec-add').textContent = 'Add recurring transaction';
    }
    renderList();
    renderOverview();
    renderRecurringList();
    renderCategoryLists();
    renderAccountList();
    renderBills();
    renderBudgetCatList();
    renderDashboardBudgets();
    renderActivityTypeManager();
    renderCalendar();
    renderTracker();
    renderReminders();
    renderNotifications();
    renderFooterStats();
    renderJobs();
    if(document.activeElement !== $('f-category')) populateCategories($('f-category').value);
    populateRecCategorySelect($('rec-category').value);
    [['f-account', populateAccountsSelect], ['rec-account', populateRecAccountSelect], ['bill-account', populateBillAccountSelect]].forEach(([id, populate])=>{
      if(document.activeElement !== $(id)) populate($(id).value);
    });
  }, 0);
}

// ---------- storage: entries ----------
export async function loadEntries(){
  try{
    const res = await store.get(ENTRIES_KEY);
    applyEntries(res && res.value ? JSON.parse(res.value) : []);
  }catch(e){
    markLoadFailed(ENTRIES_KEY);
  }
}
export async function saveEntries(successMsg){
  busySaving();
  try{
    const res = await store.set(ENTRIES_KEY, JSON.stringify(state.entries));
    if(!res){ toast('Could not save', true); return false; }
    toast(successMsg || 'Saved');
    return true;
  }catch(e){
    saveFailed(e, 'Could not save');
    return false;
  }
}

// ---------- storage: categories ----------
export async function loadCategories(){
  try{
    const res = await store.get(CATS_KEY);
    if(res && res.value){
      applyCategories(JSON.parse(res.value));
    } else {
      await saveCategories();
    }
  }catch(e){ markLoadFailed(CATS_KEY); }
}
export async function saveCategories(successMsg){
  busySaving();
  try{
    const res = await store.set(CATS_KEY, JSON.stringify({expense:state.EXPENSE_CATS, income:state.INCOME_CATS}));
    if(!res){ toast('Could not save categories', true); return false; }
    if(successMsg) toast(successMsg); else { $('save-indicator').textContent='All changes saved'; $('save-dot').classList.remove('busy'); }
    return true;
  }catch(e){
    saveFailed(e, 'Could not save categories');
    return false;
  }
}

// ---------- storage: accounts ----------
export async function loadAccounts(){
  try{
    const res = await store.get(ACCOUNTS_KEY);
    applyAccounts(res && res.value ? JSON.parse(res.value) : {});
  }catch(e){
    markLoadFailed(ACCOUNTS_KEY);
  }
}
export async function saveAccounts(successMsg){
  busySaving();
  try{
    const res = await store.set(ACCOUNTS_KEY, JSON.stringify({list:state.accounts, legacyMigrated:state.accountsLegacyMigrated}));
    if(!res){ toast('Could not save accounts', true); return false; }
    if(successMsg) toast(successMsg); else { $('save-indicator').textContent='All changes saved'; $('save-dot').classList.remove('busy'); }
    return true;
  }catch(e){
    saveFailed(e, 'Could not save accounts');
    return false;
  }
}

// ---------- storage: budgets ----------
export async function loadBudgets(){
  try{
    const res = await store.get(BUDGETS_KEY);
    applyBudgets(res && res.value ? JSON.parse(res.value) : {});
  }catch(e){
    markLoadFailed(BUDGETS_KEY);
  }
}
export async function saveBudgets(successMsg){
  busySaving();
  try{
    const res = await store.set(BUDGETS_KEY, JSON.stringify(state.budgets));
    if(!res){ toast('Could not save budget', true); return false; }
    if(successMsg) toast(successMsg); else { $('save-indicator').textContent='All changes saved'; $('save-dot').classList.remove('busy'); }
    return true;
  }catch(e){
    saveFailed(e, 'Could not save budget');
    return false;
  }
}

// ---------- storage: reminder preferences & dismissals ----------
export async function loadReminderPrefs(){
  try{
    const res = await store.get(REMINDER_PREFS_KEY);
    if(res && res.value){
      applyReminderPrefs(JSON.parse(res.value));
    }
  }catch(e){ markLoadFailed(REMINDER_PREFS_KEY); }
}
export async function saveReminderPrefs(successMsg){
  try{
    const res = await store.set(REMINDER_PREFS_KEY, JSON.stringify(state.reminderPrefs));
    if(!res){ toast('Could not save reminder settings', true); return false; }
    if(successMsg) toast(successMsg);
    return true;
  }catch(e){
    saveFailed(e, 'Could not save reminder settings');
    return false;
  }
}
export async function loadDismissedReminders(){
  try{
    const res = await store.get(REMINDERS_DISMISSED_KEY);
    state.dismissedReminders = res && res.value ? JSON.parse(res.value) : [];
  }catch(e){
    markLoadFailed(REMINDERS_DISMISSED_KEY);
  }
}
export async function saveDismissedReminders(){
  try{
    // Cap growth — keep only the most recent 300 dismissals, oldest first out.
    if(state.dismissedReminders.length > 300) state.dismissedReminders = state.dismissedReminders.slice(-300);
    await store.set(REMINDERS_DISMISSED_KEY, JSON.stringify(state.dismissedReminders));
  }catch(e){ /* non-fatal: worst case a dismissed reminder reappears */ }
}

// ---------- storage: admin notifications inbox ----------
export async function loadReadNotificationIds(){
  try{
    const res = await store.get(NOTIF_READ_KEY);
    state.readNotificationIds = res && res.value ? JSON.parse(res.value) : [];
  }catch(e){
    markLoadFailed(NOTIF_READ_KEY);
  }
}
export async function saveReadNotificationIds(){
  try{
    if(state.readNotificationIds.length > 300) state.readNotificationIds = state.readNotificationIds.slice(-300);
    await store.set(NOTIF_READ_KEY, JSON.stringify(state.readNotificationIds));
  }catch(e){ /* non-fatal: worst case a read notification looks unread again */ }
}
export async function loadInboxNotifications(){
  try{ state.inboxNotifications = await sharedStore.getNotifications(); }
  catch(e){ state.inboxNotifications = []; }
}

// ---------- storage: recurring transactions ----------
export async function loadRecurring(){
  try{
    const res = await store.get(RECURRING_KEY);
    applyRecurring(res && res.value ? JSON.parse(res.value) : []);
  }catch(e){
    markLoadFailed(RECURRING_KEY);
  }
}
export async function saveRecurring(successMsg){
  busySaving();
  try{
    const res = await store.set(RECURRING_KEY, JSON.stringify(state.recurring));
    if(!res){ toast('Could not save', true); return false; }
    if(successMsg) toast(successMsg); else { $('save-indicator').textContent='All changes saved'; $('save-dot').classList.remove('busy'); }
    return true;
  }catch(e){
    saveFailed(e, 'Could not save');
    return false;
  }
}

export function setupRecords() {
  $('sync-notice-close').addEventListener('click', ()=>{ $('sync-notice').hidden = true; });
}
