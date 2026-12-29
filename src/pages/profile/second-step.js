// The window that turns two-step sign-in on and off.
import { closeModal, openModal } from '../../components/dialogs.js';
import { waitOn } from '../../components/loading.js';
import { toast } from '../../components/toast.js';
import { codeIn, codeProblem, finishSetup, isSecondStepOn, startSetup, turnOff } from '../../services/second-step.js';
import { safeDataUrl } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';
import { checkAdminAccess } from '../admin/admin-access.js';

let setup = null; // what the app has to be given, while it is being turned on
let opening = 0;

function showError(words){
  $('second-step-error').textContent = words;
  $('second-step-error').hidden = !words;
}
function show(isOn){
  $('second-step-sub').textContent = isOn
    ? 'It is on. To turn it off, type a code from your authenticator app.'
    : 'Signing in then takes your password and a code from your phone, so a stolen password is not enough. Your other devices are signed out.';
  $('second-step-setup').hidden = isOn;
  $('second-step-save').textContent = isOn ? 'Turn off' : 'Turn on';
  $('second-step-save').classList.toggle('danger', isOn);
  $('second-step-save').classList.toggle('primary', !isOn);
  $('second-step-picture').src = safeDataUrl(setup?.picture);
  $('second-step-key').textContent = setup?.key ?? '';
  $('second-step-link').href = setup?.link.startsWith('otpauth://') ? setup.link : '#';
}

export async function openSecondStep(button){
  const mine = ++opening;
  const done = waitOn(button);
  try{
    const isOn = await isSecondStepOn();
    const started = isOn ? null : await startSetup();
    if(mine !== opening) return;
    setup = started;
    show(isOn);
    showError('');
    $('second-step-code').value = '';
    openModal('modal-second-step');
  }catch(e){
    toast(e.message || 'Something went wrong. Try again.', true);
  }finally{
    done();
  }
}
// The key must not stay on the page after the window closes.
function close(){
  closeModal('modal-second-step');
  setup = null;
  $('second-step-key').textContent = '';
  $('second-step-picture').removeAttribute('src');
  $('second-step-link').removeAttribute('href');
}

async function submit(){
  const code = codeIn($('second-step-code').value);
  if(!code){ showError('Type the 6 digits from the app.'); $('second-step-code').focus(); return; }
  showError('');
  const done = waitOn($('second-step-save'), 'Checking…');
  try{
    if(setup) await finishSetup(setup.id, code); else await turnOff(code);
    toast(setup ? 'Two-step sign-in is on' : 'Two-step sign-in is off');
    close();
    checkAdminAccess(); // the Admin page opens only with it
  }catch(e){
    showError(codeProblem(e));
    $('second-step-code').select();
  }
  done();
}

export function setupSecondStep(){
  $('second-step-form').addEventListener('submit', (ev)=>{ ev.preventDefault(); submit(); });
  $('second-step-close').addEventListener('click', close);
  $('second-step-cancel').addEventListener('click', close);
  $('modal-second-step').addEventListener('click', (ev)=>{ if(ev.target.id === 'modal-second-step') close(); });
  $('second-step-copy').addEventListener('click', async ()=>{
    try{ await navigator.clipboard.writeText($('second-step-key').textContent); toast('Setup key copied'); }
    catch(e){ toast('Could not copy — select it manually', true); }
  });
  $('btn-admin-second-step').addEventListener('click', (ev)=> openSecondStep(ev.currentTarget));
}
