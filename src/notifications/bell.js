import { icon } from '../icons/icons.js';
import { state } from '../state.js';
import { myProfile } from '../state.js';
import { $ } from '../utils/format.js';
import { toast } from '../components/toast.js';
import { saveProfile } from '../pages/profile/profile-data.js';

// ---------- email updates switch (footer, everyone) ----------
export function renderNotifyBell(){
  const on = !!myProfile.notifyOptIn;
  $('btn-notify-optin').checked = on;
  $('notify-optin-icon').innerHTML = icon(on ? 'bell' : 'bellOff');
}

export function setupBell() {
  $('btn-notify-optin').addEventListener('change', async ()=>{
    if(!state.currentUser || !state.currentUser.email){
      renderNotifyBell(); // the browser has already moved the switch
      toast('Sign in with an email account to get notifications', true);
      return;
    }
    myProfile.notifyOptIn = !myProfile.notifyOptIn;
    renderNotifyBell();
    await saveProfile(myProfile.notifyOptIn ? "You're subscribed to email updates" : 'Unsubscribed from email updates');
    renderNotifyBell(); // a save that failed has put the saved choice back
  });
}
