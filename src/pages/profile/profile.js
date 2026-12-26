import { myProfile, state } from '../../state.js';
import { isSupabaseConfigured, supabaseClient } from '../../config.js';
import { finishPendingSaves } from '../../services/storage.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { totalBalance } from '../../domain/balances.js';
import { currentJobTitle } from './profile-data.js';
import { renderGreeting } from '../../layout/greeting.js';
import { openChangePasswordModal, setAuthTab } from '../auth/auth.js';
import { renderJobTime, renderJobTitleHistory } from './job-history.js';
import { renderAvatar } from './profile-photo.js';

// ---------- profile ----------
export function renderProfile(){
  const info = $('profile-info');
  const actions = $('profile-account-actions');
  $('profile-username').value = myProfile.username || '';
  renderGreeting();
  $('profile-jobtitle').value = currentJobTitle();
  $('profile-jobtitle-date').value = todayISO();
  $('profile-jobstart').value = myProfile.jobStartDate || '';
  $('profile-jobstart').max = todayISO();
  renderJobTime();
  renderJobTitleHistory();
  renderAvatar();

  const bal = totalBalance(state.entries);
  $('profile-balance-usd').textContent = fmtUSD(bal.usd) + ' left';
  $('profile-balance-lbp').textContent = fmtLBP(bal.lbp) + ' left';
  const balCard = $('profile-balance-card');
  balCard.classList.toggle('is-negative', bal.usd < 0);
  if(state.currentUser){
    const joined = state.currentUser.created_at
      ? new Date(state.currentUser.created_at).toLocaleDateString('en-US', {year:'numeric', month:'long', day:'numeric'})
      : '—';
    info.innerHTML = `
      ${state.isAdminUser ? `<div class="profile-row"><span class="lbl">Role</span><span class="val"><span class="sync-badge admin">Admin</span> <button class="btn small quiet tab-btn" data-tab="admin" id="profile-open-admin-btn" type="button">Open Admin panel</button></span></div>` : ''}
      <div class="profile-row"><span class="lbl">Email</span><span class="val" translate="no">${escapeHtml(state.currentUser.email || '')}</span></div>
      <div class="profile-row"><span class="lbl">Member since</span><span class="val">${joined}</span></div>
      <div class="profile-row"><span class="lbl">Total entries</span><span class="val">${state.entries.length}</span></div>
      <div class="profile-row"><span class="lbl">Sync</span><span class="val"><span class="sync-badge cloud"><span class="dot"></span>Cloud (Supabase)</span></span></div>
    `;
    actions.innerHTML = `
      <div class="btn-row">
        <button class="btn quiet" id="btn-change-password">Change password</button>
        <button class="btn danger-quiet" id="btn-signout">Sign out</button>
      </div>`;
    $('btn-signout').addEventListener('click', async ()=>{
      await finishPendingSaves();
      await supabaseClient.auth.signOut();
      state.currentUser = null;
      location.reload();
    });
    $('btn-change-password').addEventListener('click', ()=> openChangePasswordModal(false));
  } else {
    info.innerHTML = `
      <div class="profile-row"><span class="lbl">Total entries</span><span class="val">${state.entries.length}</span></div>
      <div class="profile-row"><span class="lbl">Sync</span><span class="val"><span class="sync-badge local"><span class="dot"></span>This device only</span></span></div>
    `;
    actions.innerHTML = isSupabaseConfigured
      ? `<p class="hint">You're browsing without an account, so your ledger only lives in this browser. Create an account to sync it across your devices.</p>
         <button class="btn primary" id="btn-goto-signup">Create an account</button>`
      : `<p class="hint">Cloud sync isn't turned on for this copy yet. Follow the README for the free Supabase setup, or keep using it on this device.</p>`;
    if(isSupabaseConfigured){
      $('btn-goto-signup').addEventListener('click', ()=>{
        state.localOnlyMode = false;
        $('main-app').style.display = 'none';
        $('auth-screen').style.display = 'grid';
        setAuthTab('signup');
      });
    }
  }
}
