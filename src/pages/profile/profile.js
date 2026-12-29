import { showFigure } from '../../components/counting.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { isSupabaseConfigured, supabaseClient } from '../../config.js';
import { finishPendingSaves } from '../../services/storage.js';
import { $, fmtLBP, fmtUSD } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { totalBalance } from '../../domain/balances.js';
import { renderGreeting } from '../../layout/greeting.js';
import { openChangePasswordModal, setAuthTab } from '../auth/auth.js';
import { viewAsTarget } from '../admin/view-as-banner.js';
import { renderJobs } from './jobs.js';
import { renderAvatar } from './profile-photo.js';
import { renderUsername } from './username.js';
import { openSecondStep } from './second-step.js';

// ---------- the two cards below the jobs ----------
const detailHtml = (name, label, value) => `
  <div class="profile-detail">
    <span class="profile-detail__icon">${icon(name)}</span>
    <div><dt>${label}</dt><dd>${value}</dd></div>
  </div>`;
const actionHtml = ({ name, title, words, attributes, danger = false }) => `
  <button class="profile-action${danger ? ' is-danger' : ''}" type="button" ${attributes}>
    <span class="profile-detail__icon">${icon(name)}</span>
    <span class="profile-action__words"><b>${title}</b><small>${words}</small></span>
    ${icon('next')}
  </button>`;
const settingsAction = () => actionHtml({ name:'settings', title:'Settings', words:'Language, display, reminders and your data.', attributes:'data-goto="settings"' });
// An admin viewing this account must not sign its owner out everywhere.
const signOutScope = () => viewAsTarget() === state.currentUser?.id ? 'local' : 'global';

function detailsHtml(){
  const user = state.currentUser;
  const joined = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', {year:'numeric', month:'long', day:'numeric'})
    : '—';
  const role = user && state.isAdminUser ? detailHtml('admin', 'Role', '<span class="sync-badge admin">Admin</span>') : '';
  return role + (user ? detailHtml('message', 'Email', `<span translate="no">${escapeHtml(user.email || '')}</span>`) + detailHtml('calendar', 'Member since', joined) : '')
    + detailHtml('entries', 'Total entries', state.entries.length)
    + detailHtml('refresh', 'Sync', user
      ? '<span class="sync-badge cloud"><span class="dot"></span>Cloud (Supabase)</span>'
      : '<span class="sync-badge local"><span class="dot"></span>This device only</span>');
}
function renderAccountActions(){
  const actions = $('profile-account-actions');
  if(state.currentUser){
    // An admin viewing this account must not lock its owner out with a phone of their own.
    const own = viewAsTarget() !== state.currentUser.id;
    actions.innerHTML = settingsAction()
      + actionHtml({ name:'shield', title:'Change password', words:'Keep your account safe', attributes:'id="btn-change-password"' })
      + (own ? actionHtml({ name:'lock', title:'Two-step sign-in', words:'A code from your phone, besides your password', attributes:'id="btn-second-step"' }) : '')
      + actionHtml({ name:'signout', title:'Sign out', words: signOutScope() === 'global' ? 'On all your devices' : 'On this device', attributes:'id="btn-signout"', danger:true });
    $('btn-signout').addEventListener('click', async ()=>{
      await finishPendingSaves();
      await supabaseClient.auth.signOut({ scope: signOutScope() });
      state.currentUser = null;
      location.reload();
    });
    $('btn-change-password').addEventListener('click', ()=> openChangePasswordModal(false));
    $('btn-second-step')?.addEventListener('click', (ev)=> openSecondStep(ev.currentTarget));
    return;
  }
  actions.innerHTML = settingsAction() + (isSupabaseConfigured
    ? `<div class="profile-signup"><p class="hint">You're browsing without an account, so your ledger only lives in this browser. Create an account to sync it across your devices.</p>
       <button class="btn primary" id="btn-goto-signup" type="button">Create an account</button></div>`
    : `<div class="profile-signup"><p class="hint">Cloud sync isn't turned on for this copy yet. Follow the README for the free Supabase setup, or keep using it on this device.</p></div>`);
  $('btn-goto-signup')?.addEventListener('click', ()=>{
    state.localOnlyMode = false;
    $('main-app').style.display = 'none';
    $('auth-screen').style.display = 'grid';
    setAuthTab('signup');
  });
}

// ---------- profile ----------
export function renderProfile(){
  renderUsername();
  renderGreeting();
  renderJobs();
  renderAvatar();

  const bal = totalBalance(state.entries);
  showFigure($('profile-balance-usd'), fmtUSD(bal.usd));
  showFigure($('profile-balance-lbp'), fmtLBP(bal.lbp));
  $('profile-balance-card').classList.toggle('is-negative', bal.usd <= -0.005);
  $('profile-info').innerHTML = detailsHtml();
  renderAccountActions();
}
