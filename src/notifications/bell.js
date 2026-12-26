import { icon } from '../icons/icons.js';
import { state } from '../state.js';
import { myProfile } from '../state.js';
import { $ } from '../utils/format.js';
import { toast } from '../components/toast.js';
import { saveProfile } from '../pages/profile/profile-data.js';

// ---------- notification opt-in bell (footer, everyone) ----------
export function renderNotifyBell(){
  const btn = $('btn-notify-optin');
  if(!btn) return;
  const on = !!myProfile.notifyOptIn;
  btn.innerHTML = icon(on ? 'bell' : 'bellOff');
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  const tt = $('notify-optin-title'), hh = $('notify-optin-hint');
  if(tt) tt.textContent = on ? 'Email updates: ON' : 'Email updates: OFF';
  if(hh) hh.textContent = on
    ? 'You will get occasional news & app updates by email. Tap the bell to stop.'
    : 'Tap the bell to get occasional news & app updates by email';
  btn.title = on
    ? "You're getting email updates from us — press to stop"
    : 'Get occasional email updates from us';
}

export function setupBell() {
  $('btn-notify-optin').addEventListener('click', async ()=>{
    if(!state.currentUser || !state.currentUser.email){
      toast('Sign in with an email account to get notifications', true);
      return;
    }
    myProfile.notifyOptIn = !myProfile.notifyOptIn;
    renderNotifyBell();
    const ok = await saveProfile(myProfile.notifyOptIn ? "You're subscribed to email updates" : 'Unsubscribed from email updates');
    if(!ok){
      // roll back the visual state if the save failed
      myProfile.notifyOptIn = !myProfile.notifyOptIn;
      renderNotifyBell();
    }
  });
}
