// Redraws the pages after another device changed the data, or after a change
// that could not be saved was taken back.
import { renderFooterStats } from '../layout/footer.js';
import { refreshGreeting } from './greeting.js';
import { renderNotifyBell } from '../notifications/bell.js';
import { renderNotifications } from '../notifications/inbox.js';
import { renderAccountList } from '../pages/accounts/accounts.js';
import { populateBillAccountSelect, populateBillCategories } from '../pages/bills/bill-form.js';
import { renderBills } from '../pages/bills/bills.js';
import { refreshBudgets } from '../pages/budgets/budgets.js';
import { renderActivityTypeManager } from '../pages/calendar/activity-types.js';
import { renderTracker } from '../pages/calendar/tracker.js';
import { renderCategoryLists } from '../pages/categories/categories.js';
import { renderList } from '../pages/entries/entries.js';
import { populateAccountsSelect, populateCategories } from '../pages/entry/entry-form.js';
import { refreshToAccounts } from '../pages/entry/transfer-fields.js';
import { renderOverviewBills } from '../pages/overview/bills-card.js';
import { renderDashboardBudgets } from '../pages/overview/budgets-card.js';
import { renderOverview } from '../pages/overview/overview.js';
import { renderReminders } from '../pages/overview/reminders.js';
import { renderJobs } from '../pages/profile/jobs.js';
import { renderAvatar } from '../pages/profile/profile-photo.js';
import { populateRecAccountSelect, populateRecCategorySelect } from '../pages/recurring/recurring-form.js';
import { renderRecurringList } from '../pages/recurring/recurring.js';
import { renderCalendar } from '../pages/stats/calendar-overview.js';
import { renderStats } from '../pages/stats/stats.js';
import { state } from '../state.js';
import { $, setButtonText } from '../utils/format.js';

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
      $('add-form-title').textContent = 'New entry';
      setButtonText($('btn-add'), 'Add Entry');
      $('btn-cancel-edit').style.display = 'none';
    }
    if(state.editingBillId && !state.bills.some(b => b.id === state.editingBillId)){
      state.editingBillId = null;
      $('bill-form-title').textContent = 'New bill';
      setButtonText($('btn-bill-add'), 'Add bill');
      $('btn-bill-cancel-edit').style.display = 'none';
    }
    if(state.editingRecurringId && !state.recurring.some(r => r.id === state.editingRecurringId)){
      state.editingRecurringId = null;
      $('rec-form-title').textContent = 'New recurring transaction';
      setButtonText($('btn-rec-add'), 'Add recurring transaction');
      $('btn-rec-cancel-edit').style.display = 'none';
    }
    renderList();
    renderOverview();
    renderRecurringList();
    renderCategoryLists();
    renderAccountList();
    renderBills();
    refreshBudgets();
    renderDashboardBudgets();
    renderOverviewBills();
    renderActivityTypeManager();
    renderStats();
    renderCalendar();
    renderTracker();
    renderReminders();
    renderNotifications();
    renderFooterStats();
    renderNotifyBell();
    refreshGreeting();
    renderJobs();
    renderAvatar();
    if(document.activeElement !== $('f-category')) populateCategories($('f-category').value);
    populateRecCategorySelect($('rec-category').value);
    populateBillCategories();
    [['f-account', populateAccountsSelect], ['rec-account', populateRecAccountSelect], ['bill-account', populateBillAccountSelect]].forEach(([id, populate])=>{
      if(document.activeElement !== $(id)) populate($(id).value);
    });
    if(document.activeElement !== $('f-to-account')) refreshToAccounts();
  }, 0);
}
