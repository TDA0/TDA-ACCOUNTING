import { state } from '../../state.js';
import { isSupabaseConfigured, supabaseClient } from '../../config.js';
import { MONTH_NAMES } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml, formatAmountValue } from '../../utils/amount-input.js';
import { csvEscape, entriesToCsv } from '../../backup/csv.js';
import { downloadTextFile } from '../../backup/full-backup.js';
import { toast } from '../../components/toast.js';
import { getOnlineUserIds } from '../../services/presence.js';
import { deleteUserAccount, loginAsUser, openAdminBanModal, resendConfirmationEmail, signOutUser, toggleUserAdmin, wipeUserData } from './user-actions.js';
import { adminCall } from './activity-log.js';
import { admBulkUI, admSel } from './bulk-actions.js';
import { renderAdminUserEntries } from './user-entries.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { computeStats, statBoxesHtml } from '../../domain/statistics.js';
import { renderProfile } from '../profile/profile.js';

export async function checkAdminAccess(){
  state.isAdminUser = false;
  if(isSupabaseConfigured && supabaseClient && state.currentUser){
    try{
      let res;
      try{ res = await adminCall('whoami'); }
      catch(e){ await new Promise(r=>setTimeout(r,900)); res = await adminCall('whoami'); }
      state.isAdminUser = !!(res && res.isAdmin);
    } catch(e){
      state.isAdminUser = false;
    }
  }
  if(!state.isAdminUser && $('panel-admin').classList.contains('active')){
    document.querySelector('.tab-btn[data-tab="add"]').click();
  }
  // Admin status resolves async (server round-trip), after the profile
  // tab may have already rendered without it — refresh so the 🛠️ Admin
  // label (and the "Open Admin panel" button next to it) on the profile
  // appears/disappears the moment we know for sure. The admin tab now
  // lives only on the profile page, not in the main nav bar.
  if($('panel-profile')) renderProfile();
}

function adminBadgeHtml(u){
  const adminTag = u.isAdmin ? '<span class="sync-badge admin">🛠️ Admin</span> ' : '';
  if(u.banned) return adminTag + '<span class="sync-badge banned"><span class="dot"></span>Banned</span>';
  if(u.email_confirmed_at === false || (u.email_confirmed_at === null && 'email_confirmed_at' in u)) {
    return adminTag + '<span class="sync-badge" style="background:rgba(169,128,63,0.15);color:var(--brass);"><span class="dot"></span>Unconfirmed</span>';
  }
  return adminTag + '<span class="sync-badge cloud"><span class="dot"></span>Active</span>';
}

export function adminSummaryHtml(list){
  const total = list.length;
  const banned = list.filter(u=>u.banned).length;
  const unconfirmed = list.filter(u=> u.email_confirmed_at === false || u.email_confirmed_at === null).length;
  const totalEntries = list.reduce((n,u)=> n + (Number(u.entryCount)||0), 0);
  const onlineIds = new Set(getOnlineUserIds());
  const onlineCount = list.filter(u=>onlineIds.has(u.id)).length;
  const now = new Date();
  const weekAgo = new Date(now); weekAgo.setDate(weekAgo.getDate()-7);
  const monthAgo = new Date(now); monthAgo.setMonth(monthAgo.getMonth()-1);
  const newWeek = list.filter(u=> u.created_at && new Date(u.created_at) >= weekAgo).length;
  const newMonth = list.filter(u=> u.created_at && new Date(u.created_at) >= monthAgo).length;
  const avgEntries = total ? Math.round(totalEntries / total) : 0;
  const mostActive = list.slice().sort((a,b)=>(b.entryCount||0)-(a.entryCount||0))[0];
  return `
    <div class="stat-box"><div class="lbl">Total accounts</div><div class="val">${total}</div></div>
    <div class="stat-box income"><div class="lbl">🟢 Online now</div><div class="val">${onlineCount}${isSupabaseConfigured ? '' : '<br><span style="font-size:10px;color:var(--muted);font-weight:500;">needs cloud sync</span>'}</div></div>
    <div class="stat-box"><div class="lbl">Active accounts</div><div class="val">${total - banned}</div></div>
    <div class="stat-box expense"><div class="lbl">Banned</div><div class="val">${banned}</div></div>
    <div class="stat-box"><div class="lbl">Unconfirmed email</div><div class="val">${unconfirmed}</div></div>
    <div class="stat-box income"><div class="lbl">New this week</div><div class="val">${newWeek}</div></div>
    <div class="stat-box income"><div class="lbl">New this month</div><div class="val">${newMonth}</div></div>
    <div class="stat-box"><div class="lbl">Total entries (all users)</div><div class="val">${totalEntries}</div></div>
    <div class="stat-box"><div class="lbl">Avg entries / user</div><div class="val">${avgEntries}</div></div>
    <div class="stat-box"><div class="lbl">Most active user</div><div class="val" style="font-size:13px;">${mostActive && mostActive.entryCount ? escapeHtml(mostActive.email||mostActive.id) + '<br><span style="font-size:11px;color:var(--muted);">'+(Number(mostActive.entryCount)||0)+' entries</span>' : '—'}</div></div>
  `;
}

function adminGrowthChartHtml(list){
  const now = new Date();
  const months = [];
  for(let i=5;i>=0;i--){ months.push(new Date(now.getFullYear(), now.getMonth()-i, 1)); }
  const counts = months.map(d=> list.filter(u=>{
    if(!u.created_at) return false;
    const c = new Date(u.created_at);
    return c.getFullYear() === d.getFullYear() && c.getMonth() === d.getMonth();
  }).length);
  const max = Math.max(1, ...counts);
  return `
    <div class="bars" style="height:110px;">
      ${months.map((d,i)=>{
        const h = Math.max(2, Math.round((counts[i]/max)*80));
        return `
          <div class="bar-col">
            <div class="bar-pair"><span class="adm-bv">${counts[i]||''}</span><div class="bar inc" style="height:${h}px;" title="${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}: ${counts[i]} new"></div></div>
            <div class="bl">${MONTH_NAMES[d.getMonth()].slice(0,3)}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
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
function admDate(iso){ return iso ? new Date(iso).toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'}) : '—'; }
export function admAgo(iso){
  if(!iso) return 'never';
  const m = (Date.now() - new Date(iso)) / 60000;
  if(m < 1) return 'just now'; if(m < 60) return Math.floor(m) + 'm ago';
  if(m < 1440) return Math.floor(m/60) + 'h ago'; if(m < 43200) return Math.floor(m/1440) + 'd ago';
  return admDate(iso);
}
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
    wrap.innerHTML = `<div class="empty">⚠️ Couldn't load users: ${escapeHtml(e.message || String(e))}</div>`;
    $('admin-summary-grid').innerHTML = ''; $('admin-growth-chart').innerHTML = '';
    return;
  }
  $('admin-updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  $('admin-summary-grid').innerHTML = adminSummaryHtml(state.adminUsersCache);
  $('admin-growth-chart').innerHTML = adminGrowthChartHtml(state.adminUsersCache);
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
          <div class="au-email">${escapeHtml(u.email || '(no email)')}${self ? ' <span class="adm-you">You</span>' : ''} ${adminBadgeHtml(u)}</div>
          <div class="au-meta">Joined ${admDate(u.created_at)} · Active ${admAgo(u.last_sign_in_at)} · ${Number(u.entryCount)||0} entries</div>
          ${u.banned && u.ban_reason ? `<div class="au-ban-reason">“${escapeHtml(u.ban_reason)}”${u.ban_until ? ' · until ' + admDate(u.ban_until) : ' · forever'}</div>` : ''}
        </div>
      </div>
      <div class="au-actions">
        <button class="btn small brass admin-view-btn" type="button">Manage</button>
        <div class="adm-menu-wrap">
          <button class="btn small subtle adm-menu-btn" type="button" aria-label="More actions" aria-haspopup="true">⋯</button>
          <div class="adm-menu" hidden>
            ${self ? '' : '<button type="button" class="admin-login-as-btn">🔓 Log in as user</button>'}
            <button type="button" class="admin-reset-btn">🔑 Send reset link</button>
            ${self ? '' : '<button type="button" class="admin-signout-btn">🚪 Sign out everywhere</button>'}
            ${self ? '' : (u.banned ? '<button type="button" class="admin-unban-btn">✅ Unban user</button>' : '<button type="button" class="admin-ban-btn danger">⛔ Ban user…</button>')}
          </div>
        </div>
      </div>
    </div>`;
  };
  const left = view.length - admShown;
  wrap.innerHTML = view.slice(0, admShown).map(row).join('') +
    (left > 0 ? `<button type="button" class="btn subtle adm-more">Show ${Math.min(25,left)} more · ${left} remaining</button>` : '');
}

// Sends a password-reset email — the standard Supabase client call, no
// admin privileges required (and none needed: this never reveals a
// password, it only lets the user choose a new one via a signed link).
async function sendAdminResetLink(u){
  if(!u.email){ toast('This account has no email on file', true); return; }
  try{
    const { error } = await supabaseClient.auth.resetPasswordForEmail(u.email, {
      redirectTo: location.origin + location.pathname
    });
    if(error) throw error;
    toast('Reset link sent to ' + u.email);
  } catch(e){ toast(e.message || 'Could not send reset link', true); }
}

export function resetAdminEntryForm(){
  state.adminEditingId = null;
  $('admin-e-save').textContent = '➕ Add entry';
  $('admin-e-cancel-edit').style.display = 'none';
  $('admin-e-date').value = todayISO();
  $('admin-e-type').value = 'expense';
  $('admin-e-currency').value = 'USD';
  $('admin-e-amount').value = '';
  $('admin-e-rate').value = formatAmountValue(String(state.currentExchangeRate));
  $('admin-e-category').value = '';
  $('admin-e-note').value = '';
}

let admModalReq = 0;
export async function openAdminUserModal(u){
  const myReq = ++admModalReq;
  state.adminTargetUser = u;
  $('admin-user-modal-title').textContent = '👤 ' + (u.email || u.id);
  $('admin-user-modal-sub').textContent = `Joined ${u.created_at ? new Date(u.created_at).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'}) : '—'} · ${u.banned ? 'Banned' : 'Active'}`;
  $('admin-user-meta').innerHTML = `
    <div class="stat-box"><div class="lbl">Email</div><div class="val" style="font-size:13px;word-break:break-word;">${escapeHtml(u.email || '—')}</div></div>
    <div class="stat-box"><div class="lbl">User ID</div><div class="val" style="font-size:11px;word-break:break-all;">${escapeHtml(u.id)}</div></div>
    <div class="stat-box"><div class="lbl">Email confirmed</div><div class="val">${u.email_confirmed_at ? '✅ Yes' : '❌ No'}</div></div>
    <div class="stat-box"><div class="lbl">Last active</div><div class="val" style="font-size:13px;">${u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'}) : 'Never'}</div></div>
  `;
  const banBox = $('admin-user-ban-box');
  if(u.banned){
    banBox.style.display = 'block';
    banBox.innerHTML = `<div class="ban-reason-box">⛔ <b>Banned</b>${u.ban_reason ? ' — "' + escapeHtml(u.ban_reason) + '"' : ''}${u.ban_until ? ' · until ' + new Date(u.ban_until).toLocaleString('en-US',{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : ' · forever'}</div>`;
  } else {
    banBox.style.display = 'none';
    banBox.innerHTML = '';
  }
  $('admin-btn-ban').style.display = u.banned ? 'none' : '';
  $('admin-btn-unban').style.display = u.banned ? '' : 'none';
  $('admin-btn-login-as').dataset.confirm = '0';
  $('admin-btn-wipe').dataset.confirm = '0';
  $('admin-btn-wipe').textContent = '🧹 Clear all their data';
  $('admin-btn-delete-user').dataset.confirm = '0';
  $('admin-btn-delete-user').textContent = '🗑️ Delete account';
  $('admin-btn-toggle-admin').textContent = u.isAdmin ? '🛠️ Remove admin' : '🛠️ Make admin';
  $('admin-btn-toggle-admin').classList.toggle('ghost', !!u.isAdmin);
  $('admin-btn-toggle-admin').classList.toggle('subtle', !u.isAdmin);
  const admSelf = !!(state.currentUser && u.id === state.currentUser.id);
  ['ban','unban','signout','login-as','delete-user','toggle-admin','wipe'].forEach(k=>{
    const el = $('admin-btn-'+k); el.disabled = admSelf;
    el.title = admSelf ? "You can't do this to your own account" : '';
  });
  $('admin-user-summary').innerHTML = '<div class="stat-box"><div class="lbl">Loading</div><div class="val">…</div></div>';
  $('admin-user-entries').innerHTML = '';
  resetAdminEntryForm();
  openModal('modal-admin-user');
  try{
    const res = await adminCall('get_user_data', { userId: u.id });
    if(myReq !== admModalReq) return;   // a different account was opened meanwhile
    state.adminTargetEntries = (res && res.entries) || [];
    state.adminSavedEntries = JSON.parse(JSON.stringify(state.adminTargetEntries));
    const s = computeStats(state.adminTargetEntries);
    $('admin-user-summary').innerHTML = statBoxesHtml(s);
    renderAdminUserEntries();
  } catch(e){
    $('admin-user-summary').innerHTML = `<div class="empty">⚠️ Couldn't load this account: ${escapeHtml(e.message || String(e))}</div>`;
  }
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
  $('admin-refresh-users').addEventListener('click', ()=> renderAdminUsers());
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
  $('modal-admin-user-close').addEventListener('click', ()=> closeModal('modal-admin-user'));
  $('admin-btn-login-as').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) loginAsUser(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-ban').addEventListener('click', ()=>{
    if(state.adminTargetUser) openAdminBanModal(state.adminTargetUser);
  });
  $('admin-btn-unban').addEventListener('click', async ()=>{
    if(!state.adminTargetUser) return;
    try{
      await adminCall('unban_user', { userId: state.adminTargetUser.id });
      toast('User unbanned');
      const u = state.adminTargetUser;
      u.banned = false; u.ban_reason = null; u.ban_until = null;
      openAdminUserModal(u);
      renderAdminUsers();
    } catch(e){ toast(e.message || 'Unban failed', true); }
  });
  $('admin-btn-wipe').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) wipeUserData(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-signout').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) signOutUser(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-copy-id').addEventListener('click', async ()=>{
    if(!state.adminTargetUser) return;
    try{ await navigator.clipboard.writeText(state.adminTargetUser.id); toast('User ID copied'); }
    catch(e){ toast('Could not copy — select it manually', true); }
  });
  $('admin-btn-export-entries').addEventListener('click', ()=>{
    if(!state.adminTargetUser) return;
    if(!state.adminTargetEntries.length){ toast('This user has no entries', true); return; }
    downloadTextFile(`entries-${(state.adminTargetUser.email||state.adminTargetUser.id)}-${todayISO()}.csv`, entriesToCsv(state.adminTargetEntries));
  });
  $('admin-btn-reset-link').addEventListener('click', async ()=>{
    if(state.adminTargetUser) await sendAdminResetLink(state.adminTargetUser);
  });
  $('admin-btn-resend-confirm').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) resendConfirmationEmail(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-toggle-admin').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) toggleUserAdmin(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-delete-user').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) deleteUserAccount(state.adminTargetUser, ev.currentTarget);
  });
}
