import { isSupabaseConfigured } from '../config.js';
import { $ } from '../utils/format.js';
import { populateBillAccountSelect, populateBillCategories, renderBills } from '../pages/bills/bills.js';
import { renderBudgets } from '../pages/budgets/budgets.js';
import { admRenderLog } from '../pages/admin/activity-log.js';
import { renderAdminUsers } from '../pages/admin/user-list.js';
import { renderAdminNotifList } from '../pages/admin/sent-notifications.js';
import { populateAccountsSelect, populateCategories } from '../pages/entry/entry-form.js';
import { renderList } from '../pages/entries/entries.js';
import { renderCategoryLists } from '../pages/categories/categories.js';
import { renderAccountList } from '../pages/accounts/accounts.js';
import { renderStats } from '../pages/stats/stats.js';
import { renderCalendar } from '../pages/stats/calendar-overview.js';
import { renderOverview } from '../pages/overview/overview.js';
import { renderTracker } from '../pages/calendar/day-dialogs.js';
import { renderProfile } from '../pages/profile/profile.js';

// ---------- responsive menu ----------
export function closeNavMenu(){
  $('nav-tabs').classList.remove('open');
  $('nav-backdrop').classList.remove('show');
  $('btn-menu-toggle').setAttribute('aria-expanded','false');
  document.body.classList.remove('menu-open');
}
function openNavMenu(){
  $('nav-tabs').classList.add('open');
  $('nav-backdrop').classList.add('show');
  $('btn-menu-toggle').setAttribute('aria-expanded','true');
  document.body.classList.add('menu-open');
}

export function setupNavigation() {
  // ---------- tabs ----------
  // Delegated on document (rather than bound per-button at load time) so
  // that tab-switching buttons added later — like the "Open Admin panel"
  // button that only appears inside the profile tab for admins — work
  // without needing their own separate click wiring.
  document.addEventListener('click', (ev)=>{
    const btn = ev.target.closest('.tab-btn');
    if(!btn || !btn.dataset.tab) return;
    document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p=>p.classList.remove('active'));
    document.querySelectorAll(`.tab-btn[data-tab="${btn.dataset.tab}"]`).forEach(b=>b.classList.add('active'));
    $('panel-'+btn.dataset.tab).classList.add('active');
    if(btn.dataset.tab === 'list') renderList();
    if(btn.dataset.tab === 'stats'){ renderStats(); renderCalendar(); }
    if(btn.dataset.tab === 'tracker') renderTracker();
    if(btn.dataset.tab === 'overview') renderOverview();
    if(btn.dataset.tab === 'categories') renderCategoryLists();
    if(btn.dataset.tab === 'accounts') renderAccountList();
    if(btn.dataset.tab === 'budgets') renderBudgets();
    if(btn.dataset.tab === 'bills'){ populateBillCategories(); populateBillAccountSelect($('bill-account').value); renderBills(); }
    if(btn.dataset.tab === 'add'){ populateCategories(); populateAccountsSelect($('f-account') ? $('f-account').value : null); }
    if(btn.dataset.tab === 'profile') renderProfile();
    if(btn.dataset.tab === 'admin'){
      $('admin-not-ready').style.display = isSupabaseConfigured ? 'none' : '';
      if(isSupabaseConfigured) renderAdminUsers();
      renderAdminNotifList();
      admRenderLog();
    }
    closeNavMenu();
    window.scrollTo({top:0, behavior:'smooth'});
  });
  $('btn-menu-toggle').addEventListener('click', ()=>{
    const nav = $('nav-tabs');
    if(nav.classList.contains('open')) closeNavMenu(); else openNavMenu();
  });
  $('nav-backdrop').addEventListener('click', closeNavMenu);
  document.addEventListener('keydown', (ev)=>{
    if(ev.key === 'Escape' && $('nav-tabs').classList.contains('open')) closeNavMenu();
  });

  // Money-bag brand mark in the header — quick shortcut back to New Entry.
  $('btn-brand-home').addEventListener('click', ()=>{
    const addTabBtn = document.querySelector('.tab-btn[data-tab="add"]');
    if(addTabBtn) addTabBtn.click(); // delegated tab handler swaps panels + scrolls to top
  });
}
