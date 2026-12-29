// The username beside the profile photo, the window that changes it, and the user ID above them.
import { waitOn } from '../../components/loading.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { play } from '../../components/motion.js';
import { toast } from '../../components/toast.js';
import { renderGreeting } from '../../layout/greeting.js';
import { noteName } from '../../services/pin.js';
import { myProfile, state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { saveProfile } from './profile-data.js';
import { renderAvatar } from './profile-photo.js';

let saving = false;

export function renderUsername(){
  const name = myProfile.username || '';
  noteName(name);
  $('profile-username-shown').textContent = name;
  $('profile-username-shown').hidden = !name;
  $('profile-username-empty').hidden = !!name;
  // Without an account there is no user ID.
  const id = state.currentUser ? state.currentUser.id : '';
  $('profile-user-id').textContent = id;
  $('profile-id-row').hidden = !id;
}

function showError(message){
  $('username-error').textContent = message;
  $('username-error').hidden = !message;
  $('profile-username').setAttribute('aria-invalid', String(!!message));
}
function openUsernameDialog(){
  $('profile-username').value = myProfile.username || '';
  showError('');
  openModal('modal-username');
  $('profile-username').focus();
}
function showName(){
  renderUsername();
  renderAvatar();
  renderGreeting();
}
async function submitUsername(){
  if(saving) return;
  const name = $('profile-username').value.trim();
  if(!name){ showError('Pick a username'); $('profile-username').focus(); return; }
  const before = myProfile.username;
  if(name === before){ closeModal('modal-username'); return; }
  saving = true;
  const done = waitOn($('btn-username-save'));
  myProfile.username = name;
  const ok = await saveProfile('Username saved');
  // Not saved: keep the old name on the page and what was typed in the window.
  if(!ok && myProfile.username === name) myProfile.username = before;
  saving = false;
  done();
  showName();
  if(ok) play($('profile-username-shown'), [{ color:'var(--accent)', translate:'0 6px', opacity:0.2 }, { color:'var(--accent)', translate:'0 0', opacity:1, offset:0.3 }, {}], { duration:1400, delay:160 });
  if(ok) closeModal('modal-username');
}

// The copy button turns into a check mark for a moment.
let copiedTimer = 0;
function showCopied(){
  $('btn-copy-user-id').classList.add('is-done');
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(()=> $('btn-copy-user-id').classList.remove('is-done'), 1600);
}

export function setupUsername(){
  $('btn-username-edit').addEventListener('click', openUsernameDialog);
  $('username-form').addEventListener('submit', (ev)=>{ ev.preventDefault(); submitUsername(); });
  $('profile-username').addEventListener('input', ()=> showError(''));
  ['modal-username-close', 'btn-username-cancel'].forEach(id => $(id).addEventListener('click', ()=> closeModal('modal-username')));
  $('btn-copy-user-id').addEventListener('click', async ()=>{
    try{ await navigator.clipboard.writeText($('profile-user-id').textContent); toast('User ID copied'); showCopied(); }
    catch(e){ toast('Could not copy — select it manually', true); }
  });
}
