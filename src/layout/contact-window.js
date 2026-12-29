// "Contact support" and "Report a bug": one window that writes a message and hands it
// to the person's own email app or WhatsApp. Nothing is sent from here.
import { closeModal, openModal } from '../components/dialogs.js';
import { toast } from '../components/toast.js';
import { APP_VERSION, BUG_REPORT_EMAIL, SUPPORT_EMAIL, SUPPORT_WHATSAPP } from '../config.js';
import { myProfile, state } from '../state.js';
import { $ } from '../utils/format.js';

const KINDS = {
  bug: {
    title: 'Report a bug',
    sub: 'Tell us what went wrong. We read every report.',
    label: 'What happened?',
    placeholder: 'What did you press, and what did you see?',
    subject: 'TDA Accounting: bug report',
    address: BUG_REPORT_EMAIL,
  },
  support: {
    title: 'Contact support',
    sub: 'Look for a quick answer, or write to us.',
    label: 'How can we help?',
    placeholder: 'Type your question or message…',
    subject: 'TDA Accounting: support',
    address: SUPPORT_EMAIL,
  },
};
const PAGE_NAMES = {
  overview: 'Overview', add: 'New entry', list: 'Entries', tracker: 'Calendar', accounts: 'Accounts', budgets: 'Budgets', bills: 'Bills',
  recurring: 'Recurring', categories: 'Categories', stats: 'Statistics', report: 'Print report', profile: 'Profile', settings: 'Settings',
};
let kind = 'bug';
let writer; // whose message is in the window: nobody else may find it there
const drafts = { bug: '', support: '' };

function pageInView(){
  if($('main-app').style.display !== 'block') return 'Sign-in page';
  const panel = document.querySelector('.panel.active');
  return PAGE_NAMES[panel?.id.replace('panel-', '')] || 'Somewhere else';
}
function detailLines(){
  return [
    kind === 'support' && `Page: ${$('contact-page').value}`,
    `Version: ${APP_VERSION} (${import.meta.env.VITE_BUILT_AT})`,
    `Language: ${state.currentLang}, screen: ${innerWidth} x ${innerHeight}`,
    `Browser: ${navigator.userAgent}`,
    state.currentUser ? `User ID: ${state.currentUser.id}` : 'No account, this device only',
  ].filter(Boolean);
}
const showDetails = () => {
  const on = $('contact-details-on').checked;
  $('contact-details-text').hidden = !on;
  $('contact-details-text').textContent = on ? detailLines().join('\n') : '';
};
function wholeMessage(){
  const name = $('contact-name').value.trim();
  const email = $('contact-email').value.trim();
  const about = [
    kind === 'bug' && `Page: ${$('contact-page').value}`,
    name && `Name: ${name}`,
    email && `Reply to: ${email}`,
    ...($('contact-details-on').checked ? detailLines() : []),
  ].filter(Boolean);
  return [$('contact-message').value.trim(), ...(about.length ? ['', ...about] : [])].join('\n');
}

function showError(field, words){
  $(field + '-error').textContent = words;
  $(field).toggleAttribute('aria-invalid', !!words);
}
function clearErrors(){
  showError('contact-message', '');
  showError('contact-email', '');
}
/* Says at the field itself what is missing, and goes there. */
function isReady(){
  clearErrors();
  const wrong = !$('contact-message').value.trim() ? ['contact-message', 'Write a message first']
    : !$('contact-email').validity.valid ? ['contact-email', 'Check this email address'] : null;
  if(!wrong) return true;
  showError(...wrong);
  $(wrong[0]).focus();
  return false;
}

export function openContactModal(type){
  const user = state.currentUser?.id || '';
  if(user !== writer){
    writer = user;
    drafts.bug = drafts.support = '';
    $('contact-email').value = state.currentUser?.email || '';
    $('contact-name').value = myProfile.username || '';
  }
  kind = type;
  const words = KINDS[type];
  $('contact-modal-title').textContent = words.title;
  $('contact-modal-sub').textContent = words.sub;
  $('contact-message-label').textContent = words.label;
  $('contact-message').placeholder = words.placeholder;
  $('contact-message').value = drafts[type];
  $('contact-address').textContent = words.address;
  $('contact-page').value = pageInView();
  $('contact-page-field').hidden = type !== 'bug';
  $('contact-answers').hidden = $('contact-write-title').hidden = type !== 'support';
  document.querySelectorAll('#contact-answers .rule').forEach((answer)=>{ answer.open = false; });
  clearErrors();
  showDetails();
  openModal('modal-contact');
  $('modal-contact').querySelector('.modal-box').scrollTop = 0;
}

export function setupContactWindow(){
  $('modal-contact-close').addEventListener('click', ()=> closeModal('modal-contact'));
  $('contact-message').addEventListener('input', ()=>{
    drafts[kind] = $('contact-message').value;
    showError('contact-message', '');
  });
  $('contact-email').addEventListener('input', ()=> showError('contact-email', ''));
  $('contact-details-on').addEventListener('change', showDetails);
  // Real links, so the browser opens the other app itself and never blocks it as a pop-up.
  const handOver = (id, address, words) => $(id).addEventListener('click', (ev)=>{
    if(!isReady()){ ev.preventDefault(); return; }
    $(id).href = address();
    toast(words);
  });
  handOver('contact-send', ()=> `mailto:${KINDS[kind].address}?subject=${encodeURIComponent(KINDS[kind].subject)}&body=${encodeURIComponent(wholeMessage().replaceAll('\n', '\r\n'))}`, 'Opening your email app…');
  handOver('contact-whatsapp', ()=> `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(wholeMessage())}`, 'Opening WhatsApp…');
  $('contact-copy').addEventListener('click', async ()=>{
    if(!isReady()) return;
    try{ await navigator.clipboard.writeText(wholeMessage()); toast('Message copied'); }
    catch{ toast('Could not copy — select it manually', true); }
  });
}
