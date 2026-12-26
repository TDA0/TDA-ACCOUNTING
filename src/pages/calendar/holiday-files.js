import { state } from '../../state.js';
import { $ } from '../../utils/format.js';
import { escapeHtml, safeColor } from '../../utils/amount-input.js';
import { activityTypeById, dayRecord, enabledActivityTypes, saveActivityRecords, saveActivityTypes } from '../../domain/activities.js';
import { closeModal, openModal } from '../../components/dialogs.js';
import { actCalState, renderActivityCalendar, renderActivityStats, renderActivityTypeManager } from './calendar.js';
import { mergeHolidayNote } from './holidays.js';
import { renderOverviewActivities } from '../report/activity-report.js';

// ---------- public holidays: import from .ics calendar file ----------
// Fallback for countries the free Nager/nagerholidays API doesn't cover
// (e.g. Lebanon). Works entirely offline: parses a standard iCalendar
// (.ics) file — the kind you get by subscribing to/exporting a "Holidays
// in <country>" calendar from Google Calendar, Outlook, officeholidays.com
// or calendarlabs.com — and stamps the built-in 'holiday' activity onto
// each event date found in it. Same merge behavior as the API loader:
// activities already logged on a day are kept.
function unfoldIcsLines(raw){
  // RFC 5545 line folding: a line that starts with a space or tab is a
  // continuation of the previous line and must be joined to it.
  const rawLines = raw.split(/\r\n|\n|\r/);
  const lines = [];
  for(const line of rawLines){
    if((line.startsWith(' ') || line.startsWith('\t')) && lines.length){
      lines[lines.length-1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines;
}
function parseIcsHolidays(raw){
  const lines = unfoldIcsLines(raw);
  const events = [];
  let cur = null;
  for(const line of lines){
    const trimmed = line.trim();
    const trimmedUpper = trimmed.toUpperCase();
    if(trimmedUpper === 'BEGIN:VEVENT'){ cur = {}; continue; }
    if(trimmedUpper === 'END:VEVENT'){ if(cur && cur.date) events.push(cur); cur = null; continue; }
    if(!cur) continue;
    const idx = trimmed.indexOf(':');
    if(idx === -1) continue;
    const propRaw = trimmed.slice(0, idx);
    const value = trimmed.slice(idx+1);
    const prop = propRaw.split(';')[0].toUpperCase();
    if(prop === 'DTSTART'){
      // Matches "20260101" (all-day) or "20260101T000000Z" (timed) —
      // either way we only need the calendar date portion.
      const m = value.match(/^(\d{4})(\d{2})(\d{2})/);
      if(m) cur.date = `${m[1]}-${m[2]}-${m[3]}`;
    } else if(prop === 'SUMMARY'){
      // Unescape the handful of iCalendar escape sequences that show up
      // in holiday names (commas, semicolons, literal backslashes).
      cur.name = value.replace(/\\n/gi,' ').replace(/\\,/g,',').replace(/\\;/g,';').replace(/\\\\/g,'\\');
    }
  }
  return events;
}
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
        <button type="button" class="icsprev-del" data-idx="${i}" title="Remove this holiday">🗑️</button>
      </div>
    `).join('');
  }
  $('ics-preview-sub').textContent = `${n} holiday${n===1?'':'s'} found in ${pendingIcsFileName}. Review, edit, or remove any before adding them to your calendar.`;
  $('ics-preview-confirm').disabled = n === 0;
  $('ics-preview-confirm').textContent = n === 0 ? 'Nothing to add' : `✅ Add ${n} holiday${n===1?'':'s'} to calendar`;
}
function closeIcsPreview(){
  pendingIcsEvents = null;
  pendingIcsFileName = '';
  closeModal('modal-holiday-ics-preview');
}

export function openDayActivityModal(dateStr){
  state.dayModalDate = dateStr;
  const rec = dayRecord(dateStr) || {activities:[], note:''};
  state.dayModalSelected = (rec.activities || []).slice();
  const d = new Date(dateStr + 'T00:00:00');
  $('day-modal-datelabel').textContent = d.toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric', year:'numeric'});
  $('day-note').value = rec.note || '';
  $('day-note-wrap').style.display = rec.note ? '' : 'none';
  $('day-note-toggle').textContent = rec.note ? '– Hide note' : '+ Add a note';
  renderDayActivityOptions();
  $('modal-day-activity').classList.add('open');
}
function renderDayActivityOptions(){
  $('day-activity-list').innerHTML = enabledActivityTypes().map(t => `
    <label class="day-activity-opt${state.dayModalSelected.includes(t.id) ? ' checked' : ''}" data-id="${escapeHtml(t.id)}">
      <input type="checkbox" ${state.dayModalSelected.includes(t.id) ? 'checked' : ''}>
      <span class="ic-badge" style="background:${safeColor(t.color)}">${escapeHtml(t.icon)}</span>
      <span class="nm">${escapeHtml(t.name)}</span>
      <span class="ck">✔️</span>
    </label>
  `).join('') || '<p style="font-size:13px;color:var(--muted);">Add an activity type below first.</p>';
  $('day-activity-list').querySelectorAll('.day-activity-opt').forEach(opt=>{
    opt.addEventListener('click', (ev)=>{
      ev.preventDefault();
      const id = opt.dataset.id;
      if(state.dayModalSelected.includes(id)) state.dayModalSelected = state.dayModalSelected.filter(x=>x!==id);
      else state.dayModalSelected.push(id);
      opt.classList.toggle('checked', state.dayModalSelected.includes(id));
      opt.querySelector('input').checked = state.dayModalSelected.includes(id);
    });
  });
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
    statusEl.style.color = 'var(--muted)';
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
      statusEl.style.color = 'var(--green-ok)';
      const extras = [];
      if(alreadyPresent) extras.push(`${alreadyPresent} already on your calendar`);
      if(skippedBadDate) extras.push(`${skippedBadDate} row${skippedBadDate===1?'':'s'} skipped — missing/invalid date`);
      statusEl.textContent = `✅ Added ${added} holiday${added===1?'':'s'} on your calendar` + (extras.length ? ` (${extras.join(', ')})` : '') + '.';
      renderActivityTypeManager();
      renderActivityCalendar();
      renderActivityStats();
      renderOverviewActivities(actCalState.year, actCalState.month);
    } else {
      statusEl.style.color = 'var(--brick)';
      statusEl.textContent = '⚠️ Could not save — try again.';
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
    statusEl.style.color = 'var(--muted)';
    statusEl.textContent = 'Reading calendar file…';
    try{
      const raw = await file.text();
      if(!/BEGIN:VCALENDAR/i.test(raw)){
        statusEl.style.color = 'var(--brick)';
        statusEl.textContent = "That doesn't look like a valid .ics calendar file — make sure you downloaded the actual calendar file, not a webpage.";
        return;
      }
      const events = parseIcsHolidays(raw);
      if(!events.length){
        statusEl.style.color = 'var(--brick)';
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
      statusEl.style.color = 'var(--brick)';
      statusEl.textContent = '⚠️ ' + (e.message || 'Could not read that calendar file.');
    }
  });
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
      state.activityRecords[state.dayModalDate] = {activities: state.dayModalSelected.slice(), note};
    }
    const ok = await saveActivityRecords('Day saved');
    if(ok){
      $('modal-day-activity').classList.remove('open');
      renderActivityCalendar();
      renderActivityStats();
    }
  });
  $('day-activity-clear').addEventListener('click', async ()=>{
    if(!state.dayModalDate) return;
    delete state.activityRecords[state.dayModalDate];
    const ok = await saveActivityRecords('Day cleared');
    if(ok){
      $('modal-day-activity').classList.remove('open');
      renderActivityCalendar();
      renderActivityStats();
    }
  });
  $('modal-day-activity-close').addEventListener('click', ()=> $('modal-day-activity').classList.remove('open'));
  $('modal-day-activity').addEventListener('click', (ev)=>{ if(ev.target.id === 'modal-day-activity') $('modal-day-activity').classList.remove('open'); });
}
