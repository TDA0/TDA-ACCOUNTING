// The window with one user's account: their entries, how they get in, and moderation.
import { plainError } from '../../services/plain-error.js';
import { loadingHtml, waitOn } from '../../components/loading.js';
import { entriesToCsv } from '../../backup/csv.js';
import { downloadTextFile } from '../../backup/full-backup.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { toast } from '../../components/toast.js';
import { closeParts, showPartWith } from '../../components/show-hide.js';
import { aside, play } from '../../components/motion.js';
import { getOnlineUserIds } from '../../services/presence.js';
import { adminCall } from './admin-api.js';
import { deleteUserAccount, loginAsUser, openAdminBanModal, removeSecondStep, switchSecondStepPause, resendConfirmationEmail, signOutUser, toggleUserAdmin, wipeUserData } from './user-actions.js';
import { admAgo, admDate } from './dates.js';
import { setPhoto } from './user-photos.js';
import { avatarHtml, badgesHtml } from './user-row.js';
import { clearAdminUserEntries, setAdminUserEntries, showAdminUserEntries } from './user-entries.js';
import { renderAdminUsers, sendAdminResetLink } from './user-list.js';
import { state } from '../../state.js';
import { escapeHtml, formatAmountValue } from '../../utils/amount-input.js';
import { $, setButtonText, todayISO } from '../../utils/format.js';

let admModalReq = 0;

/* Empties the form. `close` also folds it away: an edit is done, a new entry may be followed by another. */
export function resetAdminEntryForm({ close = false } = {}){
  if(close) showPartWith($('admin-e-amount'), false);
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

/* Shows one of the three parts of the window. */
function showUserPart(id, moving = false){
  const buttons = [...$('admin-user-tabs').children];
  const at = (partId) => buttons.findIndex(b => b.dataset.part === partId);
  const from = buttons.findIndex(b => b.classList.contains('on'));
  buttons.forEach(b => {
    const on = b.dataset.part === id;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    $(b.dataset.part).hidden = !on;
  });
  if(!moving || at(id) === from) return;
  const box = $('modal-admin-user').querySelector('.modal-box');
  const top = $('admin-user-tabs').parentElement.offsetTop;
  if(box.scrollTop > top) box.scrollTop = top; // the new part starts at its beginning
  const side = (at(id) > from ? 1 : -1) * (document.documentElement.dir === 'rtl' ? -1 : 1);
  play($(id), [{ opacity: 0, ...aside(side * 24) }, { opacity: 1, ...aside(0) }]);
}

/* How the account's two-step sign-in stands. A pause ends by itself after an hour. */
export const isPaused = (u) => Date.parse(u.secondStepPausedUntil) > Date.now();
export function showSecondStep(u){
  const paused = isPaused(u);
  $('admin-row-second-step').hidden = !u.secondStep;
  $('admin-row-pause-step').hidden = !u.secondStep || !!u.isAdmin;
  $('admin-pause-words').textContent = paused
    ? `Paused until ${new Date(u.secondStepPausedUntil).toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit' })}. Their password alone opens the account.`
    : 'Pause it to log in as this user. Their phone stays set up, and it turns back on by itself after 1 hour.';
  $('admin-btn-pause-step').textContent = paused ? 'Turn back on' : 'Pause';
}

function showAccount(u){
  $('admin-user-modal-title').textContent = u.email || u.id;
  $('admin-user-avatar').innerHTML = avatarHtml(u, getOnlineUserIds().includes(u.id));
  $('admin-user-badges').innerHTML = badgesHtml(u);
  $('admin-user-modal-sub').textContent = `Joined ${admDate(u.created_at)} · Active ${admAgo(u.last_sign_in_at)} · ${u.email_confirmed_at ? 'Email confirmed' : 'Email not confirmed'}`;
  $('admin-user-id').textContent = u.id;
  const banBox = $('admin-user-ban-box');
  if(u.banned) banBox.innerHTML = `<div class="ban-reason-box"><b>Banned</b>${u.ban_reason ? ` — <span translate="no">“${escapeHtml(u.ban_reason)}”</span>` : ''}${u.ban_until ? ' · until ' + new Date(u.ban_until).toLocaleString('en-US',{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : ' · forever'}</div>`;
  banBox.hidden = !u.banned; // its words stay while it folds away
  showSecondStep(u);
  $('admin-row-ban').hidden = !!u.banned;
  $('admin-row-unban').hidden = !u.banned;
  const toggle = $('admin-btn-toggle-admin');
  toggle.textContent = u.isAdmin ? 'Remove admin' : 'Make admin';
  toggle.classList.toggle('danger-quiet', !!u.isAdmin);
  toggle.classList.toggle('quiet', !u.isAdmin);
  const admSelf = !!(state.currentUser && u.id === state.currentUser.id);
  ['ban','unban','signout','login-as','delete-user','toggle-admin','wipe'].forEach(k=>{
    const el = $('admin-btn-'+k); el.disabled = admSelf;
    el.title = admSelf ? "You can't do this to your own account" : '';
  });
  document.querySelectorAll('[data-own-account]').forEach(note => { note.hidden = !admSelf; });
}

export async function openAdminUserModal(u){
  const myReq = ++admModalReq;
  const dialog = $('modal-admin-user');
  // After a ban or another change the same account is shown again, where the admin was.
  const again = dialog.classList.contains('open') && state.adminTargetUser && state.adminTargetUser.id === u.id;
  state.adminTargetUser = u;
  showAccount(u);
  if(!again){
    showUserPart('admin-user-part-entries');
    closeParts(dialog);
    dialog.querySelector('.modal-box').scrollTop = 0;
  }
  $('admin-user-summary').innerHTML = loadingHtml();
  $('admin-user-entries').innerHTML = '';
  $('admin-entry-search-box').hidden = true;
  clearAdminUserEntries();
  resetAdminEntryForm();
  openModal('modal-admin-user');
  try{
    const res = await adminCall('get_user_data', { userId: u.id });
    if(myReq !== admModalReq) return;   // a different account was opened meanwhile
    setAdminUserEntries((res && res.entries) || [], res && res.entriesUpdatedAt);
    showAdminUserEntries({ first: true });
    if(res && 'profile' in res) setPhoto(u.id, res.profile?.avatar);
  } catch(e){
    if(myReq !== admModalReq) return;
    $('admin-user-summary').innerHTML = `<div class="empty">Couldn't load this account: ${escapeHtml(plainError(e))}</div>`;
  }
}

export function setupUserWindow() {
  $('admin-user-tabs').addEventListener('click', (ev)=>{
    const tab = ev.target.closest('button');
    if(tab) showUserPart(tab.dataset.part, true);
  });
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
    } catch(e){ toast(plainError(e, 'Unban failed'), true); }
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
  $('admin-btn-pause-step').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) switchSecondStepPause(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-second-step').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) removeSecondStep(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-toggle-admin').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) toggleUserAdmin(state.adminTargetUser, ev.currentTarget);
  });
  $('admin-btn-delete-user').addEventListener('click', (ev)=>{
    if(state.adminTargetUser) deleteUserAccount(state.adminTargetUser, ev.currentTarget);
  });
}
