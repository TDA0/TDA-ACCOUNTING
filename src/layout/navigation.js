import { state } from '../state.js';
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
import { openCategories } from '../pages/categories/categories.js';
import { closeAccounts, renderAccountList } from '../pages/accounts/accounts.js';
import { renderStats } from '../pages/stats/stats.js';
import { renderCalendar } from '../pages/stats/calendar-overview.js';
import { renderOverview } from '../pages/overview/overview.js';
import { renderSettings } from '../pages/settings/settings.js';
import { drawCharts, enterPage, forgetUnseen, play, scrollStyle } from '../components/motion.js';
import { markPlace, slideMark } from '../components/choice-slide.js';
import { closeOnBack } from '../components/back-button.js';
import { closeTopDialog } from '../components/dialogs.js';
import { shortenLists } from '../components/show-all.js';
import { closeParts, showPartWith } from '../components/show-hide.js';
import { translate } from '../i18n/index.js';
import { rememberPage, setupPageHistory, startPage } from './page-history.js';
import { changeGreeting } from './greeting.js';
import { showReportSettings } from '../pages/report/report-controls.js';
import { renderProfile } from '../pages/profile/profile.js';
import { resetDueCalendar } from '../pages/bills/due-calendar.js';
import { populateBillAccountSelect, populateBillCategories } from '../pages/bills/bill-form.js';
import { closePageViewer } from '../pages/report/page-viewer.js';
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
  document.querySelectorAll('#nav-tabs .nav-group').forEach((group, i)=> play(group, [{ opacity: 0, translate: `${side}px 0` }, {}], { delay: i * 35 }));
  stopBack = closeOnBack(closeNavMenu);
  $('btn-menu-close').focus({preventScroll:true});
}

// ---------- pages ----------
const panelOf = (tab) => $('panel-' + tab);
const isOpen = (tab) => panelOf(tab).classList.contains('active');

/* Shows a page that is already drawn. The page that is open stays as it is. */
export function showPage(tab){
  if(isOpen(tab)) return;
  turnTo(tab);
  enterPage(panelOf(tab));
}
/* Opens one page and marks it in the side menu and the phone bar. */
function turnTo(tab){
  rememberPage(tab);
  markPage(tab);
  nameTab(tab);
  forgetUnseen();
}
function markPage(tab){
  const bars = [...document.querySelectorAll('#nav-tabs, .bottom-bar')];
  const marked = (bar) => bar.querySelector('.tab-btn.active, .bar-btn.active');
  const from = bars.map(bar => marked(bar) && markPlace(marked(bar), bar));
  document.querySelectorAll('.panel').forEach(p=> p.classList.toggle('active', p.id === 'panel-' + tab));
  document.querySelectorAll('.tab-btn, [data-goto]').forEach(b=>{
    const current = (b.dataset.tab || b.dataset.goto) === tab;
    b.classList.toggle('active', current);
    if(current) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  bars.forEach((bar, i)=>{ if(from[i] && marked(bar)) slideMark(from[i], marked(bar), bar); });
}
/* The browser tab and the phone's list of open pages say which page this is. */
function nameTab(tab){
  const title = tab === 'overview' ? 'Overview' : document.querySelector(`#panel-${tab} h1`).textContent;
  document.title = translate(title) + ' · TDA Accounting';
}
/* Draws what the page shows, from the data as it is now. */
function renderPage(tab){
  closeParts(panelOf(tab));
  shortenLists(panelOf(tab));
  if(tab === 'list') renderList();
  if(tab === 'stats'){ renderStats(); renderCalendar(); }
  if(tab === 'tracker') renderTracker();
  if(tab === 'overview'){ changeGreeting(); renderOverview(); }
  if(tab === 'categories') openCategories();
  if(tab === 'accounts'){ closeAccounts(); renderAccountList(); }
  if(tab === 'budgets') renderBudgets();
  if(tab === 'bills'){ resetDueCalendar(); populateBillCategories(); populateBillAccountSelect($('bill-account').value); renderBills(); }
  if(tab === 'recurring'){ populateRecCategorySelect($('rec-category').value); populateRecAccountSelect($('rec-account').value); renderRecurringList(); }
  if(tab === 'add'){ populateCategories($('f-category').value); populateAccountsSelect($('f-account').value); refreshToAccounts(); }
  if(tab === 'report') showReportSettings();
  if(tab === 'profile') renderProfile();
  if(tab === 'settings') renderSettings();
  if(tab === 'admin'){
    $('admin-not-ready').style.display = isSupabaseConfigured ? 'none' : '';
    if(isSupabaseConfigured && !state.adminOwesStep){ renderAdminUsers(); renderAdminNotifList(); }
    admRenderLog();
  }
  drawCharts(panelOf(tab));
}
function openPage(tab, scroll = 0){
  // Pressing the page that is already open brings its top back.
  const again = isOpen(tab);
  if(!again) turnTo(tab);
  renderPage(tab);
  closeNavMenu();
  window.scrollTo({top:scroll, behavior: again ? scrollStyle() : 'auto'});
  // Drawn and scrolled into place, but not painted yet.
  if(!again) enterPage(panelOf(tab));
}
/* Fills the page that was open before a refresh, once the data has loaded. */
export function renderOpenPage(){
  const tab = document.querySelector('.panel.active').id.slice('panel-'.length);
  nameTab(tab);
  renderPage(tab);
}
/* Brings a form into view, needed on phones where it sits below the list. */
export function jumpToForm(titleId, fieldId){
  showPartWith($(fieldId), true);
  $(titleId).closest('.card').scrollIntoView({block:'start', behavior:scrollStyle()});
  $(fieldId).focus({preventScroll:true});
}

export function setupNavigation() {
  markPage(startPage());
  setupPageHistory(openPage, ()=>{
    if(closeTopDialog() || closePageViewer()) return true;
    if(!$('nav-tabs').classList.contains('open')) return false;
    closeNavMenu();
    return true;
  });
  document.addEventListener('tda:language', ()=> nameTab(document.querySelector('.panel.active').id.slice('panel-'.length)));

  // Delegated on document, so buttons added later work without their own wiring.
  document.addEventListener('click', (ev)=>{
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
