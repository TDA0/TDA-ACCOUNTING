import { waitOn } from '../../components/loading.js';
import { state } from '../../state.js';
import { supabaseClient } from '../../config.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { csvEscape } from '../../backup/csv.js';
import { downloadTextFile } from '../../backup/full-backup.js';
import { toast } from '../../components/toast.js';
import { getOnlineUserIds } from '../../services/presence.js';
import { loginAsUser, openAdminBanModal, signOutUser } from './user-actions.js';
import { admBulkUI, admSel } from './bulk-actions.js';
import { adminCall } from './admin-api.js';
import { admAgo, admDate } from './dates.js';
import { renderSignupsChart, adminSummaryHtml } from './user-figures.js';
import { openAdminUserModal } from './user-window.js';

function adminBadgeHtml(u){
  const adminTag = u.isAdmin ? '<span class="sync-badge admin">Admin</span> ' : '';
  if(u.banned) return adminTag + '<span class="sync-badge banned"><span class="dot"></span>Banned</span>';
  if(u.email_confirmed_at === false || (u.email_confirmed_at === null && 'email_confirmed_at' in u)) {
    return adminTag + '<span class="sync-badge pending"><span class="dot"></span>Unconfirmed</span>';
  }
  return adminTag + '<span class="sync-badge cloud"><span class="dot"></span>Active</span>';
}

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
  if(mode === 'unconfirmed') return list.filter(u=> u.email_confirmed_at === false || u.email_confirmed_at === null);
  return list;
}

let admReq = 0, admShown = 25, admT, admNarrowed = false;
function admCloseMenus(){ document.querySelectorAll('.adm-menu').forEach(m=> m.hidden = true); document.documentElement.classList.remove('adm-menu-open'); }

export async function renderAdminUsers(serverQuery){
  const wrap = $('admin-users-list'), my = ++admReq;
  if(!state.adminUsersCache.length) wrap.innerHTML = Array(5).fill('<div class="adm-skel"></div>').join('');
  try{
    const query = serverQuery === true ? $('admin-user-search').value.trim() : '';
    admNarrowed = !!query;
    const res = await adminCall('list_users', { query });
    if(my !== admReq) return;            // a newer request superseded this one
    state.adminUsersCache = (res && res.users) || [];
  } catch(e){
    if(my !== admReq) return;
    wrap.innerHTML = `<div class="empty">Couldn't load users: ${escapeHtml(e.message || String(e))}</div>`;
    $('admin-summary-grid').innerHTML = ''; $('admin-growth-chart').innerHTML = '';
    return;
  }
  $('admin-updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  $('admin-summary-grid').innerHTML = adminSummaryHtml(state.adminUsersCache);
  renderSignupsChart($('admin-growth-chart'), state.adminUsersCache);
  admPaint();
}

export function admPaint(){
  const wrap = $('admin-users-list'), all = state.adminUsersCache;
  const filterEl = $('admin-user-filter');
  [['all','All accounts'],['active','Active'],['banned','Banned'],['unconfirmed','Unconfirmed'],['admins','Admins'],['online','Online now']]
    .forEach(([v,l])=>{ const o = filterEl.querySelector(`option[value="${v}"]`); if(o) o.textContent = `${l} (${filterAdminUsers(all, v).length})`; });
  const q = $('admin-user-search').value.trim().toLowerCase();
  let view = filterAdminUsers(all, filterEl.value);
  if(q) view = view.filter(u => (u.email||'').toLowerCase().includes(q) || String(u.id).toLowerCase().includes(q));
  view = sortAdminUsers(view, $('admin-user-sort').value);
  state.admViewIds = view.map(u => u.id);
  const known = new Set(all.map(u => u.id)); admSel.forEach(id => { if(!known.has(id)) admSel.delete(id); });
  admBulkUI();
  $('admin-result-count').textContent = all.length ? `Showing ${Math.min(admShown, view.length)} of ${view.length} account${view.length===1?'':'s'}` : '';
  if(!all.length){ wrap.innerHTML = '<div class="empty">No users found.</div>'; return; }
  if(!view.length){ wrap.innerHTML = '<div class="empty">No accounts match your search or filter.</div>'; return; }
  const onl = new Set(getOnlineUserIds()), me = state.currentUser && state.currentUser.id;
  const row = u => {
    const self = u.id === me, on = onl.has(u.id);
    return `
    <div class="admin-user-row${admSel.has(u.id) ? ' is-sel' : ''}" data-id="${escapeHtml(u.id)}">
      <div class="au-left">
        <input type="checkbox" class="adm-chk" aria-label="Select ${escapeHtml(u.email || 'user')}"${admSel.has(u.id) ? ' checked' : ''}>
        <div class="au-avatar${u.banned ? ' is-banned' : ''}">${escapeHtml((u.email||'?').charAt(0).toUpperCase())}${on ? '<i class="adm-on" title="Online now"></i>' : ''}</div>
        <div>
          <div class="au-email"><span translate="no">${escapeHtml(u.email || '(no email)')}</span>${self ? ' <span class="adm-you">You</span>' : ''} ${adminBadgeHtml(u)}</div>
          <div class="au-meta">Joined ${admDate(u.created_at)} · Active ${admAgo(u.last_sign_in_at)} · ${Number(u.entryCount)||0} entries</div>
          ${u.banned && u.ban_reason ? `<div class="au-ban-reason"><span translate="no">“${escapeHtml(u.ban_reason)}”</span>${u.ban_until ? ' · until ' + admDate(u.ban_until) : ' · forever'}</div>` : ''}
        </div>
      </div>
      <div class="au-actions">
        <button class="btn small primary admin-view-btn" type="button">Manage</button>
        <div class="adm-menu-wrap">
          <button class="btn small quiet adm-menu-btn" type="button" aria-label="More actions" aria-haspopup="true">⋯</button>
          <div class="adm-menu" hidden>
            ${self ? '' : '<button type="button" class="admin-login-as-btn">Log in as user</button>'}
            <button type="button" class="admin-reset-btn">Send reset link</button>
            ${self ? '' : '<button type="button" class="admin-signout-btn">Sign out everywhere</button>'}
            ${self ? '' : (u.banned ? '<button type="button" class="admin-unban-btn">Unban user</button>' : '<button type="button" class="admin-ban-btn danger">Ban user…</button>')}
          </div>
        </div>
      </div>
    </div>`;
  };
  const left = view.length - admShown;
  wrap.innerHTML = view.slice(0, admShown).map(row).join('') +
    (left > 0 ? `<button type="button" class="btn quiet adm-more">Show ${Math.min(25,left)} more · ${left} remaining</button>` : '');
}

// Sends a password-reset email — the standard Supabase client call, no
// admin privileges required (and none needed: this never reveals a
// password, it only lets the user choose a new one via a signed link).
export async function sendAdminResetLink(u, btnEl){
  if(!u.email){ toast('This account has no email on file', true); return; }
  const done = waitOn(btnEl);
  try{
    const { error } = await supabaseClient.auth.resetPasswordForEmail(u.email, {
      redirectTo: location.origin + location.pathname
    });
    if(error) throw error;
    toast('Reset link sent to ' + u.email);
  } catch(e){ toast(e.message || 'Could not send reset link', true); }
  done();
}

export function setupUserList() {
  // One delegated handler for every row action (rows are re-rendered often).
  $('admin-users-list').addEventListener('click', async (ev)=>{
    const b = ev.target.closest('button'); if(!b) return;
    if(b.classList.contains('adm-more')){ admShown += 25; admPaint(); return; }
    if(b.classList.contains('adm-menu-btn')){
      const m = b.nextElementSibling, wasOpen = !m.hidden;
      admCloseMenus(); m.hidden = wasOpen; document.documentElement.classList.toggle('adm-menu-open', !wasOpen); return;
    }
    const rowEl = b.closest('.admin-user-row');
    const u = rowEl && state.adminUsersCache.find(x => x.id === rowEl.dataset.id);
    if(!u) return;
    const c = b.classList;
    admCloseMenus();
    if(c.contains('admin-login-as-btn')){ await loginAsUser(u, b); return; }
    if(c.contains('admin-view-btn')) openAdminUserModal(u);
    else if(c.contains('admin-reset-btn')) await sendAdminResetLink(u);
    else if(c.contains('admin-signout-btn')) await signOutUser(u, b);
    else if(c.contains('admin-ban-btn')) openAdminBanModal(u);
    else if(c.contains('admin-unban-btn')){
      try{ await adminCall('unban_user', { userId: u.id }); toast('User unbanned'); renderAdminUsers(); }
      catch(e){ toast(e.message || 'Unban failed', true); }
    }
  });
  document.addEventListener('click', (ev)=>{ if(!ev.target.closest('.adm-menu-wrap')) admCloseMenus(); });
  document.addEventListener('keydown', (ev)=>{
    if(ev.key === 'Escape') admCloseMenus();
    if(ev.key === '/' && $('panel-admin').classList.contains('active') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){
      ev.preventDefault(); $('admin-user-search').focus();
    }
  });
  $('admin-refresh-users').addEventListener('click', async (ev)=>{
    const done = waitOn(ev.currentTarget);
    await renderAdminUsers();
    done();
  });
  $('admin-user-search').addEventListener('input', ()=>{ clearTimeout(admT); admT = setTimeout(()=>{ admShown = 25; if(admNarrowed && !$('admin-user-search').value.trim()) renderAdminUsers(); else admPaint(); }, 150); });
  $('admin-user-search').addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter') renderAdminUsers(true); });
  ['sort','filter'].forEach(k => $('admin-user-'+k).addEventListener('change', ()=>{ admShown = 25; admPaint(); }));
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
