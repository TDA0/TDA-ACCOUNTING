// The window that sets the same activities on several selected days.
import { askConfirm } from '../../components/confirm.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { toast } from '../../components/toast.js';
import { enabledActivityTypes, saveActivityRecords } from '../../domain/activities.js';
import { dayNote, holidayNames, makeDay } from '../../domain/holidays.js';
import { renderActivityStats } from './activity-figures.js';
import { bulkSelectedDates, renderActivityCalendar, updateBulkBar } from './calendar.js';

function openBulkActivityModal(){
  if(bulkSelectedDates.size === 0){ toast('Select at least one day first', true); return; }
  state.bulkModalSelected = [];
  $('bulk-modal-sub').textContent = `Applies to ${bulkSelectedDates.size} selected day${bulkSelectedDates.size===1?'':'s'} — e.g. mark a whole trip as Holiday in one go.`;
  $('bulk-note').value = '';
  $('bulk-note-wrap').style.display = 'none';
  $('bulk-note-toggle').textContent = '+ Add a note';
  $('bulk-apply-mode').value = 'add';
  $('bulk-holiday').value = '';
  syncHolidayField();
  renderBulkActivityOptions();
  openModal('modal-bulk-activity');
}

const syncHolidayField = () => { $('bulk-holiday-wrap').hidden = !state.bulkModalSelected.includes('holiday'); };

function renderBulkActivityOptions(){
  $('bulk-activity-list').innerHTML = enabledActivityTypes().map(t => `
    <label class="day-activity-opt${state.bulkModalSelected.includes(t.id) ? ' checked' : ''}" data-id="${escapeHtml(t.id)}" style="--c:${safeColor(t.color)}">
      <input type="checkbox" ${state.bulkModalSelected.includes(t.id) ? 'checked' : ''}>
      <span class="ic-badge" style="--c:${safeColor(t.color)}" data-saved>${escapeHtml(t.icon)}</span>
      <span class="nm" data-saved>${escapeHtml(t.name)}</span>
      <span class="ck">${icon('check')}</span>
    </label>
  `).join('') || '<p class="hint">Add an activity type first.</p>';
  $('bulk-activity-list').querySelectorAll('.day-activity-opt').forEach(opt=>{
    opt.addEventListener('click', (ev)=>{
      ev.preventDefault();
      const id = opt.dataset.id;
      if(state.bulkModalSelected.includes(id)) state.bulkModalSelected = state.bulkModalSelected.filter(x=>x!==id);
      else state.bulkModalSelected.push(id);
      opt.classList.toggle('checked', state.bulkModalSelected.includes(id));
      opt.querySelector('input').checked = state.bulkModalSelected.includes(id);
      syncHolidayField();
    });
  });
}

export function setupSeveralDaysWindow() {
  $('actcal-bulk-apply').addEventListener('click', openBulkActivityModal);
  $('bulk-note-toggle').addEventListener('click', ()=>{
    const showing = $('bulk-note-wrap').style.display !== 'none';
    $('bulk-note-wrap').style.display = showing ? 'none' : '';
    $('bulk-note-toggle').textContent = showing ? '+ Add a note' : '– Hide note';
  });
  $('bulk-activity-save').addEventListener('click', async ()=>{
    const note = $('bulk-note').value.trim();
    if(state.bulkModalSelected.length === 0 && !note){ toast('Pick at least one activity (or add a note)', true); return; }
    const mode = $('bulk-apply-mode').value; // 'add' | 'replace'
    const dates = Array.from(bulkSelectedDates);
    dates.forEach(dateStr=>{
      const existing = mode === 'replace' ? null : state.activityRecords[dateStr];
      state.activityRecords[dateStr] = makeDay({
        activities: [...(existing?.activities || []), ...state.bulkModalSelected],
        note: note || dayNote(existing),
        holidays: [...holidayNames(existing), state.bulkModalSelected.includes('holiday') ? $('bulk-holiday').value : '']
      });
    });
    const ok = await saveActivityRecords(`Applied to ${dates.length} day${dates.length===1?'':'s'}`);
    if(ok){
      closeModal('modal-bulk-activity');
      bulkSelectedDates.clear();
      updateBulkBar();
      renderActivityCalendar();
      renderActivityStats();
    }
  });
  $('bulk-activity-clear').addEventListener('click', async ()=>{
    const dates = Array.from(bulkSelectedDates);
    if(dates.length === 0){ toast('Select at least one day first', true); return; }
    if(!(await askConfirm('Clear the selected days?', `Activities and notes will be removed from ${dates.length} day${dates.length===1?'':'s'}.`, 'Clear'))) return;
    dates.forEach(dateStr=> delete state.activityRecords[dateStr]);
    const ok = await saveActivityRecords(`Cleared ${dates.length} day${dates.length===1?'':'s'}`);
    if(ok){
      closeModal('modal-bulk-activity');
      bulkSelectedDates.clear();
      updateBulkBar();
      renderActivityCalendar();
      renderActivityStats();
    }
  });
  $('modal-bulk-activity-close').addEventListener('click', ()=> closeModal('modal-bulk-activity'));
  $('modal-bulk-activity').addEventListener('click', (ev)=>{ if(ev.target.id === 'modal-bulk-activity') closeModal('modal-bulk-activity'); });
}
