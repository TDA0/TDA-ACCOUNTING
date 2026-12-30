// The window that turns two-step sign-in on and off. Turning it on goes through
// three parts (connect, key, confirm) and ends with "done"; "on" turns it off.
import { plainError } from '../../services/plain-error.js';
import { acceptCode, clearCode, refuseCode, setupCodeBoxes } from '../../components/code-boxes.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { waitOn } from '../../components/loading.js';
import { play, reshape } from '../../components/motion.js';
import { toast } from '../../components/toast.js';
import { codeIn, codeProblem, finishSetup, isSecondStepOn, startSetup, turnOff } from '../../services/second-step.js';
import { safeDataUrl } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';
import { checkAdminAccess } from '../admin/admin-access.js';

const PATH = ['connect', 'key', 'confirm'];
const BUTTON = { connect: 'Continue', key: 'I saved it', confirm: 'Turn on', on: 'Turn off', done: 'Done' };

let setup = null; // what the app has to be given, while it is being turned on
let part = 'connect';
let opening = 0;

function showError(words){
  $('second-step-error').textContent = words;
  $('second-step-error').hidden = !words;
}

function showPart(name){
  part = name;
  const at = PATH.indexOf(name);
  for(const section of $('second-step-parts').querySelectorAll('[data-part]')) section.hidden = section.dataset.part !== name;
  $('second-step-path').hidden = name === 'on';
  [...$('second-step-path').children].forEach((step, i)=>{
    step.classList.toggle('is-done', name === 'done' || i < at);
    if(i === at) step.setAttribute('aria-current', 'step'); else step.removeAttribute('aria-current');
  });
  $('second-step-field').hidden = name !== 'confirm' && name !== 'on';
  $('second-step-others').hidden = name !== 'confirm';
  $('second-step-back').hidden = at < 1;
  $('second-step-save').textContent = BUTTON[name];
  $('second-step-save').classList.toggle('danger', name === 'on');
  $('second-step-save').classList.toggle('primary', name !== 'on');
  showError('');
  clearCode($('second-step-code'));
}
/* side: 1 for the next part, -1 for the one before. */
function goTo(name, side = 1){
  const parts = $('second-step-parts');
  reshape(parts, ()=> showPart(name));
  parts.closest('.modal-box').scrollTop = 0;
  const from = side * (document.documentElement.dir === 'rtl' ? -28 : 28);
  for(const el of parts.children) if(!el.hidden) play(el, [{ opacity: 0, translate: `${from}px 0` }, {}]);
  if(name === 'confirm') $('second-step-code').focus({ preventScroll: true });
  else parts.querySelector(`[data-part="${name}"] h3`).focus({ preventScroll: true });
}

/* Groups of four are easier to write down. Copied or read out, the key is whole. */
function showKey(key){
  $('second-step-key').replaceChildren(...(key.match(/.{1,4}/g) ?? []).map(four => Object.assign(document.createElement('span'), { textContent: four })));
}
function fillIn(){
  $('second-step-picture').src = safeDataUrl(setup?.picture);
  showKey(setup?.key ?? '');
  $('second-step-link').href = setup?.link.startsWith('otpauth://') ? setup.link : '#';
}
// The key must not stay on the page once it is not needed any more.
function forget(){
  setup = null;
  showKey('');
  $('second-step-picture').removeAttribute('src');
  $('second-step-link').removeAttribute('href');
}

export async function openSecondStep(button){
  const mine = ++opening;
  const done = waitOn(button);
  try{
    const isOn = await isSecondStepOn();
    const started = isOn ? null : await startSetup();
    if(mine !== opening) return;
    setup = started;
    fillIn();
    showPart(isOn ? 'on' : 'connect');
    openModal('modal-second-step');
  }catch(e){
    toast(plainError(e), true);
  }finally{
    done();
  }
}
function close(){
  closeModal('modal-second-step');
  forget();
}

async function submitCode(){
  if($('second-step-save').disabled) return;
  const input = $('second-step-code');
  const code = codeIn(input.value);
  if(!code){ showError('Type the 6 digits from the app.'); input.focus(); return; }
  showError('');
  const turningOn = setup;
  const isStillOpen = ()=> $('modal-second-step').classList.contains('open') && setup === turningOn;
  const done = waitOn($('second-step-save'), 'Checking…');
  let failed = null;
  try{
    if(turningOn) await finishSetup(turningOn.id, code); else await turnOff(code);
  }catch(e){ failed = e; }
  if(!failed && turningOn && isStillOpen()) await acceptCode(input);
  done();
  if(failed){
    if(!isStillOpen()) return;
    showError(codeProblem(failed));
    refuseCode(input);
    return;
  }
  checkAdminAccess(); // the Admin page opens only with it
  if(turningOn && isStillOpen()){
    forget();
    goTo('done');
    return;
  }
  // Closed while the code was being checked: the answer still has to be seen.
  toast(turningOn ? 'Two-step sign-in is on' : 'Two-step sign-in is off');
  if(isStillOpen()) close();
}
function next(){
  if(part === 'connect') goTo('key');
  else if(part === 'key') goTo('confirm');
  else if(part === 'done') close();
  else submitCode();
}

export function setupSecondStep(){
  // Turning it off waits for the button, so that it never happens by typing alone.
  setupCodeBoxes($('second-step-code'), ()=>{ if(part === 'confirm') submitCode(); });
  $('second-step-form').addEventListener('submit', (ev)=>{ ev.preventDefault(); next(); });
  $('second-step-back').addEventListener('click', ()=> goTo(PATH[PATH.indexOf(part) - 1], -1));
  $('second-step-close').addEventListener('click', close);
  $('modal-second-step').addEventListener('click', (ev)=>{ if(ev.target.id === 'modal-second-step') close(); });
  $('second-step-copy').addEventListener('click', async ()=>{
    try{ await navigator.clipboard.writeText($('second-step-key').textContent); toast('Setup key copied'); }
    catch(e){ toast('Could not copy — select it manually', true); }
  });
  $('btn-admin-second-step').addEventListener('click', (ev)=> openSecondStep(ev.currentTarget));
}
