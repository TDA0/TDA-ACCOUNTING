import { isSupabaseConfigured } from '../config.js';
import { $ } from '../utils/format.js';
import { renderBills } from '../pages/bills/bills.js';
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
import { renderSettings } from '../pages/settings/settings.js';
import { changeGreeting } from './greeting.js';
import { renderProfile } from '../pages/profile/profile.js';
import { populateBillAccountSelect, populateBillCategories } from '../pages/bills/bill-form.js';
import { renderTracker } from '../pages/calendar/tracker.js';

// ---------- responsive menu ----------
// The side menu is always visible from 1000px. Below that it is a drawer.
export function closeNavMenu(){
  const wasOpen = $('nav-tabs').classList.contains('open');
  $('nav-tabs').classList.remove('open');
  $('nav-backdrop').classList.remove('show');
  $('btn-menu-toggle').setAttribute('aria-expanded','false');
  document.body.classList.remove('menu-open');
  if(wasOpen) $('btn-menu-toggle').focus({preventScroll:true});
}
function openNavMenu(){
  $('nav-tabs').classList.add('open');
  $('nav-backdrop').classList.add('show');
  $('btn-menu-toggle').setAttribute('aria-expanded','true');
  document.body.classList.add('menu-open');
  $('btn-menu-close').focus({preventScroll:true});
}

// ---------- pages ----------
/* Shows one page and marks it in the side menu and the phone bar. */
export function showPage(tab){
  document.querySelectorAll('.panel').forEach(p=> p.classList.toggle('active', p.id === 'panel-' + tab));
  document.querySelectorAll('.tab-btn, [data-goto]').forEach(b=>{
    const current = (b.dataset.tab || b.dataset.goto) === tab;
    b.classList.toggle('active', current);
    if(current) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}
/* Brings a form into view, needed on phones where it sits below the list. */
export function jumpToForm(titleId, fieldId){
  $(titleId).closest('.card').scrollIntoView({block:'start', behavior:'smooth'});
  $(fieldId).focus({preventScroll:true});
}

export function setupNavigation() {
  // Delegated on document, so buttons added later (the "Open Admin panel"
  // button in the profile, for example) work without their own wiring.
  document.addEventListener('click', (ev)=>{
    const jump = ev.target.closest('[data-jump]');
    if(jump){ jumpToForm(jump.dataset.jump, jump.dataset.field); return; }
    const link = ev.target.closest('[data-goto]');
    if(link){ document.querySelector(`#nav-tabs .tab-btn[data-tab="${link.dataset.goto}"]`).click(); return; }
    const btn = ev.target.closest('.tab-btn');
    if(!btn || !btn.dataset.tab) return;
    showPage(btn.dataset.tab);
    if(btn.dataset.tab === 'list') renderList();
    if(btn.dataset.tab === 'stats'){ renderStats(); renderCalendar(); }
    if(btn.dataset.tab === 'tracker') renderTracker();
    if(btn.dataset.tab === 'overview'){ changeGreeting(); renderOverview(); }
    if(btn.dataset.tab === 'categories') renderCategoryLists();
    if(btn.dataset.tab === 'accounts') renderAccountList();
    if(btn.dataset.tab === 'budgets') renderBudgets();
    if(btn.dataset.tab === 'bills'){ populateBillCategories(); populateBillAccountSelect($('bill-account').value); renderBills(); }
    if(btn.dataset.tab === 'add'){ populateCategories(); populateAccountsSelect($('f-account') ? $('f-account').value : null); }
    if(btn.dataset.tab === 'profile') renderProfile();
    if(btn.dataset.tab === 'settings') renderSettings();
    if(btn.dataset.tab === 'admin'){
      $('admin-not-ready').style.display = isSupabaseConfigured ? 'none' : '';
      if(isSupabaseConfigured) renderAdminUsers();
      renderAdminNotifList();
      admRenderLog();
    }
    closeNavMenu();
    window.scrollTo({top:0, behavior:'auto'});
  });
  // Calendar days are not real buttons, so give them the same keys.
  document.addEventListener('keydown', (ev)=>{
    if((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[role="button"][tabindex="0"]')){
      ev.preventDefault();
      ev.target.click();
    }
  });
  $('btn-menu-toggle').addEventListener('click', ()=>{
    const nav = $('nav-tabs');
    if(nav.classList.contains('open')) closeNavMenu(); else openNavMenu();
  });
  $('nav-backdrop').addEventListener('click', closeNavMenu);
  document.addEventListener('keydown', (ev)=>{
    if(ev.key === 'Escape' && $('nav-tabs').classList.contains('open')) closeNavMenu();
  });

  $('btn-menu-close').addEventListener('click', closeNavMenu);
  window.addEventListener('resize', ()=>{
    if(window.innerWidth >= 1000) closeNavMenu();
  });

  // The brand mark is a shortcut back to New Entry.
  $('btn-brand-home').addEventListener('click', ()=>{
    const addTabBtn = document.querySelector('.tab-btn[data-tab="add"]');
    if(addTabBtn) addTabBtn.click(); // delegated tab handler swaps panels + scrolls to top
  });
}
