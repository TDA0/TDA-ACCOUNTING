import { myProfile } from '../state.js';
import { $, todayISO } from '../utils/format.js';
import { escapeHtml } from '../utils/amount-input.js';
import { isMyBirthday } from '../domain/birthdays.js';
import { BIRTHDAY, greetingsAt } from './greeting-messages.js';

/* The greeting at the top of Overview. The site opens on New entry, so phones
   show it there too; on a computer the top bar has it on every other page. */
let greeting = '';
let message = '';

const suitedNow = () => isMyBirthday(todayISO()) ? BIRTHDAY : greetingsAt(new Date());
function pick(list, last){
  const others = list.length > 1 ? list.filter(text => text !== last) : list;
  return others[Math.floor(Math.random() * others.length)];
}
/* Chooses another greeting and message, never the ones already showing. */
export function changeGreeting(){
  const suited = suitedNow();
  greeting = pick(suited.greetings, greeting);
  message = pick(suited.messages, message);
  renderGreeting();
}
export function renderGreeting(){
  const name = (myProfile.username || '').trim();
  const html = (name ? `<span>${greeting},</span> <bdi translate="no">${escapeHtml(name)}</bdi>` : `<span>${greeting}</span>`)
    + '<span class="greeting-mark">!</span>';
  $('ov-greeting-message').textContent = message;
  document.querySelectorAll('[data-greeting]').forEach(el=>{ el.innerHTML = html; });
  renderClock();
}
function renderClock(){
  $('header-clock').textContent = new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
}
// A page left open must not still say "Good morning" in the evening, and the
// user's birthday is only known once the data has loaded.
export function refreshGreeting(){
  const suited = suitedNow();
  if(suited.greetings.includes(greeting) && suited.messages.includes(message)) renderClock();
  else changeGreeting();
}

export function setupGreeting() {
  changeGreeting();
  setInterval(refreshGreeting, 30000);
  document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) refreshGreeting(); });
}
