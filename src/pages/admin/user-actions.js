import { plainError } from '../../services/plain-error.js';
import { waitOn } from '../../components/loading.js';
import { state } from '../../state.js';
import { supabaseClient } from '../../config.js';
import { $ } from '../../utils/format.js';
import { toast } from '../../components/toast.js';
import { askConfirm } from '../../components/confirm.js';
import { admSel } from './bulk-actions.js';
import { admPaint, renderAdminUsers } from './user-list.js';
import { setAdminUserEntries, showAdminUserEntries } from './user-entries.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { adminCall } from './admin-api.js';
import { isPaused, openAdminUserModal, showSecondStep } from './user-window.js';

// ---------- admin: log in as a user (impersonation) ----------
// Never touches a password. The server generates a one-time Supabase
// magic-link for the target account (auth.admin.generateLink), and we
// navigate THIS tab to it — the admin's own session here gets replaced
// by the target user's session (that's the point: it signs you in as
// them). Two-click confirm because it swaps out the admin's own tab.
//
// The call tells the server where to send the browser back to once the
// link is verified, so `redirect_to` doesn't fall back to whatever the
// Edge Function assumes (or Supabase's default Site URL) and end up
// somewhere outside this app. We pass this page's own URL as
// `redirectTo` and the server forwards it into
// `generateLink({ redirectTo })`.
// (Your `impersonate_user` case in admin-actions needs to pass
// `options: { redirectTo: payload.redirectTo }` into generateLink.)
export async function loginAsUser(u, btnEl){
  if(!(await askConfirm('Log in as this user?', "You'll be switched into " + (u.email || u.id) + "'s account. A banner will let you jump back to your own account at any time.", 'Log in as user'))) return;
  const done = waitOn(btnEl, 'Signing in…');
  try{
    const res = await adminCall('impersonate_user', {
      userId: u.id,
      redirectTo: location.origin + location.pathname
    });
    if(!res || !res.link) throw new Error('No sign-in link returned');
    // Remember the admin's own session (this tab only) so the banner can switch back.
    try{
      const { data } = await supabaseClient.auth.getSession();
      const s = data && data.session;
      if(s) sessionStorage.setItem('tda_impersonation', JSON.stringify({
        access_token: s.access_token, refresh_token: s.refresh_token,
        adminEmail: (state.currentUser && state.currentUser.email) || '', targetId: u.id, targetEmail: u.email || ''
      }));
    }catch(e){ /* banner will fall back to a plain sign-out */ }
    // Navigate the current tab straight to the magic link — no new
    // tab/window. The link itself redirects back to `redirectTo` (this
    // app) once Supabase has verified it and set the session cookie, so
    // this tab ends up back here, now signed in as the target user.
    location.href = res.link;
  } catch(e){
    done();
    toast(plainError(e, 'Could not log in as this user'), true);
  }
}

// ---------- admin: force sign-out ----------
// Revokes every active session for the target account (supabase
// auth.admin.signOut(userId, 'global') on the server), so any device
// they're logged in on gets kicked back to the auth screen next time it
// talks to Supabase. Requires a 'sign_out_user' action in your
// admin-actions Edge Function — see the note in the chat reply for the
// snippet. Also called automatically right after a ban goes through.
export async function signOutUser(u, btnEl){
  const done = waitOn(btnEl, 'Signing out…');
  try{
    await adminCall('sign_out_user', { userId: u.id });
    toast('Signed out ' + (u.email || u.id));
  } catch(e){
    toast(plainError(e, 'Could not sign this user out'), true);
  }
  done();
}

// ---------- admin: ban with reason + duration ----------
let adminBanTarget = null;
export function openAdminBanModal(u){
  adminBanTarget = u;
  $('admin-ban-sub').textContent = `For ${u.email || u.id}`;
  $('admin-ban-reason').value = '';
  $('admin-ban-duration').value = '168';
  $('admin-ban-error').style.display = 'none';
  openModal('modal-admin-ban');
}

// ---------- admin: wipe a user's data ----------
export async function wipeUserData(u, btnEl){
  if(!(await askConfirm('Clear all data?', 'This permanently deletes every entry for ' + (u.email || u.id) + '. Their login stays active.', 'Clear data'))) return;
  const done = waitOn(btnEl);
  try{
    await adminCall('wipe_user_data', { userId: u.id });
    toast('Cleared all data for ' + (u.email || u.id));
    if(state.adminTargetUser === u){ // another account may have been opened meanwhile
      setAdminUserEntries([], null);
      showAdminUserEntries({ first: true });
    }
    renderAdminUsers();
  } catch(e){ toast(plainError(e, 'Could not clear this user\'s data'), true); }
  done();
}

// ---------- admin: resend the account-confirmation email ----------
// Requires a `resend_confirmation` action in your admin-actions Edge
// Function (server-side, using supabase.auth.admin.generateLink with
// type 'signup' or resend() — see ADMIN-SETUP.md). Useful when someone's
// confirmation email never arrived or expired.
export async function resendConfirmationEmail(u, btnEl){
  const done = waitOn(btnEl, 'Sending…');
  try{
    await adminCall('resend_confirmation', { userId: u.id, redirectTo: location.origin + location.pathname });
    toast('Confirmation email re-sent to ' + (u.email || u.id));
  } catch(e){
    toast(plainError(e, "Could not resend"), true);
  }
  done();
}

// ---------- admin: help someone who lost their phone ----------
export async function removeSecondStep(u, btnEl){
  if(!(await askConfirm('Remove two-step sign-in?', 'The password alone then opens the account of ' + (u.email || u.id) + ', until they set it up again. Be sure it is really them who asks.', 'Remove'))) return;
  const done = waitOn(btnEl);
  try{
    await adminCall('remove_second_step', { userId: u.id });
    u.secondStep = false;
    u.secondStepPausedUntil = null;
    toast('Two-step sign-in is removed');
    if(state.adminTargetUser === u) showSecondStep(u);
  } catch(e){ toast(plainError(e), true); }
  done();
}

// ---------- admin: open an account that asks for a code ----------
export async function switchSecondStepPause(u, btnEl){
  const pausing = !isPaused(u);
  if(pausing && !(await askConfirm('Pause two-step sign-in?', 'For 1 hour the password alone opens the account of ' + (u.email || u.id) + '. Do this only to help them or to fix a problem.', 'Pause'))) return;
  const done = waitOn(btnEl);
  let failed = null;
  try{
    const res = await adminCall(pausing ? 'pause_second_step' : 'resume_second_step', { userId: u.id });
    u.secondStepPausedUntil = pausing ? res.until : null;
  } catch(e){ failed = e; }
  done();
  if(failed) toast(failed.message || 'Something went wrong. Try again.', true);
  else toast(pausing ? 'Two-step sign-in is paused for 1 hour' : 'Two-step sign-in is back on');
  if(state.adminTargetUser === u) showSecondStep(u);
}

// ---------- admin: promote / demote another admin ----------
// Requires a `set_admin` action server-side that checks the caller is
// already an approved admin before flipping the target's admin flag —
// never trust a client-sent boolean for who's an admin. One click,
// since it doesn't destroy anything (unlike ban/wipe/delete).
export async function toggleUserAdmin(u, btnEl){
  const makingAdmin = !u.isAdmin;
  const done = waitOn(btnEl, makingAdmin ? 'Promoting…' : 'Removing…');
  try{
    await adminCall('set_admin', { userId: u.id, isAdmin: makingAdmin });
    u.isAdmin = makingAdmin;
    toast(makingAdmin ? 'Made ' + (u.email || u.id) + ' an admin' : 'Removed admin from ' + (u.email || u.id));
    done();
    admPaint();
    if(state.adminTargetUser && state.adminTargetUser.id === u.id) openAdminUserModal(u); // also sets the button's words
  } catch(e){
    done();
    toast(plainError(e, "Could not change admin status"), true);
  }
}

// ---------- admin: permanently delete an account ----------
// Different from "Clear all their data": wipe empties the ledger but
// keeps the login; this removes the auth account itself (supabase
// auth.admin.deleteUser server-side, plus their data). Two-click
// confirm like login-as/wipe, since it can't be undone.
export async function deleteUserAccount(u, btnEl){
  const label = u.email || u.id;
  if(!(await askConfirm('Delete account forever?', 'This permanently removes ' + label + ' and all of their data. It cannot be undone.', 'Delete account', label))) return;
  const done = waitOn(btnEl);
  try{
    await adminCall('delete_user', { userId: u.id });
    toast('Deleted account for ' + (u.email || u.id));
    admSel.delete(u.id);
    closeModal('modal-admin-user');
    state.adminUsersCache = state.adminUsersCache.filter(x => x.id !== u.id);
    renderAdminUsers();
  } catch(e){ toast(plainError(e, "Could not delete this account"), true); }
  done();
}

export function setupUserActions() {
  $('modal-admin-ban-close').addEventListener('click', ()=> closeModal('modal-admin-ban'));
  $('admin-ban-cancel').addEventListener('click', ()=> closeModal('modal-admin-ban'));
  $('admin-ban-submit').addEventListener('click', async ()=>{
    if(!adminBanTarget) return;
    const reason = $('admin-ban-reason').value.trim();
    const durationVal = $('admin-ban-duration').value;
    $('admin-ban-error').style.display = 'none';
    if(!reason){
      $('admin-ban-error').textContent = 'Give a reason — the user will see it.';
      $('admin-ban-error').style.display = 'block';
      return;
    }
    const done = waitOn($('admin-ban-submit'), 'Banning…');
    try{
      await adminCall('ban_user', {
        userId: adminBanTarget.id,
        reason,
        durationHours: durationVal === 'forever' ? null : Number(durationVal)
      });
      // Banning only stops *future* sign-ins — if they're already logged
      // in on a device, that session stays valid until it expires unless
      // we also kick it now.
      try{ await adminCall('sign_out_user', { userId: adminBanTarget.id }); }
      catch(e){ /* ban still succeeded even if the sign-out call fails */ }
      Object.assign(adminBanTarget, { banned: true, ban_reason: reason,
        ban_until: durationVal === 'forever' ? null : new Date(Date.now() + Number(durationVal) * 3600000).toISOString() });
      toast('User banned and signed out');
      closeModal('modal-admin-ban');
      renderAdminUsers();
      if($('modal-admin-user').classList.contains('open') && state.adminTargetUser && state.adminTargetUser.id === adminBanTarget.id){
        openAdminUserModal(adminBanTarget);
      }
    } catch(e){
      $('admin-ban-error').textContent = plainError(e, 'Ban failed');
      $('admin-ban-error').style.display = 'block';
    }
    done();
  });
}
