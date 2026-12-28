import { $ } from '../utils/format.js';
import { closeOnBack } from './back-button.js';

// ---------- modals ----------
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex="0"]';
const openedFrom = new Map(); // dialog id -> the control that had focus before it opened

const visibleControls = (dialog) =>
  [...dialog.querySelectorAll(FOCUSABLE)].filter(el => !el.disabled && el.offsetParent !== null);
const topDialog = () => {
  const open = document.querySelectorAll('.modal-overlay.open');
  return open.length ? open[open.length - 1] : null;
};

/* The button that closes a dialog. A dialog that has to be answered has none. */
export const closeButtonOf = (dialog) => dialog.querySelector('.modal-close, [id$="-cancel"]');
const backStops = new Map(); // dialog id -> stops listening to the Back button

export function openModal(id){
  const dialog = $(id);
  if(!dialog.classList.contains('open')){
    openedFrom.set(id, document.activeElement);
    if(closeButtonOf(dialog)) backStops.set(id, closeOnBack(()=> closeButtonOf(dialog).click()));
  }
  dialog.classList.add('open');
  dialog.querySelector('.modal-box').focus({preventScroll:true});
}
export function closeModal(id){
  $(id).classList.remove('open');
  backStops.get(id)?.();
  backStops.delete(id);
  const before = openedFrom.get(id);
  openedFrom.delete(id);
  if(before && before.isConnected) before.focus({preventScroll:true});
}

/* Closes the dialog on top the way its own button does. False when none is open. */
export function closeTopDialog(){
  const dialog = topDialog();
  if(!dialog) return false;
  closeButtonOf(dialog)?.click();
  return true;
}

/* Escape closes the top dialog through its own close or cancel button, so
   dialogs that wait for an answer still get one. Tab stays inside it. */
function onDialogKeydown(ev){
  const dialog = topDialog();
  if(!dialog) return;
  if(ev.key === 'Escape'){
    const close = closeButtonOf(dialog);
    if(close){ ev.preventDefault(); close.click(); }
    return;
  }
  if(ev.key !== 'Tab') return;
  const controls = visibleControls(dialog);
  if(!controls.length) return;
  const first = controls[0], last = controls[controls.length - 1];
  const inside = dialog.contains(document.activeElement) && document.activeElement !== dialog.querySelector('.modal-box');
  if(ev.shiftKey && (document.activeElement === first || !inside)){ ev.preventDefault(); last.focus(); }
  else if(!ev.shiftKey && (document.activeElement === last || !inside)){ ev.preventDefault(); first.focus(); }
}

/* A press that starts inside a dialog and ends beside it, as when selecting text
   in a field, also counts as a click on the backdrop. It must not close anything. */
function ignoreDragsOutOfDialogs(){
  let pressed = null;
  document.addEventListener('pointerdown', (ev)=>{ pressed = ev.target; }, true);
  document.addEventListener('click', (ev)=>{
    const from = pressed;
    pressed = null;
    if(from && from !== ev.target && ev.target.classList?.contains('modal-overlay')) ev.stopPropagation();
  }, true);
}

export function setupDialogs() {
  ignoreDragsOutOfDialogs();
  document.addEventListener('keydown', onDialogKeydown);
  document.querySelectorAll('.modal-overlay').forEach(ov=>{
    // The onboarding modal is mandatory (new profiles must set a username +
    // photo before continuing) — it deliberately has no close button, and
    // is excluded here so a stray backdrop click can't dismiss it early.
    if(ov.id === 'modal-onboarding') return;
    ov.addEventListener('click', (ev)=>{ if(ev.target === ov) closeModal(ov.id); });
  });
}
