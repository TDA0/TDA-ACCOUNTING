// The window that sets the activities and note of one day.
import { closeModal, openModal } from '../../components/dialogs.js';
import { dayRecord, enabledActivityTypes, saveActivityRecords } from '../../domain/activities.js';
import { dayNote, makeDay } from '../../domain/holidays.js';
import { icon } from '../../icons/icons.js';
import { renderDayBirthdays } from './birthdays.js';
import { renderActivityStats } from './activity-figures.js';
import { renderActivityCalendar } from './calendar.js';
import { openDayHolidays, renderDayHolidays, setupDayHolidays } from './day-holidays.js';
import { state } from '../../state.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { $ } from '../../utils/format.js';

export function openDayActivityModal(dateStr){
  state.dayModalDate = dateStr;
  const rec = dayRecord(dateStr) || {activities:[], note:''};
  state.dayModalSelected = (rec.activities || []).slice();
  const note = dayNote(rec);
  const d = new Date(dateStr + 'T00:00:00');
  $('day-modal-datelabel').textContent = d.toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric', year:'numeric'});
  $('day-note').value = note;
  $('day-note-wrap').style.display = note ? '' : 'none';
  $('day-note-toggle').textContent = note ? '– Hide note' : '+ Add a note';
  renderDayBirthdays(dateStr);
  openDayHolidays(rec);
  renderDayActivityOptions();
  openModal('modal-day-activity');
}

function renderDayActivityOptions(){
  $('day-activity-list').innerHTML = enabledActivityTypes().map(t => `
    <label class="day-activity-opt${state.dayModalSelected.includes(t.id) ? ' checked' : ''}" data-id="${escapeHtml(t.id)}" style="--c:${safeColor(t.color)}">
      <input type="checkbox" ${state.dayModalSelected.includes(t.id) ? 'checked' : ''}>
      <span class="ic-badge" style="--c:${safeColor(t.color)}" data-saved>${escapeHtml(t.icon)}</span>
      <span class="nm" data-saved>${escapeHtml(t.name)}</span>
      <span class="ck">${icon('check')}</span>
    </label>
  `).join('') || '<p class="hint">Add an activity type below first.</p>';
  $('day-activity-list').querySelectorAll('.day-activity-opt').forEach(opt=>{
    opt.addEventListener('click', (ev)=>{
      ev.preventDefault();
      const id = opt.dataset.id;
      if(state.dayModalSelected.includes(id)) state.dayModalSelected = state.dayModalSelected.filter(x=>x!==id);
      else state.dayModalSelected.push(id);
      opt.classList.toggle('checked', state.dayModalSelected.includes(id));
      opt.querySelector('input').checked = state.dayModalSelected.includes(id);
      if(id === 'holiday') renderDayHolidays();
    });
  });
}

export function setupDayWindow() {
  setupDayHolidays(renderDayActivityOptions);
  $('day-note-toggle').addEventListener('click', ()=>{
    const showing = $('day-note-wrap').style.display !== 'none';
    $('day-note-wrap').style.display = showing ? 'none' : '';
    $('day-note-toggle').textContent = showing ? '+ Add a note' : '– Hide note';
  });
  $('day-activity-save').addEventListener('click', async ()=>{
    if(!state.dayModalDate) return;
    const note = $('day-note').value.trim();
    if(state.dayModalSelected.length === 0 && !note){
      delete state.activityRecords[state.dayModalDate];
    } else {
      state.activityRecords[state.dayModalDate] = makeDay({ activities: state.dayModalSelected, note, holidays: state.dayModalHolidays });
    }
    const ok = await saveActivityRecords('Day saved');
    if(ok){
      closeModal('modal-day-activity');
      renderActivityCalendar();
      renderActivityStats();
    }
  });
  $('day-activity-clear').addEventListener('click', async ()=>{
    if(!state.dayModalDate) return;
    delete state.activityRecords[state.dayModalDate];
    const ok = await saveActivityRecords('Day cleared');
    if(ok){
      closeModal('modal-day-activity');
      renderActivityCalendar();
      renderActivityStats();
    }
  });
  $('modal-day-activity-close').addEventListener('click', ()=> closeModal('modal-day-activity'));
  $('modal-day-activity').addEventListener('click', (ev)=>{ if(ev.target.id === 'modal-day-activity') closeModal('modal-day-activity'); });
}
