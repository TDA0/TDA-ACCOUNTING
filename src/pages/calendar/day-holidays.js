// Holidays by name: the chip in the calendar, and the list on top of a day's window.
import { activityTypeById, dayRecord } from '../../domain/activities.js';
import { holidayNames } from '../../domain/holidays.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';

state.dayModalHolidays = []; // names in the open day window, saved with the day
let editing = -1; // the name being typed, if any
let onMarkChange = () => {};

const look = () => activityTypeById('holiday') || { icon: '🎉', color: '#9C4438' };
export const holidayColor = () => safeColor(look().color);

/* The chip in a day of the calendar. Several holidays share one, with their number. */
export function holidayChipHtml(date){
  const names = holidayNames(dayRecord(date));
  if(!names.length) return '';
  const chip = `<span class="actchip" style="--c:${holidayColor()}" title="${escapeHtml(names.join(' · '))}" translate="no">${escapeHtml(look().icon)}</span>`;
  return names.length > 1 ? `<span class="actchip-wrap">${chip}<span class="actchip-count">${names.length}</span></span>` : chip;
}

const viewHtml = (name, i, alone) => `
  <div class="birthday-info">
    <div class="birthday-name" data-saved>${escapeHtml(name)}</div>
    ${alone ? '<div class="birthday-meta"><span>Holiday</span></div>' : ''}
  </div>
  <button aria-label="Edit" class="btn icon holiday-edit" data-i="${i}" title="Edit" type="button">${icon('edit')}</button>`;
const editHtml = (name, i) => `
  <input aria-label="Holiday name" autocomplete="off" class="holiday-name" data-i="${i}" maxlength="120" placeholder="Holiday name" type="text" value="${escapeHtml(name)}">
  <button aria-label="Done" class="btn icon holiday-done" title="Done" type="button">${icon('check')}</button>
  <button aria-label="Remove this holiday" class="btn icon holiday-remove" data-i="${i}" title="Remove this holiday" type="button">${icon('delete')}</button>`;

export function renderDayHolidays(){
  const names = state.dayModalSelected.includes('holiday') ? state.dayModalHolidays : [];
  const several = names.length > 1;
  const badge = `<span class="ic-badge" style="--c:${holidayColor()}" aria-hidden="true" translate="no">${escapeHtml(look().icon)}</span>`;
  $('day-holidays').style.setProperty('--c', holidayColor());
  $('day-holidays').classList.toggle('several', several);
  $('day-holidays').innerHTML = (several ? `<div class="holiday-head">${badge}<div class="birthday-name">${names.length} holidays</div></div>` : '')
    + names.map((name, i) => `
      <div class="holiday-row">
        ${several ? '<span class="holiday-dot" aria-hidden="true"></span>' : badge}
        ${i === editing ? editHtml(name, i) : viewHtml(name, i, !several)}
      </div>`).join('');
}
export function openDayHolidays(rec){
  state.dayModalHolidays = holidayNames(rec);
  editing = -1;
  renderDayHolidays();
}

function edit(i){
  // A row left empty is dropped when another one is opened.
  const kept = state.dayModalHolidays.filter((name, n) => n === i || name.trim());
  const before = editing;
  editing = i < 0 ? -1 : state.dayModalHolidays.slice(0, i).filter(name => name.trim()).length;
  state.dayModalHolidays = kept;
  if(!kept.length) mark(false);
  renderDayHolidays();
  // The rows were drawn again: keep the keyboard where it was.
  ($('day-holidays').querySelector('.holiday-name') || $('day-holidays').querySelector(`.holiday-edit[data-i="${before}"]`) || $('day-holiday-add')).focus({ preventScroll: editing < 0 });
}
function mark(on){
  state.dayModalSelected = state.dayModalSelected.filter(id => id !== 'holiday').concat(on ? 'holiday' : []);
  onMarkChange();
}

export function setupDayHolidays(whenMarkChanges){
  onMarkChange = whenMarkChanges;
  $('day-holidays').addEventListener('input', (ev)=>{
    if(ev.target.matches('.holiday-name')) state.dayModalHolidays[ev.target.dataset.i] = ev.target.value;
  });
  $('day-holidays').addEventListener('keydown', (ev)=>{
    if(ev.key === 'Enter' && ev.target.matches('.holiday-name')){ ev.preventDefault(); edit(-1); }
  });
  $('day-holidays').addEventListener('click', (ev)=>{
    const button = ev.target.closest('button');
    if(!button) return;
    if(button.matches('.holiday-edit')) edit(Number(button.dataset.i));
    if(button.matches('.holiday-done')) edit(-1);
    if(button.matches('.holiday-remove')){ state.dayModalHolidays[button.dataset.i] = ''; edit(-1); }
  });
  $('day-holiday-add').addEventListener('click', ()=>{
    // Names hidden by unticking Holiday come back with it.
    if(!state.dayModalSelected.includes('holiday')) mark(true);
    const empty = state.dayModalHolidays.findIndex(name => !name.trim());
    edit(empty >= 0 ? empty : state.dayModalHolidays.push('') - 1);
  });
}
