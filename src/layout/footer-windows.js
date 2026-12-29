// The windows opened from the footer: rules and about. Support and bug reports are in contact-window.js.
import { closeModal, openModal } from '../components/dialogs.js';
import { toast } from '../components/toast.js';
import { $ } from '../utils/format.js';
import { openContactModal, setupContactWindow } from './contact-window.js';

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

/* The phone's own share menu, or the address copied where there is none. */
async function shareApp(){
  const url = location.origin + location.pathname;
  if(navigator.share){
    try{ await navigator.share({ title: 'TDA Accounting', url }); }catch{ /* closed without sharing */ }
    return;
  }
  try{ await navigator.clipboard.writeText(url); toast('Link copied'); }
  catch{ toast('Could not copy — select it manually', true); }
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
  $('about-share').addEventListener('click', shareApp);
  setupContactWindow();
  for(const id of ['auth-help', 'load-error-help', 'banned-lock-help']) $(id).addEventListener('click', ()=> openContactModal('support'));
}
