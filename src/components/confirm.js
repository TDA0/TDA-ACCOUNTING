import { $ } from '../utils/format.js';
import { closeModal, openModal } from './dialogs.js';

/* Asks before a step that cannot be undone. Resolves to true or false.
   With typeText, the button stays off until that text is typed. */
let pending = null;
export function askConfirm(title, message, okText, typeText){
  if(pending) finish(false); // only the newest question can be answered
  return new Promise(res => {
    const inp = $('confirm-type'), need = (typeText || '').toLowerCase();
    inp.style.display = need ? '' : 'none'; inp.value = '';
    inp.placeholder = need ? `Type “${typeText}” to confirm` : '';
    $('confirm-ok').disabled = !!need;
    inp.oninput = ()=>{ $('confirm-ok').disabled = inp.value.trim().toLowerCase() !== need; };
    $('confirm-title').textContent = title;
    $('confirm-msg').textContent = message;
    $('confirm-ok').textContent = okText || 'Confirm';
    pending = res; openModal('modal-confirm'); (need ? inp : $('confirm-cancel')).focus();
  });
}
function finish(v){ closeModal('modal-confirm'); const r = pending; pending = null; if(r) r(v); }

export function setupConfirm() {
  $('confirm-ok').addEventListener('click', ()=> finish(true));
  $('confirm-cancel').addEventListener('click', ()=> finish(false));
  $('modal-confirm').addEventListener('click', (ev)=>{ if(ev.target.id === 'modal-confirm') finish(false); });
}
