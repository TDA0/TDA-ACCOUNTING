import { waitOn } from '../../components/loading.js';
import { state } from '../../state.js';
import { supabaseClient } from '../../config.js';
import { $ } from '../../utils/format.js';
import { toast } from '../../components/toast.js';
import { admLogRead, admLogWrite } from './activity-log.js';

// ---------- admin: "viewing as user" banner + one-press return ----------
const IMP_KEY = 'tda_impersonation';
function admImpRead(){ try{ return JSON.parse(sessionStorage.getItem(IMP_KEY) || 'null'); }catch(e){ return null; } }
/* The account an admin has just chosen to log in as, if any. */
export const viewAsTarget = () => admImpRead()?.targetId;
/* Forgets the admin's own session once the user's account is closed. */
export const endViewAs = () => { try{ sessionStorage.removeItem(IMP_KEY); }catch{ /* storage is blocked: nothing was kept */ } };
export function admImpBanner(){
  const b = $('imp-banner'); if(!b) return;
  const s = admImpRead();
  const match = !!(s && state.currentUser && (s.targetId === state.currentUser.id || (s.targetEmail && s.targetEmail === state.currentUser.email)));
  if(s && !match) sessionStorage.removeItem(IMP_KEY);      // stale flag from an earlier session
  b.hidden = !match;
  document.documentElement.classList.toggle('imp-active', match);
  if(match) $('imp-email').textContent = s.targetEmail || (state.currentUser && state.currentUser.email) || 'this user';
}
export let switchingAccount = false; // "Return to admin" is replacing the session

export function setupViewAsBanner() {
  $('imp-return').addEventListener('click', async ()=>{
    switchingAccount = true;
    const s = admImpRead();
    waitOn($('imp-return'), 'Switching back…');
    const fallback = async (msg)=>{
      sessionStorage.removeItem(IMP_KEY);
      toast(msg, true);
      try{ if(supabaseClient) await supabaseClient.auth.signOut({ scope: 'local' }); }catch(e){}
      setTimeout(()=> location.replace(location.origin + location.pathname), 1400);
    };
    if(!s || !s.refresh_token || !supabaseClient){ await fallback('Your admin session was not found — please sign in again'); return; }
    try{
      try{ await supabaseClient.auth.signOut({ scope: 'local' }); }catch(e){}   // end only THIS (the user\'s) session
      const { error } = await supabaseClient.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token });
      if(error) throw error;
      admLogWrite([{ t: Date.now(), action: 'return_to_admin', target: s.targetEmail || '', ok: true }].concat(admLogRead()));
      sessionStorage.removeItem(IMP_KEY);
      location.replace(location.origin + location.pathname);
    }catch(e){
      await fallback("Couldn't restore your admin session — please sign in again");
    }
  });
}
