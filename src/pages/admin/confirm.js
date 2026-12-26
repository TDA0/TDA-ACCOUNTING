import { $ } from '../../utils/format.js';
import { closeModal, openModal } from '../../components/dialogs.js';

// ---------- admin: in-app confirm dialog ----------
let admConfirmRes = null;
export function admConfirm(title, message, okText, typeText){
  return new Promise(res => {
    const inp = $('admin-confirm-type'), need = (typeText || '').toLowerCase();
    inp.style.display = need ? '' : 'none'; inp.value = '';
    inp.placeholder = need ? 'Type “' + typeText + '” to confirm' : '';
    $('admin-confirm-ok').disabled = !!need;
    inp.oninput = ()=>{ $('admin-confirm-ok').disabled = inp.value.trim().toLowerCase() !== need; };
    $('admin-confirm-title').textContent = title;
    $('admin-confirm-msg').textContent = message;
    $('admin-confirm-ok').textContent = okText || 'Confirm';
    admConfirmRes = res; openModal('modal-admin-confirm'); (need ? inp : $('admin-confirm-cancel')).focus();
  });
}
function admConfirmDone(v){ closeModal('modal-admin-confirm'); const r = admConfirmRes; admConfirmRes = null; if(r) r(v); }

export function setupConfirm() {
  $('admin-confirm-ok').addEventListener('click', ()=> admConfirmDone(true));
  $('admin-confirm-cancel').addEventListener('click', ()=> admConfirmDone(false));
  $('modal-admin-confirm').addEventListener('click', (ev)=>{ if(ev.target.id === 'modal-admin-confirm') admConfirmDone(false); });
  document.addEventListener('keydown', (ev)=>{ if(ev.key === 'Escape' && admConfirmRes) admConfirmDone(false); });
}
