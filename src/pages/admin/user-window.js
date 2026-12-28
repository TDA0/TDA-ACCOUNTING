// The window with one user's account and entries.
import { loadingHtml, waitOn } from '../../components/loading.js';
import { entriesToCsv } from '../../backup/csv.js';
import { downloadTextFile } from '../../backup/full-backup.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { toast } from '../../components/toast.js';
import { computeStats, statBoxesHtml } from '../../domain/statistics.js';
import { adminCall } from './admin-api.js';
import { deleteUserAccount, loginAsUser, openAdminBanModal, resendConfirmationEmail, signOutUser, toggleUserAdmin, wipeUserData } from './user-actions.js';
import { clearAdminUserEntries, renderAdminUserEntries, setAdminUserEntries } from './user-entries.js';
import { renderAdminUsers, sendAdminResetLink } from './user-list.js';
import { state } from '../../state.js';
import { escapeHtml, formatAmountValue } from '../../utils/amount-input.js';
import { $, setButtonText, todayISO } from '../../utils/format.js';

let admModalReq = 0;

export function resetAdminEntryForm(){
  state.adminEditingId = null;
  setButtonText($('admin-e-save'), 'Add entry');
  $('admin-e-cancel-edit').style.display = 'none';
  $('admin-e-date').value = todayISO();
  $('admin-e-type').value = 'expense';
  $('admin-e-currency').value = 'USD';
  $('admin-e-amount').value = '';
  $('admin-e-rate').value = formatAmountValue(String(state.currentExchangeRate));
  $('admin-e-category').value = '';
  $('admin-e-note').value = '';
}

export async function openAdminUserModal(u){
  const myReq = ++admModalReq;
  state.adminTargetUser = u;
  $('admin-user-modal-title').textContent = '' + (u.email || u.id);
  $('admin-user-modal-sub').textContent = `Joined ${u.created_at ? new Date(u.created_at).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'}) : '—'} · ${u.banned ? 'Banned' : 'Active'}`;
  $('admin-user-meta').innerHTML = `
    <div class="stat-box"><div class="lbl">Email</div><div class="val val-id" translate="no">${escapeHtml(u.email || '—')}</div></div>
    <div class="stat-box"><div class="lbl">User ID</div><div class="val val-id" translate="no">${escapeHtml(u.id)}</div></div>
    <div class="stat-box"><div class="lbl">Email confirmed</div><div class="val">${u.email_confirmed_at ? 'Yes' : 'No'}</div></div>
    <div class="stat-box"><div class="lbl">Last active</div><div class="val">${u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'}) : 'Never'}</div></div>
  `;
  const banBox = $('admin-user-ban-box');
  if(u.banned){
    banBox.style.display = 'block';
    banBox.innerHTML = `<div class="ban-reason-box"><b>Banned</b>${u.ban_reason ? ' — "' + escapeHtml(u.ban_reason) + '"' : ''}${u.ban_until ? ' · until ' + new Date(u.ban_until).toLocaleString('en-US',{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : ' · forever'}</div>`;
  } else {
    banBox.style.display = 'none';
    banBox.innerHTML = '';
  }
  $('admin-btn-ban').style.display = u.banned ? 'none' : '';
  $('admin-btn-unban').style.display = u.banned ? '' : 'none';
  $('admin-btn-login-as').dataset.confirm = '0';
  $('admin-btn-wipe').dataset.confirm = '0';
  $('admin-btn-wipe').textContent = 'Clear all their data';
  $('admin-btn-delete-user').dataset.confirm = '0';
  $('admin-btn-delete-user').textContent = 'Delete account';
  $('admin-btn-toggle-admin').textContent = u.isAdmin ? 'Remove admin' : 'Make admin';
  $('admin-btn-toggle-admin').classList.toggle('danger-quiet', !!u.isAdmin);
  $('admin-btn-toggle-admin').classList.toggle('quiet', !u.isAdmin);
  const admSelf = !!(state.currentUser && u.id === state.currentUser.id);
  ['ban','unban','signout','login-as','delete-user','toggle-admin','wipe'].forEach(k=>{
    const el = $('admin-btn-'+k); el.disabled = admSelf;
    el.title = admSelf ? "You can't do this to your own account" : '';
  });
  $('admin-user-summary').innerHTML = loadingHtml();
  $('admin-user-entries').innerHTML = '';
  clearAdminUserEntries();
  resetAdminEntryForm();
  openModal('modal-admin-user');
  try{
    const res = await adminCall('get_user_data', { userId: u.id });
    if(myReq !== admModalReq) return;   // a different account was opened meanwhile
    setAdminUserEntries((res && res.entries) || [], res && res.entriesUpdatedAt);
    const s = computeStats(state.adminTargetEntries);
    $('admin-user-summary').innerHTML = statBoxesHtml(s);
    renderAdminUserEntries();
  } catch(e){
    if(myReq !== admModalReq) return;
    $('admin-user-summary').innerHTML = `<div class="empty">Couldn't load this account: ${escapeHtml(e.message || String(e))}</div>`;
  }
}

export function setupUserWindow() {
  $('modal-admin-user-close').addEventListener('click', ()=> closeModal('modal-admin-user'));
  $('admin-btn-login-as').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) loginAsUser(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-ban').addEventListener('click', ()=>{
    if(state.adminTargetUser) openAdminBanModal(state.adminTargetUser);
  });
  $('admin-btn-unban').addEventListener('click', async (ev)=>{
    if(!state.adminTargetUser) return;
    const done = waitOn(ev.currentTarget);
    try{
      await adminCall('unban_user', { userId: state.adminTargetUser.id });
      toast('User unbanned');
      const u = state.adminTargetUser;
      u.banned = false; u.ban_reason = null; u.ban_until = null;
      openAdminUserModal(u);
      renderAdminUsers();
    } catch(e){ toast(e.message || 'Unban failed', true); }
    done();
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
  $('admin-btn-reset-link').addEventListener('click', async (ev)=>{
    if(state.adminTargetUser) await sendAdminResetLink(state.adminTargetUser, ev.currentTarget);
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
