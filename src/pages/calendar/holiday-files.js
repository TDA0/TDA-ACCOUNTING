import { icon } from '../../icons/icons.js';
import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { escapeHtml } from '../../utils/amount-input.js';
import { activityTypeById, saveActivityRecords, saveActivityTypes } from '../../domain/activities.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { actCalState, renderActivityCalendar, renderActivityStats } from './calendar.js';
import { renderActivityTypeManager } from './activity-types.js';
import { parseIcsHolidays } from './ics-file.js';
import { mergeHolidayNote } from './review-holidays.js';
import { renderOverviewActivities } from '../overview/activities-card.js';

// ---------- public holidays: import from .ics calendar file ----------
let pendingIcsEvents = null; // array of {date, name} under review, editable before commit
let pendingIcsFileName = '';

function renderIcsPreview(){
  const listEl = $('ics-preview-list');
  const n = pendingIcsEvents ? pendingIcsEvents.length : 0;
  if(n === 0){
    listEl.innerHTML = '<p class="jth-empty">Nothing left to add — every row was removed.</p>';
  } else {
    listEl.innerHTML = pendingIcsEvents.map((ev, i) => `
      <div class="icsprev-row">
        <input type="date" class="icsprev-date" value="${escapeHtml(ev.date)}" data-idx="${i}">
        <input type="text" class="icsprev-name" value="${escapeHtml(ev.name || '')}" placeholder="Holiday name" maxlength="80" data-idx="${i}">
        <button aria-label="Remove this holiday" type="button" class="icsprev-del" data-idx="${i}" title="Remove this holiday">${icon('delete')}</button>
      </div>
    `).join('');
  }
  $('ics-preview-sub').textContent = `${n} holiday${n===1?'':'s'} found in ${pendingIcsFileName}. Review, edit, or remove any before adding them to your calendar.`;
  $('ics-preview-confirm').disabled = n === 0;
  $('ics-preview-confirm').textContent = n === 0 ? 'Nothing to add' : `Add ${n} holiday${n===1?'':'s'} to calendar`;
}
function closeIcsPreview(){
  pendingIcsEvents = null;
  pendingIcsFileName = '';
  closeModal('modal-holiday-ics-preview');
}

export function setupHolidayFiles() {
  $('ics-preview-list') && $('ics-preview-list').addEventListener('input', (e)=>{
    if(!pendingIcsEvents) return;
    const idx = e.target.dataset.idx;
    if(idx === undefined) return;
    const i = parseInt(idx, 10);
    if(!pendingIcsEvents[i]) return;
    if(e.target.classList.contains('icsprev-date')) pendingIcsEvents[i].date = e.target.value;
    else if(e.target.classList.contains('icsprev-name')) pendingIcsEvents[i].name = e.target.value;
  });
  $('ics-preview-list') && $('ics-preview-list').addEventListener('click', (e)=>{
    const btn = e.target.closest('.icsprev-del');
    if(!btn || !pendingIcsEvents) return;
    pendingIcsEvents.splice(parseInt(btn.dataset.idx, 10), 1);
    renderIcsPreview();
  });
  $('modal-holiday-ics-preview-close') && $('modal-holiday-ics-preview-close').addEventListener('click', closeIcsPreview);
  $('ics-preview-cancel') && $('ics-preview-cancel').addEventListener('click', ()=>{
    const statusEl = $('holiday-ics-status');
    statusEl.dataset.tone = 'muted';
    statusEl.textContent = 'Import rejected — nothing was added to your calendar.';
    closeIcsPreview();
  });
  $('ics-preview-confirm') && $('ics-preview-confirm').addEventListener('click', async ()=>{
    if(!pendingIcsEvents || pendingIcsEvents.length === 0) return;
    const statusEl = $('holiday-ics-status');
    const btn = $('ics-preview-confirm');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Adding…';
    if(!activityTypeById('holiday')){
      state.activityTypes.push({id:'holiday', icon:'🎉', name:'Holiday', color:'#9C4438', enabled:true});
      await saveActivityTypes();
    }
    let added = 0, skippedBadDate = 0, alreadyPresent = 0;
    pendingIcsEvents.forEach(ev=>{
      const dateStr = ev.date;
      if(!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)){ skippedBadDate++; return; }
      const existing = state.activityRecords[dateStr];
      const existingActs = (existing && existing.activities) || [];
      const existingNote = (existing && existing.note) || '';
      const newName = (ev.name || '').trim();
      // Same as the API-fetch handler: stack additional holiday names onto
      // the same note instead of skipping the day outright when it's
      // already marked Holiday.
      let note;
      if(existingActs.includes('holiday') && existingNote){
        note = mergeHolidayNote(existingNote, newName);
        if(note === existingNote){ alreadyPresent++; return; }
      } else {
        note = existingNote || newName;
      }
      state.activityRecords[dateStr] = {
        activities: Array.from(new Set([...existingActs, 'holiday'])),
        note
      };
      added++;
    });
    const ok = await saveActivityRecords(`Imported ${added} holiday${added===1?'':'s'} from calendar file`);
    btn.disabled = false;
    btn.textContent = original;
    closeModal('modal-holiday-ics-preview');
    pendingIcsEvents = null;
    pendingIcsFileName = '';
    if(ok){
      statusEl.dataset.tone = 'good';
      const extras = [];
      if(alreadyPresent) extras.push(`${alreadyPresent} already on your calendar`);
      if(skippedBadDate) extras.push(`${skippedBadDate} row${skippedBadDate===1?'':'s'} skipped — missing/invalid date`);
      statusEl.textContent = `Added ${added} holiday${added===1?'':'s'} on your calendar` + (extras.length ? ` (${extras.join(', ')})` : '') + '.';
      renderActivityTypeManager();
      renderActivityCalendar();
      renderActivityStats();
      renderOverviewActivities(actCalState.year, actCalState.month);
    } else {
      statusEl.dataset.tone = 'bad';
      statusEl.textContent = 'Could not save — try again.';
    }
  });
  $('holiday-ics-btn') && $('holiday-ics-btn').addEventListener('click', ()=>{
    $('holiday-ics-file').click();
  });
  $('holiday-ics-file') && $('holiday-ics-file').addEventListener('change', async (e)=>{
    const file = e.target.files && e.target.files[0];
    e.target.value = ''; // allow re-selecting the same file later
    if(!file) return;
    const statusEl = $('holiday-ics-status');
    statusEl.dataset.tone = 'muted';
    statusEl.textContent = 'Reading calendar file…';
    try{
      const raw = await file.text();
      if(!/BEGIN:VCALENDAR/i.test(raw)){
        statusEl.dataset.tone = 'bad';
        statusEl.textContent = "That doesn't look like a valid .ics calendar file — make sure you downloaded the actual calendar file, not a webpage.";
        return;
      }
      const events = parseIcsHolidays(raw);
      if(!events.length){
        statusEl.dataset.tone = 'bad';
        statusEl.textContent = 'No dated events were found in that calendar file.';
        return;
      }
      pendingIcsEvents = events
        .map(ev => ({date: ev.date, name: ev.name || ''}))
        .sort((a,b)=> a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
      pendingIcsFileName = file.name;
      statusEl.textContent = '';
      renderIcsPreview();
      openModal('modal-holiday-ics-preview');
    }catch(e){
      statusEl.dataset.tone = 'bad';
      statusEl.textContent = '' + (e.message || 'Could not read that calendar file.');
    }
  });
}
