import { state } from '../state.js';
import { BUG_REPORT_EMAIL, SUPPORT_EMAIL } from '../config.js';
import { $ } from '../utils/format.js';
import { toast } from './toast.js';
import { renderJobTitleHistory } from '../pages/profile/profile-data.js';

// ---------- modals ----------
export function openModal(id){ $(id).classList.add('open'); }
export function closeModal(id){ $(id).classList.remove('open'); }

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
