import { isSupabaseConfigured } from '../config.js';
import { $ } from '../utils/format.js';
import { renderBills } from '../pages/bills/bills.js';
import { renderBudgets } from '../pages/budgets/budgets.js';
import { admRenderLog } from '../pages/admin/activity-log.js';
import { renderAdminUsers } from '../pages/admin/user-list.js';
import { renderAdminNotifList } from '../pages/admin/sent-notifications.js';
import { populateAccountsSelect, populateCategories } from '../pages/entry/entry-form.js';
import { refreshToAccounts } from '../pages/entry/transfer-fields.js';
import { populateRecAccountSelect, populateRecCategorySelect } from '../pages/recurring/recurring-form.js';
import { renderRecurringList } from '../pages/recurring/recurring.js';
import { renderList } from '../pages/entries/entries.js';
import { renderCategoryLists } from '../pages/categories/categories.js';
import { renderAccountList } from '../pages/accounts/accounts.js';
import { renderStats } from '../pages/stats/stats.js';
import { renderCalendar } from '../pages/stats/calendar-overview.js';
import { renderOverview } from '../pages/overview/overview.js';
import { renderSettings } from '../pages/settings/settings.js';
import { drawCharts, enterPage, forgetUnseen, play, scrollStyle } from '../components/motion.js';
import { slideMark } from '../components/choice-slide.js';
import { closeOnBack } from '../components/back-button.js';
import { closeTopDialog } from '../components/dialogs.js';
import { translate } from '../i18n/index.js';
import { rememberPage, setupPageHistory, startPage } from './page-history.js';
import { changeGreeting } from './greeting.js';
import { showJobs } from '../pages/profile/jobs.js';
import { renderProfile } from '../pages/profile/profile.js';
import { populateBillAccountSelect, populateBillCategories } from '../pages/bills/bill-form.js';
import { renderTracker } from '../pages/calendar/tracker.js';

// ---------- responsive menu ----------
// The side menu is always visible from 1000px. Below that it is a drawer.
let stopBack = null;
export function closeNavMenu(){
  const wasOpen = $('nav-tabs').classList.contains('open');
  $('nav-tabs').classList.remove('open');
  $('nav-backdrop').classList.remove('show');
  $('btn-menu-toggle').setAttribute('aria-expanded','false');
  document.body.classList.remove('menu-open');
  stopBack?.();
  stopBack = null;
  if(wasOpen) $('btn-menu-toggle').focus({preventScroll:true});
}
function openNavMenu(){
  $('nav-tabs').classList.add('open');
  $('nav-backdrop').classList.add('show');
  $('btn-menu-toggle').setAttribute('aria-expanded','true');
  document.body.classList.add('menu-open');
  const side = document.documentElement.dir === 'rtl' ? 24 : -24;
  document.querySelectorAll('#nav-tabs .nav-group').forEach((group, i)=> play(group, [{ opacity: 0, translate: `${side}px 0` }, {}], { delay: 60 + i * 45 }));
  stopBack = closeOnBack(closeNavMenu);
  $('btn-menu-close').focus({preventScroll:true});
}

// ---------- pages ----------
/* Shows one page and marks it in the side menu and the phone bar. */
export function showPage(tab){
  rememberPage(tab);
  markPage(tab);
  nameTab(tab);
  forgetUnseen();
  // Once it is drawn and scrolled into place, just before it is first painted.
  requestAnimationFrame(()=> enterPage($('panel-' + tab)));
}
function markPage(tab){
  const MARKS = ['#nav-tabs .tab-btn.active', '.bottom-bar .bar-btn.active'];
  const from = MARKS.map(mark => document.querySelector(mark)?.getBoundingClientRect());
  document.querySelectorAll('.panel').forEach(p=> p.classList.toggle('active', p.id === 'panel-' + tab));
  document.querySelectorAll('.tab-btn, [data-goto]').forEach(b=>{
    const current = (b.dataset.tab || b.dataset.goto) === tab;
    b.classList.toggle('active', current);
    if(current) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  MARKS.forEach((mark, i)=>{
    const chosen = document.querySelector(mark);
    if(from[i] && chosen) slideMark(from[i], chosen);
  });
}
/* The browser tab and the phone's list of open pages say which page this is. */
function nameTab(tab){
  const title = tab === 'overview' ? 'Overview' : document.querySelector(`#panel-${tab} h1`).textContent;
  document.title = translate(title) + ' · TDA Accounting';
}
/* Draws what the page shows, from the data as it is now. */
function renderPage(tab){
  if(tab === 'list') renderList();
  if(tab === 'stats'){ renderStats(); renderCalendar(); }
  if(tab === 'tracker') renderTracker();
  if(tab === 'overview'){ changeGreeting(); renderOverview(); }
  if(tab === 'categories') renderCategoryLists();
  if(tab === 'accounts') renderAccountList();
  if(tab === 'budgets') renderBudgets();
  if(tab === 'bills'){ populateBillCategories(); populateBillAccountSelect($('bill-account').value); renderBills(); }
  if(tab === 'recurring'){ populateRecCategorySelect($('rec-category').value); populateRecAccountSelect($('rec-account').value); renderRecurringList(); }
  if(tab === 'add'){ populateCategories($('f-category').value); populateAccountsSelect($('f-account').value); refreshToAccounts(); }
  if(tab === 'profile'){ showJobs(false); renderProfile(); }
  if(tab === 'settings') renderSettings();
  if(tab === 'admin'){
    $('admin-not-ready').style.display = isSupabaseConfigured ? 'none' : '';
    if(isSupabaseConfigured) renderAdminUsers();
    renderAdminNotifList();
    admRenderLog();
  }
  drawCharts($('panel-' + tab));
}
function openPage(tab, scroll = 0){
  // Pressing the page that is already open brings its top back.
  const again = $('panel-' + tab).classList.contains('active');
  if(!again) showPage(tab);
  renderPage(tab);
  closeNavMenu();
  window.scrollTo({top:scroll, behavior: again ? scrollStyle() : 'auto'});
}
/* Fills the page that was open before a refresh, once the data has loaded. */
export function renderOpenPage(){
  const tab = document.querySelector('.panel.active').id.slice('panel-'.length);
  nameTab(tab);
  renderPage(tab);
}
/* Brings a form into view, needed on phones where it sits below the list. */
export function jumpToForm(titleId, fieldId){
  $(titleId).closest('.card').scrollIntoView({block:'start', behavior:scrollStyle()});
  $(fieldId).focus({preventScroll:true});
}

export function setupNavigation() {
  markPage(startPage());
  setupPageHistory(openPage, ()=>{
    if(closeTopDialog()) return true;
    if(!$('nav-tabs').classList.contains('open')) return false;
    closeNavMenu();
    return true;
  });
  document.addEventListener('tda:language', ()=> nameTab(document.querySelector('.panel.active').id.slice('panel-'.length)));

  // Delegated on document, so buttons added later work without their own wiring.
  document.addEventListener('click', (ev)=>{
    const jump = ev.target.closest('[data-jump]');
    if(jump){ jumpToForm(jump.dataset.jump, jump.dataset.field); return; }
    const link = ev.target.closest('[data-goto]');
    if(link){ document.querySelector(`#nav-tabs .tab-btn[data-tab="${link.dataset.goto}"]`).click(); return; }
    const btn = ev.target.closest('.tab-btn');
    if(!btn || !btn.dataset.tab) return;
    openPage(btn.dataset.tab);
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
