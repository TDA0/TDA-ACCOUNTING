// Whether this account may open the Admin page.
import { isSupabaseConfigured, supabaseClient } from '../../config.js';
import { adminCall } from './admin-api.js';
import { renderProfile } from '../profile/profile.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';

export async function checkAdminAccess(){
  state.isAdminUser = false;
  if(isSupabaseConfigured && supabaseClient && state.currentUser){
    try{
      let res;
      try{ res = await adminCall('whoami'); }
      catch(e){ await new Promise(r=>setTimeout(r,900)); res = await adminCall('whoami'); }
      state.isAdminUser = !!(res && res.isAdmin);
    } catch(e){
      state.isAdminUser = false;
    }
  }
  $('nav-admin-tab').hidden = !state.isAdminUser;
  if(!state.isAdminUser && $('panel-admin').classList.contains('active')){
    document.querySelector('.tab-btn[data-tab="add"]').click();
  }
  // Admin status resolves async (server round-trip), after the profile
  // tab may have already rendered without it — refresh so the 🛠️ Admin
  // label (and the "Open Admin panel" button next to it) on the profile
  // appears/disappears the moment we know for sure. The admin tab now
  // lives only on the profile page, not in the main nav bar.
  if($('panel-profile')) renderProfile();
}
