import { plainError } from '../../services/plain-error.js';
import { waitOn } from '../../components/loading.js';
import { state } from '../../state.js';
import { MIN_PASSWORD_LENGTH } from '../../config.js';
import { $ } from '../../utils/format.js';
import { toast } from '../../components/toast.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { adminCall } from './admin-api.js';

export function setupSetPassword() {
  // ---------- admin: set a user's password directly ----------
  // Requires an `admin_set_password` action added to your admin-actions
  // Edge Function (server-side, using supabase.auth.admin.updateUserById —
  // see the note in the chat reply for the snippet). This never reads the
  // old password; it just assigns a new one.
  $('admin-btn-set-password').addEventListener('click', ()=>{
    if(!state.adminTargetUser) return;
    $('admin-setpw-sub').textContent = `For ${state.adminTargetUser.email || state.adminTargetUser.id}`;
    $('admin-setpw-value').value = '';
    $('admin-setpw-error').style.display = 'none';
    openModal('modal-admin-setpw');
  });
  $('modal-admin-setpw-close').addEventListener('click', ()=> closeModal('modal-admin-setpw'));
  $('admin-setpw-cancel').addEventListener('click', ()=> closeModal('modal-admin-setpw'));
  $('admin-setpw-submit').addEventListener('click', async ()=>{
    const pw = $('admin-setpw-value').value;
    $('admin-setpw-error').style.display = 'none';
    if(pw.length < MIN_PASSWORD_LENGTH){
      $('admin-setpw-error').textContent = 'Password must be at least 8 characters.';
      $('admin-setpw-error').style.display = 'block';
      return;
    }
    const done = waitOn($('admin-setpw-submit'), 'Setting…');
    try{
      await adminCall('admin_set_password', { userId: state.adminTargetUser.id, password: pw });
      toast('Password updated for ' + (state.adminTargetUser.email || state.adminTargetUser.id));
      closeModal('modal-admin-setpw');
    } catch(e){
      $('admin-setpw-error').textContent = plainError(e, "That did not work. Try again.");
      $('admin-setpw-error').style.display = 'block';
    }
    done();
  });
}
