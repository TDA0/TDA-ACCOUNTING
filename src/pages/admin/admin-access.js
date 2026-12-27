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
  // The answer comes from the server after Profile may have been drawn, so
  // draw it again to show or hide the Admin label beside Role.
  if($('panel-profile')) renderProfile();
}
