import { state } from '../../state.js';
import { isSupabaseConfigured, supabaseClient } from '../../config.js';
import { myProfile } from '../../state.js';
import { finishPendingSaves } from '../../services/storage.js';
import { $, fmtLBP, fmtUSD, todayISO } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { totalBalance } from '../bills/bills.js';
import { currentJobTitle, renderAvatar, renderJobTitleHistory } from './profile-data.js';
import { openChangePasswordModal, setAuthTab } from '../auth/auth.js';

// ---------- profile ----------
// ---------- header greeting ----------
// Picks a time-of-day appropriate phrase at random from a small pool
// (so it doesn't say the exact same thing every visit), pairs it with
// the user's name, and shows the current clock time in small text
// next to it. The phrase itself is only re-rolled when the greeting
// is re-rendered (login, profile load, username change) — the clock
// portion alone ticks forward on its own timer below.
const HEADER_GREETING_POOLS = {
  morning: ['Good morning', 'Morning', 'Rise and shine', 'Hello, early bird'],
  afternoon: ['Good afternoon', 'Afternoon', 'Hey there'],
  evening: ['Good evening', 'Evening', 'Hi there'],
  night: ['Up late?', 'Still awake?', 'Burning the midnight oil?', 'Night owl mode']
};
let headerGreetingTimer = null;
function pickHeaderGreeting(hour){
  let pool;
  if(hour >= 5 && hour < 12) pool = HEADER_GREETING_POOLS.morning;
  else if(hour >= 12 && hour < 17) pool = HEADER_GREETING_POOLS.afternoon;
  else if(hour >= 17 && hour < 21) pool = HEADER_GREETING_POOLS.evening;
  else pool = HEADER_GREETING_POOLS.night;
  return pool[Math.floor(Math.random() * pool.length)];
}
function renderHeaderGreeting(){
  const el = $('header-eyebrow');
  if(!el) return;
  const now = new Date();
  const name = (myProfile.username || (state.currentUser && state.currentUser.email ? state.currentUser.email.split('@')[0] : '') || '').trim();
  const phrase = pickHeaderGreeting(now.getHours());
  const text = name ? `${phrase}, ${escapeHtml(name)}` : phrase;
  const time = now.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  el.innerHTML = `<span class="hdr-greeting-text">${text}</span><span class="hdr-greeting-time">${time}</span>`;
  if(headerGreetingTimer) clearInterval(headerGreetingTimer);
  headerGreetingTimer = setInterval(()=>{
    const timeEl = el.querySelector('.hdr-greeting-time');
    if(timeEl) timeEl.textContent = new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  }, 30000);
}

export function renderProfile(){
  const info = $('profile-info');
  const actions = $('profile-account-actions');
  $('profile-username').value = myProfile.username || '';
  renderHeaderGreeting();
  $('profile-jobtitle').value = currentJobTitle();
  $('profile-jobtitle-date').value = todayISO();
  renderJobTitleHistory();
  renderAvatar();

  const bal = totalBalance(state.entries);
  $('profile-balance-usd').textContent = fmtUSD(bal.usd) + ' left';
  $('profile-balance-lbp').textContent = fmtLBP(bal.lbp) + ' left';
  const balCard = $('profile-balance-card');
  balCard.style.background = (bal.usd < 0 || bal.lbp < 0)
    ? 'linear-gradient(135deg, var(--brick) 0%, #7a332a 100%)'
    : 'linear-gradient(135deg, var(--forest) 0%, var(--forest-2) 100%)';
  if(state.currentUser){
    const joined = state.currentUser.created_at
      ? new Date(state.currentUser.created_at).toLocaleDateString('en-US', {year:'numeric', month:'long', day:'numeric'})
      : '—';
    info.innerHTML = `
      ${state.isAdminUser ? `<div class="profile-row"><span class="lbl">Role</span><span class="val"><span class="sync-badge admin">🛠️ Admin</span> <button class="btn small subtle tab-btn" data-tab="admin" id="profile-open-admin-btn" type="button" style="margin-left:8px;">🛠️ Open Admin panel</button></span></div>` : ''}
      <div class="profile-row"><span class="lbl">Email</span><span class="val">${escapeHtml(state.currentUser.email || '')}</span></div>
      <div class="profile-row"><span class="lbl">Member since</span><span class="val">${joined}</span></div>
      <div class="profile-row"><span class="lbl">Total entries</span><span class="val">${state.entries.length}</span></div>
      <div class="profile-row"><span class="lbl">Sync</span><span class="val"><span class="sync-badge cloud"><span class="dot"></span>Cloud (Supabase)</span></span></div>
    `;
    actions.innerHTML = `
      <div class="btn-row">
        <button class="btn ghost-teal" id="btn-change-password">🔒 Change password</button>
        <button class="btn ghost" id="btn-signout">🚪 Sign out</button>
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
      ? `<p style="font-size:13px;color:var(--muted);margin:0 0 12px;">You're browsing without an account, so your ledger only lives in this browser. Create an account to sync it across your devices.</p>
         <button class="btn brass" id="btn-goto-signup">✨ Create an account</button>`
      : `<p style="font-size:13px;color:var(--muted);margin:0;">☁️ Cloud sync isn't turned on for this copy yet — see <b>README.md</b> for the 5-minute free Supabase setup, or keep using it locally on this device.</p>`;
    if(isSupabaseConfigured){
      $('btn-goto-signup').addEventListener('click', ()=>{
        state.localOnlyMode = false;
        $('main-app').style.display = 'none';
        $('auth-screen').style.display = 'flex';
        setAuthTab('signup');
      });
    }
  }
}
