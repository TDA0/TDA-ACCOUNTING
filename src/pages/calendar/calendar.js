import { scrollStyle } from '../../components/motion.js';
import { icon } from '../../icons/icons.js';
import { MONTH_NAMES, state } from '../../state.js';
import { $, todayISO } from '../../utils/format.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { activityTypeById, countActivityDays, countActivityInstances, dayRecord, gymStreaks } from '../../domain/activities.js';
import { isMyBirthday } from '../../domain/birthdays.js';
import { birthdayChipHtml } from './birthdays.js';
import { openDayActivityModal } from './day-window.js';

// ---------- activity calendar tracker ----------
export const actCalState = { year: new Date().getFullYear(), month: new Date().getMonth() };
state.dayModalDate = null; // the date currently open in the day-activity modal
state.dayModalSelected = []; // typeIds currently checked in that modal

// Bulk multi-day selection ("Select multiple days" mode on the calendar).
// Lets one activity (e.g. Holiday) get applied to several dates at once
// instead of opening the single-day modal over and over.
let bulkSelectMode = false;
export let bulkSelectedDates = new Set();
state.bulkModalSelected = []; // typeIds checked in the bulk-apply modal

export function renderActivityCalendar(){
  const y = actCalState.year, m = actCalState.month;
  $('actcal-title').textContent = MONTH_NAMES[m] + ' ' + y;
  const first = new Date(y, m, 1);
  // Monday-first offset: getDay() is 0=Sun..6=Sat, we want 0=Mon..6=Sun.
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m+1, 0).getDate();
  const todayStr = todayISO();
  const weekdayLabels = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

  let html = weekdayLabels.map(w=>`<div class="actcal-weekday">${w}</div>`).join('');
  for(let i=0;i<startOffset;i++) html += `<div class="actcal-cell empty"></div>`;

  for(let day=1; day<=daysInMonth; day++){
    const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const rec = dayRecord(dateStr);
    const acts = (rec && rec.activities) || [];
    const isToday = dateStr === todayStr;
    const isSelected = bulkSelectMode && bulkSelectedDates.has(dateStr);
    const chips = acts.slice(0,6).map(id=>{
      const t = activityTypeById(id);
      if(!t) return '';
      // For Holiday specifically, the note holds the actual holiday
      // name(s) — multiple holidays landing on the same day are joined
      // with " & " (see mergeHolidayNote). Surface the full list in the
      // tooltip, and if there's more than one, show a small count badge
      // on the chip itself so it's visible at a glance without hovering.
      const holidayNames = (id === 'holiday' && rec && rec.note) ? rec.note.split(/\s*&\s*/).filter(Boolean) : [];
      const title = (id === 'holiday' && rec && rec.note) ? `${t.name}: ${rec.note}` : t.name;
      const chip = `<span class="actchip" style="--c:${safeColor(t.color)}" title="${escapeHtml(title)}"><span class="ic" data-saved>${escapeHtml(t.icon)}</span></span>`;
      if(holidayNames.length > 1){
        return `<span class="actchip-wrap" title="${escapeHtml(title)}">${chip}<span class="actchip-count">${holidayNames.length}</span></span>`;
      }
      return chip;
    }).join('');
    const more = acts.length > 6 ? `<span class="acmore">+${acts.length-6}</span>` : '';
    // A note is no longer shown as its own activity-style chip in the
    // dots row — instead a small 📝 pen badge sits in the cell's top
    // right corner, separate from the actual activity icons.
    const noteBadge = (rec && rec.note) ? `<span class="actcal-note-badge" title="${escapeHtml(rec.note)}">${icon('note')}</span>` : '';
    html += `
      <div class="actcal-cell${isToday ? ' today' : ''}${isMyBirthday(dateStr) ? ' my-birthday' : ''}${isSelected ? ' bulk-selected' : ''}" data-date="${dateStr}" role="button" tabindex="0">
        <span class="bulk-check">${icon('check')}</span>
        ${noteBadge}
        <span class="acn">${day}</span>
        <div class="acdots">${birthdayChipHtml(dateStr)}${chips}${more}</div>
      </div>
    `;
  }
  for(let i=startOffset+daysInMonth; i%7; i++) html += `<div class="actcal-cell empty"></div>`;
  $('actcal-grid-wrap').innerHTML = html;
  $('actcal-grid-wrap').querySelectorAll('.actcal-cell:not(.empty)').forEach(cell=>{
    cell.addEventListener('click', ()=>{
      const dateStr = cell.dataset.date;
      if(bulkSelectMode){
        if(bulkSelectedDates.has(dateStr)) bulkSelectedDates.delete(dateStr);
        else bulkSelectedDates.add(dateStr);
        cell.classList.toggle('bulk-selected', bulkSelectedDates.has(dateStr));
        updateBulkBar();
      } else {
        openDayActivityModal(dateStr);
      }
    });
  });
}

export function updateBulkBar(){
  const n = bulkSelectedDates.size;
  $('actcal-bulk-count').textContent = n === 1 ? '1 day selected' : `${n} days selected`;
  $('actcal-bulk-apply').disabled = n === 0;
}

function setBulkSelectMode(on){
  bulkSelectMode = on;
  $('actcal-bulk-toggle').textContent = on ? 'Cancel selection' : 'Select multiple days';
  $('actcal-bulk-toggle').classList.toggle('active', on);
  $('actcal-bulk-bar').style.display = on ? 'flex' : 'none';
  if(!on) bulkSelectedDates.clear();
  updateBulkBar();
  renderActivityCalendar();
}

export function renderActivityStats(){
  const y = actCalState.year, m = actCalState.month;
  const workM = countActivityDays('work', {year:y, month:m});
  const workY = countActivityDays('work', {year:y});
  const offM = countActivityDays('dayoff', {year:y, month:m});
  const offY = countActivityDays('dayoff', {year:y});
  const holM = countActivityInstances('holiday', {year:y, month:m});
  const holY = countActivityInstances('holiday', {year:y});
  $('actstat-grid').innerHTML = `
    <div class="actstat-box"><div class="lbl">Work days (this month)</div><div class="val">${workM}</div></div>
    <div class="actstat-box dayoff"><div class="lbl">Days off (this month)</div><div class="val">${offM}</div></div>
    <div class="actstat-box"><div class="lbl">Work days (${y})</div><div class="val">${workY}</div></div>
    <div class="actstat-box dayoff"><div class="lbl">Days off (${y})</div><div class="val">${offY}</div></div>
    <div class="actstat-box"><div class="lbl">Holidays (this month)</div><div class="val">${holM}</div></div>
    <div class="actstat-box"><div class="lbl">Holidays (${y})</div><div class="val">${holY}</div></div>
  `;
  const gymM = countActivityDays('gym', {year:y, month:m});
  const gymY = countActivityDays('gym', {year:y});
  const streaks = gymStreaks();
  $('gymstat-grid').innerHTML = `
    <div class="actstat-box gym"><div class="lbl">Gym days (this month)</div><div class="val">${gymM}</div></div>
    <div class="actstat-box gym"><div class="lbl">Gym days (${y})</div><div class="val">${gymY}</div></div>
    <div class="actstat-box gym"><div class="lbl">Current streak</div><div class="val">${streaks.current}</div></div>
    <div class="actstat-box gym"><div class="lbl">Longest streak</div><div class="val">${streaks.longest}</div></div>
    <div class="actstat-box"><div class="lbl">Days without gym</div><div class="val">${streaks.daysWithout === null ? '—' : streaks.daysWithout}</div></div>
  `;
}

export function setupCalendar() {
  $('actcal-bulk-toggle').addEventListener('click', ()=> setBulkSelectMode(!bulkSelectMode));
  // Public Holidays card is tucked away behind a button — tap to show/hide.
  $('holiday-toggle').addEventListener('click', ()=>{
    const card = $('holiday-card');
    const show = card.style.display === 'none';
    card.style.display = show ? '' : 'none';
    $('holiday-toggle').setAttribute('aria-expanded', show ? 'true' : 'false');
    if(show) card.scrollIntoView({behavior:scrollStyle(), block:'nearest'});
  });
  $('actcal-bulk-cancel').addEventListener('click', ()=> setBulkSelectMode(false));
  $('actcal-bulk-clear').addEventListener('click', ()=>{
    bulkSelectedDates.clear();
    updateBulkBar();
    renderActivityCalendar();
  });
  $('actcal-bulk-selectall').addEventListener('click', ()=>{
    const y = actCalState.year, m = actCalState.month;
    const daysInMonth = new Date(y, m+1, 0).getDate();
    for(let day=1; day<=daysInMonth; day++){
      bulkSelectedDates.add(`${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`);
    }
    updateBulkBar();
    renderActivityCalendar();
  });
}

export function setupMonthButtons() {
  $('actcal-prev').addEventListener('click', ()=>{
    actCalState.month -= 1;
    if(actCalState.month < 0){ actCalState.month = 11; actCalState.year -= 1; }
    renderActivityCalendar(); renderActivityStats();
  });
  $('actcal-next').addEventListener('click', ()=>{
    actCalState.month += 1;
    if(actCalState.month > 11){ actCalState.month = 0; actCalState.year += 1; }
    renderActivityCalendar(); renderActivityStats();
  });
  $('actcal-today').addEventListener('click', ()=>{
    const now = new Date();
    actCalState.year = now.getFullYear();
    actCalState.month = now.getMonth();
    renderActivityCalendar(); renderActivityStats();
  });
}
