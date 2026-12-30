import { plainError } from '../../services/plain-error.js';
import { waitOn } from '../../components/loading.js';
import { state } from '../../state.js';
import { MIN_PASSWORD_LENGTH, isSupabaseConfigured, supabaseClient } from '../../config.js';
import { $ } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { banHelpText } from '../../services/ban-watch.js';
import { prepareRobotCheck, robotCheck, setupRobotCheck } from '../../services/robot-check.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { enterApp } from '../../app.js';
import { passSecondStep } from './code-screen.js';
import { passPin } from './lock-screen.js';
import { setupMoneyFlow } from './money-flow.js';
import { wirePasswordToggle } from '../../components/password-toggle.js';

// ---------- auth ----------
let authTab = 'login';
export function setAuthTab(tab){
  authTab = tab;
  document.querySelectorAll('.auth-tab-btn').forEach(b=> b.classList.toggle('active', b.dataset.authtab === tab));
  $('auth-submit').textContent = tab === 'login' ? 'Log in' : 'Sign up';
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

function showBanNoticeIfApplicable(rawMessage){
  // Supabase itself refuses sign-in for a banned account. The reason and
  // the end date are not shown here: nobody has proved who they are yet.
  if(!/banned/i.test(rawMessage || '')) return false;
  const el = $('auth-ban-notice');
  $('auth-error').style.display = 'none';
  el.innerHTML = `
    <p class="bn-title">This account is banned</p>
    <p class="bn-reason">${escapeHtml(banHelpText())}</p>
  `;
  el.style.display = 'block';
  return true;
}

// ---------- change / set new password ----------
let recovering = false; // opened from a reset link: the old password is unknown
export function openChangePasswordModal(isRecovery){
  recovering = isRecovery;
  $('change-password-current-field').hidden = isRecovery;
  $('change-password-current').value = '';
  $('change-password-error').style.display = 'none';
  $('change-password-new').value = '';
  $('change-password-confirm').value = '';
  $('change-password-title').textContent = isRecovery ? 'Set a new password' : 'Change password';
  $('change-password-sub').textContent = isRecovery
    ? "You're resetting your password — choose a new one to finish."
    : 'Choose a new password for your account.';
  openModal('modal-change-password');
}

export function setupAuth() {
  setupMoneyFlow();
  setupRobotCheck();
  if(isSupabaseConfigured) $('auth-email').addEventListener('focus', prepareRobotCheck, { once: true });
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
    if($('auth-email').validity.typeMismatch){
      showAuthError('Enter a valid email address.');
      return;
    }
    // Accounts made before the longer minimum keep signing in as they are.
    if(authTab !== 'login' && password.length < MIN_PASSWORD_LENGTH){
      showAuthError('Password must be at least 8 characters.');
      return;
    }

    const btn = $('auth-submit');
    const done = waitOn(btn, authTab === 'login' ? 'Logging in…' : 'Signing up…');

    try{
      if(authTab === 'login'){
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password, options: await robotCheck() });
        if(error) throw error;
        if(await passSecondStep(data.user)){
          state.currentUser = data.user;
          enterApp();
        }
      } else {
        const { data, error } = await supabaseClient.auth.signUp({ email, password, options: await robotCheck() });
        if(error) throw error;
        if(data.user && data.session){
          state.currentUser = data.user;
          enterApp();
        } else {
          setAuthTab('login');
          showAuthError('Account created — check your email to confirm, then log in.');
        }
      }
    } catch(e){
      const handled = authTab === 'login' && showBanNoticeIfApplicable(e.message);
      if(!handled) showAuthError(plainError(e));
    }
    done();
    btn.textContent = authTab === 'login' ? 'Log in' : 'Sign up';
  });

  // Enter in a field does what the button below it does.
  for(const [button, ...fields] of [['auth-submit', 'auth-email', 'auth-password'], ['forgot-send', 'forgot-email'], ['change-password-submit', 'change-password-current', 'change-password-new', 'change-password-confirm']]){
    fields.forEach(id => $(id).addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter'){ ev.preventDefault(); $(button).click(); } }));
  }

  $('auth-skip').addEventListener('click', async ()=>{
    state.localOnlyMode = true;
    state.currentUser = null;
    if(await passPin()) enterApp();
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

    if($('forgot-email').validity.typeMismatch){
      $('forgot-error').textContent = 'Enter a valid email address.';
      $('forgot-error').style.display = 'block';
      return;
    }

    const done = waitOn($('forgot-send'), 'Sending…');
    try{
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: location.origin + location.pathname, ...await robotCheck()
      });
      if(error) throw error;
      $('forgot-sent').textContent = 'Check your email for a link to reset your password.';
      $('forgot-sent').style.display = 'block';
    } catch(e){
      $('forgot-error').textContent = plainError(e);
      $('forgot-error').style.display = 'block';
    }
    done();
  });
  $('modal-change-password-close').addEventListener('click', ()=> closeModal('modal-change-password'));
  $('change-password-cancel').addEventListener('click', ()=> closeModal('modal-change-password'));

  $('change-password-submit').addEventListener('click', async ()=>{
    const current = $('change-password-current').value;
    const pw1 = $('change-password-new').value;
    const pw2 = $('change-password-confirm').value;
    $('change-password-error').style.display = 'none';

    if(!recovering && !current){
      $('change-password-error').textContent = 'Enter your current password.';
      $('change-password-error').style.display = 'block';
      return;
    }
    if(pw1.length < MIN_PASSWORD_LENGTH){
      $('change-password-error').textContent = 'Password must be at least 8 characters.';
      $('change-password-error').style.display = 'block';
      return;
    }
    if(pw1 !== pw2){
      $('change-password-error').textContent = "Passwords don't match.";
      $('change-password-error').style.display = 'block';
      return;
    }

    const done = waitOn($('change-password-submit'), 'Updating…');
    try{
      const { error } = await supabaseClient.auth.updateUser(recovering ? { password: pw1 } : { password: pw1, current_password: current });
      if(error) throw error;
      closeModal('modal-change-password');
      toast('Password updated');
    } catch(e){
      $('change-password-error').textContent = plainError(e);
      $('change-password-error').style.display = 'block';
    }
    done();
  });
}
