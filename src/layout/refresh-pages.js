// Redraws the pages after another device changed the data.
import { renderFooterStats } from '../layout/footer.js';
import { renderNotifications } from '../notifications/inbox.js';
import { renderAccountList } from '../pages/accounts/accounts.js';
import { populateBillAccountSelect } from '../pages/bills/bill-form.js';
import { renderBills } from '../pages/bills/bills.js';
import { renderBudgetCatList } from '../pages/budgets/budgets.js';
import { renderActivityTypeManager } from '../pages/calendar/activity-types.js';
import { renderTracker } from '../pages/calendar/tracker.js';
import { renderCategoryLists } from '../pages/categories/categories.js';
import { renderList } from '../pages/entries/entries.js';
import { populateAccountsSelect, populateCategories } from '../pages/entry/entry-form.js';
import { renderDashboardBudgets } from '../pages/overview/budgets-card.js';
import { renderOverview } from '../pages/overview/overview.js';
import { renderReminders } from '../pages/overview/reminders.js';
import { renderJobTime } from '../pages/profile/job-history.js';
import { populateRecAccountSelect, populateRecCategorySelect } from '../pages/recurring/recurring-form.js';
import { renderRecurringList } from '../pages/recurring/recurring.js';
import { renderCalendar } from '../pages/stats/calendar-overview.js';
import { state } from '../state.js';
import { $ } from '../utils/format.js';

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
    renderJobTime();
    if(document.activeElement !== $('f-category')) populateCategories($('f-category').value);
    populateRecCategorySelect($('rec-category').value);
    [['f-account', populateAccountsSelect], ['rec-account', populateRecAccountSelect], ['bill-account', populateBillAccountSelect]].forEach(([id, populate])=>{
      if(document.activeElement !== $(id)) populate($(id).value);
    });
  }, 0);
}
