import { $ } from '../utils/format.js';

// ---------- toast / save indicator ----------
let toastTimer = null;
let saving = false; // a message that comes while a save is busy answers it
export function toast(msg, isErr){
  const el = $('toast');
  el.textContent = msg;
  // Starts its movement again when a message takes the place of another.
  el.classList.remove('show', 'err', 'done');
  el.getBoundingClientRect();
  el.classList.toggle('err', !!isErr);
  el.classList.toggle('done', !isErr && saving && $('save-dot').classList.contains('busy'));
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> el.classList.remove('show'), Math.max(2200, msg.length * 65));
  // "Enter an amount" is not a failed save: only an error during a save is.
  if(isErr && !$('save-dot').classList.contains('busy')) return;
  saving = false;
  $('save-indicator').textContent = isErr ? 'Save failed — check connection' : 'All changes saved';
  $('save-dot').classList.remove('busy');
  $('save-dot').classList.toggle('failed', !!isErr);
}
export const busyLoading = ()=>{ saving = false; showBusy('Loading…'); };
export const busySaving = ()=>{ saving = true; showBusy('Saving…'); };
function showBusy(words){
  $('save-indicator').textContent = words;
  $('save-dot').classList.remove('failed');
  $('save-dot').classList.add('busy');
}
