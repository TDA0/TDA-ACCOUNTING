// The windows opened from the footer: rules, about, bug report and support.
import { closeModal, openModal } from '../components/dialogs.js';
import { toast } from '../components/toast.js';
import { BUG_REPORT_EMAIL, SUPPORT_EMAIL } from '../config.js';
import { state } from '../state.js';
import { $ } from '../utils/format.js';

/* One window leads to another: the first closes, so Back never has two to go through. */
function moveOn(from, open){
  closeModal(from);
  open();
}

/* Each rule opens on its own; this button opens or closes them all. */
function setupRules(){
  const button = $('rules-open-all');
  const rules = [...document.querySelectorAll('#modal-rules .rule')];
  const allOpen = () => rules.every(rule => rule.open);
  const showState = () => { button.textContent = allOpen() ? 'Close all sections' : 'Open all sections'; };
  button.addEventListener('click', ()=>{
    const open = !allOpen();
    rules.forEach(rule => { rule.open = open; });
    showState();
  });
  rules.forEach(rule => rule.addEventListener('toggle', showState));
  $('rules-contact').addEventListener('click', ()=> moveOn('modal-rules', ()=> openContactModal('support')));
}
function openRules(){
  openModal('modal-rules');
  $('modal-rules').querySelector('.modal-box').scrollTop = 0;
}
function openAbout(){
  openModal('modal-about');
  $('modal-about').querySelector('.modal-box').scrollTop = 0;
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

export function setupFooterWindows() {
  setupRules();
  $('btn-footer-rules').addEventListener('click', openRules);
  $('auth-rules').addEventListener('click', openRules);
  $('modal-rules-close').addEventListener('click', ()=> closeModal('modal-rules'));
  $('btn-footer-about').addEventListener('click', openAbout);
  $('about-rules').addEventListener('click', ()=> moveOn('modal-about', openRules));
  $('about-contact').addEventListener('click', ()=> moveOn('modal-about', ()=> openContactModal('support')));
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
