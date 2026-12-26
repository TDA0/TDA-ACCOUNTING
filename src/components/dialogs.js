import { state } from '../state.js';
import { BUG_REPORT_EMAIL, SUPPORT_EMAIL } from '../config.js';
import { $ } from '../utils/format.js';
import { toast } from './toast.js';
import { renderJobTitleHistory } from '../pages/profile/profile-data.js';

// ---------- modals ----------
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex="0"]';
const openedFrom = new Map(); // dialog id -> the control that had focus before it opened

const visibleControls = (dialog) =>
  [...dialog.querySelectorAll(FOCUSABLE)].filter(el => !el.disabled && el.offsetParent !== null);
const topDialog = () => {
  const open = document.querySelectorAll('.modal-overlay.open');
  return open.length ? open[open.length - 1] : null;
};

export function openModal(id){
  const dialog = $(id);
  if(!dialog.classList.contains('open')) openedFrom.set(id, document.activeElement);
  dialog.classList.add('open');
  dialog.querySelector('.modal-box').focus({preventScroll:true});
}
export function closeModal(id){
  $(id).classList.remove('open');
  const before = openedFrom.get(id);
  openedFrom.delete(id);
  if(before && before.isConnected) before.focus({preventScroll:true});
}

/* Escape closes the top dialog through its own close or cancel button, so
   dialogs that wait for an answer still get one. Tab stays inside it. */
function onDialogKeydown(ev){
  const dialog = topDialog();
  if(!dialog) return;
  if(ev.key === 'Escape'){
    const close = dialog.querySelector('.modal-close, [id$="-cancel"]');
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

let contactType = 'bug';
function openContactModal(type){
  contactType = type;
  if(type === 'bug'){
    $('contact-modal-title').textContent = 'Report a bug';
    $('contact-modal-sub').textContent = "Tell us what went wrong — this opens your email app with the details filled in.";
    $('contact-message-label').textContent = 'What happened?';
    $('contact-message').placeholder = 'Describe the issue in as much detail as you can…';
  } else {
    $('contact-modal-title').textContent = 'Contact support';
    $('contact-modal-sub').textContent = "Have a question or need help? This opens your email app with your message filled in.";
    $('contact-message-label').textContent = 'How can we help?';
    $('contact-message').placeholder = 'Type your question or message…';
  }
  if(state.currentUser && state.currentUser.email && !$('contact-email').value){
    $('contact-email').value = state.currentUser.email;
  }
  openModal('modal-contact');
}

export function setupDialogs() {
  document.addEventListener('keydown', onDialogKeydown);
  document.querySelectorAll('.modal-overlay').forEach(ov=>{
    // The onboarding modal is mandatory (new profiles must set a username +
    // photo before continuing) — it deliberately has no close button, and
    // is excluded here so a stray backdrop click can't dismiss it early.
    if(ov.id === 'modal-onboarding') return;
    ov.addEventListener('click', (ev)=>{ if(ev.target === ov) closeModal(ov.id); });
  });

  $('btn-jobtitle-history').addEventListener('click', ()=>{
    state.jthEditingDate = null;
    renderJobTitleHistory();
    openModal('modal-jobtitle-history');
  });
  $('modal-jobtitle-history-close').addEventListener('click', ()=> closeModal('modal-jobtitle-history'));

  $('btn-footer-rules').addEventListener('click', ()=> openModal('modal-rules'));
  $('modal-rules-close').addEventListener('click', ()=> closeModal('modal-rules'));
  $('btn-footer-about').addEventListener('click', ()=> openModal('modal-about'));
  $('modal-about-close').addEventListener('click', ()=> closeModal('modal-about'));
  $('btn-footer-bug').addEventListener('click', ()=> openContactModal('bug'));
  $('btn-footer-support').addEventListener('click', ()=> openContactModal('support'));
  $('modal-contact-close').addEventListener('click', ()=> closeModal('modal-contact'));
  $('contact-cancel').addEventListener('click', ()=> closeModal('modal-contact'));

  $('contact-send').addEventListener('click', ()=>{
    const name = $('contact-name').value.trim();
    const fromEmail = $('contact-email').value.trim();
    const message = $('contact-message').value.trim();
    if(!message){ toast('Write a message first', true); return; }
    const to = contactType === 'bug' ? BUG_REPORT_EMAIL : SUPPORT_EMAIL;
    const subject = contactType === 'bug' ? 'TDA Accounting — Bug report' : 'TDA Accounting — Support request';
    const bodyLines = [];
    if(name) bodyLines.push('From: ' + name);
    if(fromEmail) bodyLines.push('Reply-to: ' + fromEmail);
    bodyLines.push('');
    bodyLines.push(message);
    const mailto = 'mailto:' + encodeURIComponent(to) +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(bodyLines.join('\n'));
    window.location.href = mailto;
    toast('Opening your email app…');
  });
}
