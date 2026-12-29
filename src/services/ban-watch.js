import { waitOn } from '../components/loading.js';
import { state } from '../state.js';
import { SUPPORT_EMAIL, supabaseClient } from '../config.js';
import { $ } from '../utils/format.js';
import { askCodeAgain } from '../pages/auth/code-screen.js';

// ---------- self ban-check (locks a currently-open session out the ---------
// moment an admin bans the account it belongs to) ----------
// Supabase itself already refuses a *new* sign-in for a banned account
// (see showBanNoticeIfApplicable below), and banning already force-signs
// the target out server-side (see signOutUser/adminCall('sign_out_user')
// above). This closes the remaining gap: a tab that was already open and
// signed in, whose local session is still technically valid. It re-checks
// that session against the server periodically and on tab focus; the
// instant the server says "banned", every other button/tab/panel is
// hidden and replaced with the lock screen below.
// Shown when the details can't be: signed out, or the lookup failed.
export const banHelpText = () => `To ask why, or for how long, write to ${SUPPORT_EMAIL}`;

export let isLockedOut = false;
state.selfBanWatchTimer = null;
let selfBanWatchVisListenerAdded = false;
let selfBanCheckInFlight = false;

export async function checkIfIAmBanned(){
  if(!supabaseClient || !state.currentUser || isLockedOut) return isLockedOut;
  if(selfBanCheckInFlight) return isLockedOut;
  selfBanCheckInFlight = true;
  try{
    const { data: now, error } = await supabaseClient.auth.getUser();
    if(error && /banned/i.test(error.message || '')){
      // Answers only about the signed-in account, so nobody can look up someone else's ban.
      const { data } = await supabaseClient.rpc('my_ban_info');
      showBannedLockScreen(data && data[0]);
    } else if(now?.user && state.appOwner === now.user.id) askCodeAgain(now.user); // not waited for: it stays until answered
  } catch(e){ /* transient network error — never lock someone out over that */ }
  selfBanCheckInFlight = false;
  return isLockedOut;
}

export function startSelfBanWatch(){
  if(!supabaseClient || !state.currentUser || state.selfBanWatchTimer) return;
  state.selfBanWatchTimer = setInterval(checkIfIAmBanned, 25000);
  if(!selfBanWatchVisListenerAdded){
    selfBanWatchVisListenerAdded = true;
    document.addEventListener('visibilitychange', ()=>{
      if(document.visibilityState === 'visible') checkIfIAmBanned();
    });
  }
}

function showBannedLockScreen(info){
  isLockedOut = true;
  if(state.selfBanWatchTimer){ clearInterval(state.selfBanWatchTimer); state.selfBanWatchTimer = null; }
  if(state.onlineChannel){ try{ state.onlineChannel.unsubscribe(); }catch(e){} state.onlineChannel = null; }
  document.querySelectorAll('.modal-overlay.open').forEach(m=> m.classList.remove('open'));
  $('main-app').style.display = 'none';
  $('auth-screen').style.display = 'none';
  $('code-screen').style.display = 'none';
  const reason = info && info.reason ? info.reason : null;
  const until = info && info.until ? new Date(info.until).toLocaleString('en-US',{year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit'}) : null;
  $('banned-lock-reason').textContent = !info ? banHelpText() : reason ? 'Reason: ' + reason : 'No reason was recorded for this ban.';
  $('banned-lock-until').textContent = !info ? '' : until ? ('Banned until ' + until) : 'This ban does not expire.';
  $('banned-lock-screen').style.display = 'grid';
}

export function setupBanWatch() {
  $('banned-lock-logout').addEventListener('click', async ()=>{
    waitOn($('banned-lock-logout'), 'Logging out…');
    try{ if(supabaseClient) await supabaseClient.auth.signOut(); } catch(e){ /* still reload below */ }
    location.reload();
  });
}
