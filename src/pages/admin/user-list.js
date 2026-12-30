// The list of accounts: searching, filtering and sorting it, and what each row can do.
import { plainError } from '../../services/plain-error.js';
import { waitOn } from '../../components/loading.js';
import { glide } from '../../components/glide.js';
import { play, scrollStyle } from '../../components/motion.js';
import { setupJumpBar } from '../../components/jump-bar.js';
import { state } from '../../state.js';
import { supabaseClient } from '../../config.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { csvEscape } from '../../backup/csv.js';
import { downloadTextFile } from '../../backup/full-backup.js';
import { robotCheck } from '../../services/robot-check.js';
import { toast } from '../../components/toast.js';
import { getOnlineUserIds } from '../../services/presence.js';
import { loginAsUser, openAdminBanModal, signOutUser } from './user-actions.js';
import { admBulkUI, admSel } from './bulk-actions.js';
import { adminCall } from './admin-api.js';
import { renderSignupsChart, renderAdminSummary, renderWhoIsOnline } from './user-figures.js';
import { countEntries, isUnconfirmed, userRowHtml } from './user-row.js';
import { closeRowMenus, setupRowMenus, toggleRowMenu } from './row-menu.js';
import { askPhotosAgain, loadPhotos } from './user-photos.js';
import { openAdminUserModal } from './user-window.js';

function sortAdminUsers(list, mode){
  const sorted = list.slice();
  switch(mode){
    case 'joined-asc': sorted.sort((a,b)=> (a.created_at||'').localeCompare(b.created_at||'')); break;
    case 'entries-desc': sorted.sort((a,b)=> (b.entryCount||0) - (a.entryCount||0)); break;
    case 'email-asc': sorted.sort((a,b)=> (a.email||'').localeCompare(b.email||'')); break;
    case 'lastseen-desc': sorted.sort((a,b)=> (b.last_sign_in_at||'').localeCompare(a.last_sign_in_at||'')); break;
    case 'joined-desc':
    default: sorted.sort((a,b)=> (b.created_at||'').localeCompare(a.created_at||''));
  }
  return sorted;
}

function filterAdminUsers(list, mode){
  if(mode === 'admins') return list.filter(u=>u.isAdmin);
  if(mode === 'online'){ const on = new Set(getOnlineUserIds()); return list.filter(u=>on.has(u.id)); }
  if(mode === 'active') return list.filter(u=>!u.banned);
  if(mode === 'banned') return list.filter(u=>u.banned);
  if(mode === 'unconfirmed') return list.filter(isUnconfirmed);
  return list;
}

const MORE = 25; // rows added by "Show more"
// Rows shown at first. On a wide screen the list stands beside other cards, so there is room for more.
const first = () => (matchMedia('(min-width: 1200px)').matches ? 15 : 10);
let admReq = 0, admShown = first(), admT, admFilter = 'all';

/* What the page shows while there is no list: the skeleton of one, or why there is none. */
function showNoList(html, loading){
  $('admin-users-list').innerHTML = html;
  $('admin-summary').hidden = !loading;
  $('admin-part-growth').hidden = !loading;
}

export async function renderAdminUsers(){
  const my = ++admReq;
  if(!state.adminUsersCache.length) showNoList('<div class="adm-skel"></div>'.repeat(5), true);
  try{
    const res = await adminCall('list_users', { query: '' });
    if(my !== admReq) return;            // a newer request superseded this one
    state.adminUsersCache = (res && res.users) || [];
    askPhotosAgain();
  } catch(e){
    if(my !== admReq) return;
    showNoList(`<div class="empty adm-failed"><p>Couldn't load users: ${escapeHtml(plainError(e))}</p><button type="button" class="btn small quiet adm-retry">Try again</button></div>`, false);
    return;
  }
  $('admin-part-growth').hidden = false;
  $('admin-updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  renderAdminSummary(state.adminUsersCache);
  renderSignupsChart($('admin-growth-chart'), state.adminUsersCache);
  admPaint();
}

/* Someone came online or left: only what says so changes, so an open menu stays open. */
export function admShowOnline(){
  if(!state.adminUsersCache.length) return;
  renderWhoIsOnline(state.adminUsersCache);
  if(admFilter === 'online'){ admPaint(); return; }
  paintFilters();
  const online = new Set(getOnlineUserIds());
  $('admin-users-list').querySelectorAll('.admin-user-row').forEach(row => {
    const dot = row.querySelector('.adm-on');
    if(online.has(row.dataset.id) === !!dot) return;
    if(dot) dot.remove();
    else row.querySelector('.au-avatar').insertAdjacentHTML('beforeend', '<i class="adm-on" title="Online now"></i>');
  });
}

function paintFilters(){
  $('admin-user-filter').querySelectorAll('button').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.filter === admFilter));
    b.querySelector('b').textContent = filterAdminUsers(state.adminUsersCache, b.dataset.filter).length;
  });
}

const arrive = (rows) => rows.forEach((row, i) => play(row, [{ opacity: 0, translate: '0 10px' }, {}], { delay: Math.min(i, 8) * 35 }));

/* `moving` when the person asked for another order or choice: the rows glide or arrive. */
export function admPaint({ moving = false } = {}){
  const wrap = $('admin-users-list'), all = state.adminUsersCache;
  paintFilters();
  const q = $('admin-user-search').value.trim().toLowerCase();
  let view = filterAdminUsers(all, admFilter);
  if(q) view = view.filter(u => (u.email||'').toLowerCase().includes(q) || String(u.id).toLowerCase().includes(q));
  view = sortAdminUsers(view, $('admin-user-sort').value);
  state.admViewIds = view.map(u => u.id);
  const known = new Set(all.map(u => u.id)); admSel.forEach(id => { if(!known.has(id)) admSel.delete(id); });
  admBulkUI();
  $('admin-result-count').textContent = all.length ? `Showing ${Math.min(admShown, view.length)} of ${view.length} account${view.length===1?'':'s'}` : '';
  if(!view.length){ wrap.innerHTML = `<div class="empty">${all.length ? 'No accounts match your search or filter.' : 'No users found.'}</div>`; return; }
  const online = new Set(getOnlineUserIds()), me = state.currentUser && state.currentUser.id;
  const most = Math.max(...all.map(countEntries));
  const left = view.length - admShown;
  loadPhotos(view.slice(0, admShown).map(u => u.id));
  const draw = () => {
    wrap.innerHTML = view.slice(0, admShown).map(u => userRowHtml(u, { self: u.id === me, online: online.has(u.id), selected: admSel.has(u.id), most })).join('') +
      (left > 0 ? `<button type="button" class="btn quiet adm-more">Show ${Math.min(MORE,left)} more · ${left} remaining</button>` : '');
  };
  if(!moving){ draw(); return; }
  const shown = () => [...wrap.querySelectorAll('.admin-user-row')].map(row => row.dataset.id).sort().join();
  const before = shown();
  glide(wrap, draw); // when the same rows only changed places
  if(shown() !== before) arrive([...wrap.querySelectorAll('.admin-user-row')]);
}

// Sends a password-reset email — the standard Supabase client call, no
// admin privileges required (and none needed: this never reveals a
// password, it only lets the user choose a new one via a signed link).
export async function sendAdminResetLink(u, btnEl){
  if(!u.email){ toast('This account has no email on file', true); return; }
  const done = waitOn(btnEl);
  try{
    const { error } = await supabaseClient.auth.resetPasswordForEmail(u.email, {
      redirectTo: location.origin + location.pathname, ...await robotCheck()
    });
    if(error) throw error;
    toast('Reset link sent to ' + u.email);
  } catch(e){ toast(plainError(e, 'Could not send reset link'), true); }
  done();
}

export function setupUserList() {
  // One delegated handler for every row action (rows are re-rendered often).
  $('admin-users-list').addEventListener('click', async (ev)=>{
    const b = ev.target.closest('button'); if(!b) return;
    if(b.classList.contains('adm-retry')){ renderAdminUsers(); return; }
    if(b.classList.contains('adm-more')){
      const from = admShown;
      admShown += MORE;
      admPaint();
      const added = [...$('admin-users-list').querySelectorAll('.admin-user-row')].slice(from);
      arrive(added);
      added[0]?.querySelector('.admin-view-btn').focus({ preventScroll: true }); // the button that was pressed is gone
      return;
    }
    if(b.classList.contains('adm-menu-btn')){ toggleRowMenu(b); return; }
    const rowEl = b.closest('.admin-user-row');
    const u = rowEl && state.adminUsersCache.find(x => x.id === rowEl.dataset.id);
    if(!u) return;
    const c = b.classList;
    if(!c.contains('admin-view-btn')) b.closest('.adm-menu-wrap').querySelector('.adm-menu-btn').focus({ preventScroll: true }); // a window that opens gives the focus back to it
    closeRowMenus();
    if(c.contains('admin-login-as-btn')){ await loginAsUser(u, b); return; }
    if(c.contains('admin-view-btn')) openAdminUserModal(u);
    else if(c.contains('admin-reset-btn')) await sendAdminResetLink(u);
    else if(c.contains('admin-signout-btn')) await signOutUser(u, b);
    else if(c.contains('admin-ban-btn')) openAdminBanModal(u);
    else if(c.contains('admin-unban-btn')){
      try{ await adminCall('unban_user', { userId: u.id }); toast('User unbanned'); renderAdminUsers(); }
      catch(e){ toast(plainError(e, 'Unban failed'), true); }
    }
  });
  setupRowMenus();
  setupJumpBar($('admin-jump'));
  $('admin-online-people').addEventListener('click', (ev)=>{
    const face = ev.target.closest('.adm-face');
    const u = face && state.adminUsersCache.find(x => x.id === face.dataset.id);
    if(u) openAdminUserModal(u);
  });
  document.addEventListener('keydown', (ev)=>{
    if(ev.key === '/' && !document.querySelector('.modal-overlay.open') && $('panel-admin').classList.contains('active') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){
      ev.preventDefault(); $('admin-user-search').focus();
    }
  });
  $('admin-refresh-users').addEventListener('click', async (ev)=>{
    const done = waitOn(ev.currentTarget);
    await renderAdminUsers();
    done();
  });
  // Every account is loaded already, so the search never asks the server: the figures stay those of all accounts.
  const search = ()=>{ clearTimeout(admT); admShown = first(); admPaint(); };
  $('admin-user-search').addEventListener('input', ()=>{ clearTimeout(admT); admT = setTimeout(search, 150); });
  $('admin-user-search').addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter') search(); });
  $('admin-user-sort').addEventListener('change', ()=>{ admShown = first(); admPaint({ moving: true }); });
  $('admin-user-filter').addEventListener('click', (ev)=>{
    const chip = ev.target.closest('button');
    if(!chip || chip.dataset.filter === admFilter) return;
    admFilter = chip.dataset.filter;
    admShown = first();
    admPaint({ moving: true });
    chip.scrollIntoView({ behavior: scrollStyle(), block: 'nearest', inline: 'center' });
  });
  $('admin-export-users').addEventListener('click', ()=>{
    if(!state.adminUsersCache.length){ toast('No users loaded yet', true); return; }
    const header = ['email','user_id','joined','last_active','banned','email_confirmed','entry_count'];
    const rows = state.adminUsersCache.map(u => [
      u.email || '', u.id, u.created_at || '', u.last_sign_in_at || '',
      u.banned ? 'yes' : 'no', (u.email_confirmed_at ? 'yes' : 'no'), u.entryCount ?? 0
    ].map(csvEscape).join(','));
    downloadTextFile(`users-${todayISO()}.csv`, header.join(',') + '\n' + rows.join('\n'));
  });
}
