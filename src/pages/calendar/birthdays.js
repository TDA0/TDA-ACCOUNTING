// The Birthdays card on the Calendar page, and how a birthday looks elsewhere in the calendar.
import { showNewRows } from '../../components/new-rows.js';
import { setupDisclosure } from '../../components/disclosure.js';
import { birthdaysOn, isMine, myBirthday, nextBirthday, saveBirthdays } from '../../domain/birthdays.js';
import { icon } from '../../icons/icons.js';
import { refreshGreeting } from '../../layout/greeting.js';
import { MONTH_NAMES, state } from '../../state.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { $, todayISO } from '../../utils/format.js';
import { renderReminders } from '../overview/reminders.js';
import { openBirthdayWindow } from './birthday-window.js';
import { renderActivityCalendar } from './calendar.js';

const SHOWN_AT_FIRST = 6;
let showAll = false;

const LOOKS = {
  me: { emoji: '👑', color: '#D9A021' },
  family: { emoji: '🎂', color: '#9C4438' },
  friend: { emoji: '🎂', color: '#2F6478' },
};
const lookOf = (b) => isMine(b) ? LOOKS.me : b.who === 'friend' ? LOOKS.friend : LOOKS.family;
const nameHtml = (b, mine) => isMine(b) ? `<span>${mine}</span>` : `<bdi translate="no">${escapeHtml(b.name)}</bdi>`;
const badgeHtml = (b) => `<span class="ic-badge" style="--c:${lookOf(b).color}" aria-hidden="true">${lookOf(b).emoji}</span>`;

/* The chip in a day of the calendar. Several birthdays share one, with their number. */
export function birthdayChipHtml(date){
  const list = birthdaysOn(date).map(({ birthday }) => birthday);
  if(!list.length) return '';
  const { emoji, color } = lookOf(list[0]);
  const names = list.filter(b => !isMine(b)).map(b => b.name).join(', ');
  const title = names ? `title="${escapeHtml(names)}" translate="no"` : 'title="Your birthday"';
  const chip = `<span class="actchip" style="--c:${color}" ${title}>${emoji}</span>`;
  return list.length > 1 ? `<span class="actchip-wrap">${chip}<span class="actchip-count">${list.length}</span></span>` : chip;
}
/* The birthdays of one day, in that day's window. */
export function renderDayBirthdays(date){
  $('day-birthdays').innerHTML = birthdaysOn(date).map(({ birthday: b, age }) => `
    <div class="day-birthday${isMine(b) ? ' mine' : ''}">
      ${badgeHtml(b)}
      <div class="birthday-info">
        <div class="birthday-name">${nameHtml(b, 'Your birthday')}</div>
        ${age ? `<div class="birthday-meta"><span>turns ${age}</span></div>` : ''}
      </div>
    </div>`).join('');
}

function metaHtml(b){
  const next = nextBirthday(b, todayISO());
  if(!next) return '';
  const parts = [`${MONTH_NAMES[b.month - 1]} ${b.day}`];
  if(b.enabled === false) parts.push('Turned off');
  else {
    parts.push(next.days === 0 ? 'today' : next.days === 1 ? 'tomorrow' : `in ${next.days} days`);
    if(next.age) parts.push(`turns ${next.age}`);
  }
  return parts.map(part => `<span>${part}</span>`).join('');
}
function rowHtml(b){
  const today = b.enabled !== false && nextBirthday(b, todayISO())?.days === 0;
  return `
    <div class="birthday-row${isMine(b) ? ' mine' : ''}${b.enabled === false ? ' off' : ''}" data-id="${escapeHtml(b.id)}">
      ${badgeHtml(b)}
      <div class="birthday-info">
        <div class="birthday-name">${nameHtml(b, today ? 'Happy birthday!' : 'Your birthday')}</div>
        <div class="birthday-meta">${metaHtml(b)}</div>
      </div>
      <button aria-label="Edit" class="btn icon birthday-edit" title="Edit" type="button">${icon('edit')}</button>
      <input aria-label="On the calendar every year" class="switch birthday-switch" role="switch" title="On the calendar every year" type="checkbox"${b.enabled === false ? '' : ' checked'}>
    </div>`;
}
const ADD_MINE = `
  <div class="birthday-row mine">
    <span class="ic-badge" style="--c:${LOOKS.me.color}" aria-hidden="true">${LOOKS.me.emoji}</span>
    <div class="birthday-info">
      <div class="birthday-name">Your birthday</div>
      <div class="birthday-meta"><span>Your day stands out in gold on the calendar.</span></div>
    </div>
    <button class="btn small primary" id="birthday-add-mine" type="button">Add</button>
  </div>`;

export function renderBirthdays(){
  const today = todayISO(), mine = myBirthday();
  $('my-birthday').innerHTML = mine ? rowHtml(mine) : ADD_MINE;
  // Soonest first, the ones turned off at the end.
  const order = (b) => (b.enabled === false ? 1000 : 0) + (nextBirthday(b, today)?.days ?? 1000);
  const others = state.birthdays.filter(b => !isMine(b)).sort((a, b) => order(a) - order(b));
  $('birthday-list').innerHTML = others.slice(0, showAll ? undefined : SHOWN_AT_FIRST).map(rowHtml).join('')
    || '<p class="hint">No birthdays of family or friends yet.</p>';
  showNewRows($('birthday-list'), others.map(b => b.id));
  $('birthday-show-all').hidden = others.length <= SHOWN_AT_FIRST;
  $('birthday-show-all').textContent = showAll ? 'Show fewer' : `Show all (${others.length})`;
}
/* After a birthday was added, changed or deleted. */
export function birthdaysChanged(){
  renderBirthdays();
  renderActivityCalendar();
  renderReminders();
  refreshGreeting();
  if(state.dayModalDate) renderDayBirthdays(state.dayModalDate);
}

async function onSwitch(id, on){
  const b = state.birthdays.find(x => x.id === id);
  if(!b) return;
  b.enabled = on;
  await saveBirthdays(on ? 'Birthday turned on' : 'Birthday turned off');
  birthdaysChanged();
  // The list was drawn again: keep the keyboard on the same switch.
  [...document.querySelectorAll('.birthday-row')].find(row => row.dataset.id === id)?.querySelector('.birthday-switch').focus({ preventScroll:true });
}

export function setupBirthdays() {
  setupDisclosure('birthday-toggle', 'birthday-card');
  $('birthday-card').addEventListener('click', (ev)=>{
    if(ev.target.closest('#birthday-add-mine')) openBirthdayWindow({ mine:true });
    const edit = ev.target.closest('.birthday-edit');
    if(edit) openBirthdayWindow({ id: edit.closest('.birthday-row').dataset.id });
  });
  $('birthday-card').addEventListener('change', (ev)=>{
    if(ev.target.matches('.birthday-switch')) onSwitch(ev.target.closest('.birthday-row').dataset.id, ev.target.checked);
  });
  $('birthday-add').addEventListener('click', ()=> openBirthdayWindow());
  $('birthday-show-all').addEventListener('click', ()=>{ showAll = !showAll; renderBirthdays(); });
  $('day-birthday-add').addEventListener('click', ()=> openBirthdayWindow({ date: state.dayModalDate }));
}
