import { $ } from '../utils/format.js';

// ---------- toast / save indicator ----------
let toastTimer = null;
export function toast(msg, isErr){
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('err', !!isErr);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> el.classList.remove('show'), Math.max(2200, msg.length * 65));
  // "Enter an amount" is not a failed save: only an error during a save is.
  if(isErr && !$('save-dot').classList.contains('busy')) return;
  $('save-indicator').textContent = isErr ? 'Save failed — check connection' : 'All changes saved';
  $('save-dot').classList.remove('busy');
  $('save-dot').classList.toggle('failed', !!isErr);
}
export const busyLoading = ()=> showBusy('Loading…');
export const busySaving = ()=> showBusy('Saving…');
function showBusy(words){
  $('save-indicator').textContent = words;
  $('save-dot').classList.remove('failed');
  $('save-dot').classList.add('busy');
}
