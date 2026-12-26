import { state } from '../../state.js';
import { isSupabaseConfigured, supabaseClient } from '../../config.js';
import { $ } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { publicAdminCall } from '../admin/admin-api.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { enterApp } from '../../app.js';

// ---------- auth ----------
let authTab = 'login';
export function wirePasswordToggle(btnId, inputId){
  const btn = $(btnId), input = $(inputId);
  if(!btn || !input) return;
  btn.addEventListener('click', ()=>{
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.textContent = showing ? '👁️' : '🙈';
    btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });
}
export function setAuthTab(tab){
  authTab = tab;
  document.querySelectorAll('.auth-tab-btn').forEach(b=> b.classList.toggle('active', b.dataset.authtab === tab));
  $('auth-submit').textContent = tab === 'login' ? '🔑 Log In' : '✨ Sign Up';
  $('auth-password').setAttribute('autocomplete', tab === 'login' ? 'current-password' : 'new-password');
  $('auth-error').style.display = 'none';
  $('auth-forgot-row').style.display = tab === 'login' ? 'block' : 'none';
}

function showAuthError(msg){
  $('auth-ban-notice').style.display = 'none';
  const el = $('auth-error');
  el.textContent = msg;
  el.style.display = 'block';
}

async function showBanNoticeIfApplicable(email, rawMessage){
  // Supabase itself refuses sign-in for a banned account, so the error
  // text is already the tell — we just dress it up with the reason and
  // expiry that the admin set (stored in the account's own metadata).
  if(!/banned/i.test(rawMessage || '')) return false;
  const info = await publicAdminCall('get_ban_info', { email });
  const el = $('auth-ban-notice');
  $('auth-error').style.display = 'none';
  const reason = info && info.reason ? info.reason : null;
  const until = info && info.until ? new Date(info.until).toLocaleString('en-US',{year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit'}) : null;
  el.innerHTML = `
    <p class="bn-title">⛔ This account is banned</p>
    <p class="bn-reason">${reason ? 'Reason: ' + escapeHtml(reason) : "No reason was recorded for this ban."}</p>
    <p class="bn-until">${until ? 'Banned until ' + until : 'This ban does not expire.'}</p>
  `;
  el.style.display = 'block';
  return true;
}

// ---------- change / set new password ----------
let isRecoveryFlow = false;
export function openChangePasswordModal(isRecovery){
  isRecoveryFlow = !!isRecovery;
  $('change-password-error').style.display = 'none';
  $('change-password-new').value = '';
  $('change-password-confirm').value = '';
  $('change-password-title').textContent = isRecovery ? '🔑 Set a new password' : '🔒 Change password';
  $('change-password-sub').textContent = isRecovery
    ? "You're resetting your password — choose a new one to finish."
    : 'Choose a new password for your account.';
  openModal('modal-change-password');
}

export function setupAuth() {
  wirePasswordToggle('auth-password-toggle', 'auth-password');
  document.querySelectorAll('.auth-tab-btn').forEach(btn=>{
    btn.addEventListener('click', ()=> setAuthTab(btn.dataset.authtab));
  });

  $('auth-submit').addEventListener('click', async ()=>{
    const email = $('auth-email').value.trim();
    const password = $('auth-password').value;
    $('auth-error').style.display = 'none';
    $('auth-ban-notice').style.display = 'none';

    if(!isSupabaseConfigured){
      $('auth-config-note').style.display = 'block';
      return;
    }
    if(!email || !password){
      showAuthError('Enter an email and password.');
      return;
    }
    if(password.length < 6){
      showAuthError('Password must be at least 6 characters.');
      return;
    }

    const btn = $('auth-submit');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = authTab === 'login' ? 'Logging in…' : 'Signing up…';

    try{
      if(authTab === 'login'){
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if(error) throw error;
        state.currentUser = data.user;
        enterApp();
      } else {
        const { data, error } = await supabaseClient.auth.signUp({ email, password });
        if(error) throw error;
        if(data.user && data.session){
          state.currentUser = data.user;
          enterApp();
        } else {
          showAuthError('Account created — check your email to confirm, then log in.');
          setAuthTab('login');
        }
      }
    } catch(e){
      const handled = authTab === 'login' && await showBanNoticeIfApplicable(email, e.message);
      if(!handled) showAuthError(e.message || 'Something went wrong. Try again.');
    }
    btn.disabled = false;
    btn.textContent = authTab === 'login' ? 'Log In' : 'Sign Up';
  });

  $('auth-skip').addEventListener('click', ()=>{
    state.localOnlyMode = true;
    state.currentUser = null;
    enterApp();
  });

  // ---------- forgot password ----------
  $('btn-forgot-password').addEventListener('click', ()=>{
    $('forgot-error').style.display = 'none';
    $('forgot-sent').style.display = 'none';
    $('forgot-email').value = $('auth-email').value.trim();
    openModal('modal-forgot');
  });
  $('modal-forgot-close').addEventListener('click', ()=> closeModal('modal-forgot'));
  $('forgot-cancel').addEventListener('click', ()=> closeModal('modal-forgot'));

  $('forgot-send').addEventListener('click', async ()=>{
    const email = $('forgot-email').value.trim();
    $('forgot-error').style.display = 'none';
    $('forgot-sent').style.display = 'none';

    if(!isSupabaseConfigured){
      $('forgot-error').textContent = "Cloud sync isn't set up for this copy, so there's no account to reset.";
      $('forgot-error').style.display = 'block';
      return;
    }
    if(!email){
      $('forgot-error').textContent = 'Enter your account email.';
      $('forgot-error').style.display = 'block';
      return;
    }

    const btn = $('forgot-send');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    try{
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: location.origin + location.pathname
      });
      if(error) throw error;
      $('forgot-sent').textContent = 'Check your email for a link to reset your password.';
      $('forgot-sent').style.display = 'block';
    } catch(e){
      $('forgot-error').textContent = e.message || 'Something went wrong. Try again.';
      $('forgot-error').style.display = 'block';
    }
    btn.disabled = false;
    btn.textContent = original;
  });
  $('modal-change-password-close').addEventListener('click', ()=> closeModal('modal-change-password'));
  $('change-password-cancel').addEventListener('click', ()=> closeModal('modal-change-password'));

  $('change-password-submit').addEventListener('click', async ()=>{
    const pw1 = $('change-password-new').value;
    const pw2 = $('change-password-confirm').value;
    $('change-password-error').style.display = 'none';

    if(pw1.length < 6){
      $('change-password-error').textContent = 'Password must be at least 6 characters.';
      $('change-password-error').style.display = 'block';
      return;
    }
    if(pw1 !== pw2){
      $('change-password-error').textContent = "Passwords don't match.";
      $('change-password-error').style.display = 'block';
      return;
    }

    const btn = $('change-password-submit');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Updating…';
    try{
      const { error } = await supabaseClient.auth.updateUser({ password: pw1 });
      if(error) throw error;
      closeModal('modal-change-password');
      toast('Password updated');
      isRecoveryFlow = false;
    } catch(e){
      $('change-password-error').textContent = e.message || 'Something went wrong. Try again.';
      $('change-password-error').style.display = 'block';
    }
    btn.disabled = false;
    btn.textContent = original;
  });
}
